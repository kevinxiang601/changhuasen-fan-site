import fs from 'node:fs';
import path from 'node:path';

const STATE_PATH = path.resolve('state.json');

function getBeijingTime(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return getBeijingTime(new Date());
  const fmt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const [date, time] = fmt.format(d).split(' ');
  return { date, time, short: `${date} ${time.slice(0, 5)}`, full: `${date} ${time}`, ms: d.getTime() };
}

function decodeXml(str = '') {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRss(xml) {
  const out = [];
  const re = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const block = m[1];
    const tag = (t) => {
      const hit = new RegExp(`<${t}[^>]*>([\\s\\S]*?)<\\/${t}>`, 'i').exec(block);
      return hit ? decodeXml(hit[1]) : '';
    };
    const title = tag('title');
    const link = tag('link');
    if (title && link) {
      out.push({
        title,
        link,
        pubDate: tag('pubDate'),
        source: tag('source') || '公开媒体源',
        description: tag('description'),
      });
    }
  }
  return out;
}

function normTitle(s = '') {
  return s.toLowerCase().replace(/[-–—|｜].*$/, '').replace(/[^\u4e00-\u9fa5a-z0-9]/g, '').slice(0, 26);
}

function isPrivateInfo(text) {
  return ['私生', '航班号', '酒店房号', '身份证', '私下行程', '跟机', '代拍私行程', '住址'].some((k) => text.includes(k));
}

function classify(title, desc, source) {
  const full = `${title} ${desc} ${source}`;
  if (/工作室|本人微博|常华森发文|常华森回应|常华森晒|常华森回复/.test(full)) return '本人及工作室更新';
  if (/直播|见面会|扫楼|盛典|红毯|晚会|星光大赏|微博之夜|跨年|线下|活动/.test(full)) return '线下公开活动与直播';
  if (/采访|专访|杂志|封面|大片|代言|范思哲|Versace|品牌|商务/.test(full)) return '采访/杂志/商务';
  if (/二创|混剪|安利|直拍|超话|豆瓣|热议|粉丝|花生|剪辑/.test(full)) return '粉丝原创与社交平台讨论';
  return '剧综与幕后花絮';
}

function credibility(title, desc, source) {
  const full = `${title} ${desc} ${source}`;
  if (/网传|爆料|瓜主|传闻|疑|或将|据传/.test(full)) return '未证实说法';
  if (/工作室|官宣|官微|腾讯视频|新聊斋官微|范思哲/.test(full)) return '官宣';
  if (/超话|粉丝|豆瓣|UP主|二创|网友/.test(full)) return '粉丝记录';
  return '媒体报道';
}

function extractTags(text) {
  const dict = ['新聊斋', '夏飞雪', '星光大赏', '微博之夜', '范思哲', '古乐风华录', '美人余', '从红月开始', '白月梵星', '一念关山', '风华合伙人'];
  const hit = dict.filter((d) => text.includes(d));
  return hit.length ? hit : ['常华森'];
}

async function fetchSafe(url, headers = {}, timeoutMs = 9000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: ac.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        ...headers,
      },
    });
  } finally {
    clearTimeout(t);
  }
}

async function fetchGoogleNews(q) {
  const res = await fetchSafe(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`);
  if (!res.ok) throw new Error(`Google HTTP ${res.status}`);
  return parseRss(await res.text()).map((x) => ({ ...x, provider: 'Google News 中文' }));
}

async function fetchBingNews(q) {
  const res = await fetchSafe(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&mkt=zh-CN`);
  if (!res.ok) throw new Error(`Bing HTTP ${res.status}`);
  return parseRss(await res.text()).map((x) => ({ ...x, provider: 'Bing News 中文' }));
}

async function fetchQQNews(q) {
  const res = await fetchSafe(`https://i.news.qq.com/gw/pc_search/result?query=${encodeURIComponent(q)}&page=0&is_pc=1`);
  if (!res.ok) throw new Error(`QQ HTTP ${res.status}`);
  const data = await res.json();
  const out = [];
  for (const sec of data?.secList || []) {
    for (const n of sec.newsList || []) {
      if (n.title && n.url) {
        out.push({
          title: decodeXml(n.title),
          link: n.url,
          pubDate: n.time || new Date().toISOString(),
          source: n.source || '腾讯新闻',
          description: decodeXml(n.abstract || ''),
          provider: '腾讯新闻',
        });
      }
    }
  }
  return out.slice(0, 8);
}

async function main() {
  const state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf-8'));
  const now = getBeijingTime();
  const prevCutoffMs = state.meta?.lastCutoffMs || (now.ms - 24 * 3600 * 1000);
  const winStartBJT = getBeijingTime(new Date(Math.min(prevCutoffMs, now.ms - 24 * 3600 * 1000))).short;

  const extraKws = (state.watchlist?.keywords || []).slice(0, 3);
  const queries = [
    '常华森 新聊斋 夏飞雪',
    '常华森 工作室 微博 活动',
    '常华森 直播 杂志 商务',
    ...extraKws.map((k) => `常华森 ${k}`),
  ];

  const settled = await Promise.allSettled([
    ...queries.map((q) => fetchGoogleNews(q)),
    ...queries.slice(0, 3).map((q) => fetchBingNews(q)),
    ...queries.slice(0, 2).map((q) => fetchQQNews(q)),
  ]);

  const candidates = [];
  let okCount = 0;
  for (const r of settled) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      okCount++;
      candidates.push(...r.value);
    }
  }
  console.log(`[cloud-sync] ${now.short} BJT | ok sources=${okCount}/${settled.length} | raw=${candidates.length}`);

  const existingKeys = new Set();
  for (const d of state.digests || []) {
    for (const it of d.items || []) {
      existingKeys.add(normTitle(it.title));
      if (it.url) existingKeys.add(it.url);
    }
  }

  const batchMap = new Map();
  const added = [];
  for (const raw of candidates) {
    const text = `${raw.title} ${raw.description}`;
    if (!/常华森|夏飞雪|新聊斋/.test(text)) continue;
    if (isPrivateInfo(text)) continue;

    const key = normTitle(raw.title);
    if (!key || existingKeys.has(key) || existingKeys.has(raw.link)) continue;

    if (batchMap.has(key)) {
      const ex = batchMap.get(key);
      if (raw.source && !ex.mergedPlatforms.includes(raw.source)) ex.mergedPlatforms.push(raw.source);
      continue;
    }

    const pubBJT = getBeijingTime(raw.pubDate ? new Date(raw.pubDate) : new Date());
    const ageHours = (now.ms - pubBJT.ms) / 3600000;
    if (ageHours > 72 || ageHours < -6) continue;
    const isDelayed = ageHours > 26;

    const cleanTitle = raw.title.replace(/\s*[-–—|]\s*[^-–—|]{2,22}$/, '').trim();
    const item = {
      id: `cloud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: classify(cleanTitle, raw.description, raw.source),
      credibility: credibility(cleanTitle, raw.description, raw.source),
      title: cleanTitle,
      summary: (raw.description && raw.description.length > 18 ? raw.description : `来源 ${raw.source} 发布的公开报道与动态，请点击原帖核对完整图文。`).slice(0, 180),
      platform: '公开媒体/资讯',
      account: raw.source || raw.provider,
      publishTimeBJT: pubBJT.short,
      actualDate: pubBJT.date,
      isDelayed,
      originalDate: isDelayed ? pubBJT.date : '',
      url: raw.link,
      sourceNote: `云端自动抓取自 ${raw.provider}，请以原帖为准`,
      mergedPlatforms: [],
      tags: extractTags(text),
      clipHighlight: '',
    };
    batchMap.set(key, item);
    added.push(item);
    if (added.length >= 12) break;
  }

  let todayDigest = (state.digests || []).find((d) => d.date === now.date);
  if (!todayDigest) {
    todayDigest = {
      date: now.date,
      cutoffTimeBJT: `${now.short} (北京时间)`,
      windowDescription: `云端自动同步：覆盖 ${winStartBJT} 至 ${now.short}（北京时间），前几日快报已独立留档。`,
      hasReliableNewItems: added.length > 0,
      topSummary: added.length > 0
        ? [`本次云端自动检索新增 ${added.length} 条可核实公开动态，已自动完成分类与跨源去重。`, ...added.slice(0, 2).map((a) => `【${a.category}】${a.title}`)]
        : ['截至本次云端自动巡检，暂未检索到新的公开动态，严守“不用旧闻填充”原则，微博/抖音/小红书最新一手帖可从上方官方直达入口核对。'],
      urgentDeadlines: [
        '2026微博之夜线上投票截至 2027-01-06 12:00（每日任务票次日清零，记得今晚前投完！）',
        '腾讯视频《新聊斋》VIP/SVIP 每晚 18:00 更新 2 集',
      ],
      items: [],
    };
    state.digests.unshift(todayDigest);
  } else {
    todayDigest.cutoffTimeBJT = `${now.short} (北京时间)`;
    todayDigest.windowDescription = `云端自动同步：覆盖 ${winStartBJT} 至 ${now.short}（北京时间，已实时去重）。`;
  }

  if (added.length > 0) {
    todayDigest.items = [...added, ...todayDigest.items];
    todayDigest.hasReliableNewItems = true;

    const evKeys = new Set((state.events || []).map((e) => normTitle(e.title)));
    const arKeys = new Set((state.archive || []).map((a) => normTitle(a.title)));
    for (const item of added) {
      const k = normTitle(item.title);
      if (item.category === '线下公开活动与直播' && !evKeys.has(k)) {
        state.events.unshift({
          id: `evt-cloud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          title: item.title,
          status: '最新动态',
          credibility: item.credibility,
          type: /直播|陪看/.test(item.title) ? '直播互动' : '公开活动',
          date: item.actualDate || now.date,
          dateDisplay: `${item.actualDate || now.date}（云端自动同步）`,
          deadlineBJT: '',
          city: '以官宣为准',
          venue: item.account,
          requirement: item.summary,
          entryUrl: item.url,
          changes: `云端自动抓取自 ${item.account}（${now.short} BJT）`,
        });
        evKeys.add(k);
      }
      if (/高清|剧照|直拍|专访|混剪|大片|花絮/.test(item.title) && !arKeys.has(k)) {
        state.archive.unshift({
          id: `arch-cloud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          type: /采访|专访|直播/.test(item.title) ? '访谈/直播' : '高清图',
          roleTag: item.tags.includes('夏飞雪') ? '夏飞雪·新聊斋' : '常华森最新',
          credibility: item.credibility,
          title: item.title,
          platform: item.platform,
          account: item.account,
          date: item.actualDate || now.date,
          url: item.url,
          highlight: item.summary,
          clipTips: '云端自动归档的新鲜公开物料，点击原链接查看完整内容',
          tags: item.tags,
          favorited: false,
        });
        arKeys.add(k);
      }
    }
  }

  // 动态计算《新聊斋》已播集数与单元状态
  if (state.dramaTracker) {
    const startMs = new Date(`${state.dramaTracker.airingStartDate || '2026-12-16'}T18:00:00+08:00`).getTime();
    const days = Math.max(0, Math.floor((now.ms - startMs) / 86400000));
    const bonus = now.time >= '18:00:00' ? 2 : 0;
    const aired = Math.min(state.dramaTracker.totalEpisodes || 40, Math.max(3, 3 + days * 2 + bonus));
    state.dramaTracker.airedEpisodes = aired;
    for (const u of state.dramaTracker.units || []) {
      if (aired >= u.range[1]) u.status = '已播完';
      else if (aired >= u.range[0]) u.status = '热播中';
      else if (u.range[0] - aired <= 4) u.status = '即将上线';
      else u.status = '待播';
    }
  }

  // 校准活动截止状态
  for (const ev of state.events || []) {
    if (ev.id === 'evt-xlz-daily') {
      const endMs = new Date(`${state.dramaTracker?.airingEndDate || '2027-01-05'}T23:59:59+08:00`).getTime();
      ev.status = now.ms > endMs ? '已收官·可回看' : '进行中';
    } else if (ev.deadlineBJT) {
      const dlMs = new Date(ev.deadlineBJT.replace(' ', 'T') + '+08:00').getTime();
      if (!Number.isNaN(dlMs)) {
        const diffH = (dlMs - now.ms) / 3600000;
        if (diffH < 0) ev.status = '已结束·有回放';
        else if (diffH <= 72) ev.status = '即将截止';
      }
    }
  }

  // 保留最近 30 天历史日报
  if (state.digests.length > 30) state.digests = state.digests.slice(0, 30);

  state.meta = {
    ...(state.meta || {}),
    lastCutoffMs: now.ms,
    lastCutoffBJT: `${now.short} (北京时间)`,
    lastRefreshAddedCount: added.length,
    autoScheduleNote: 'GitHub Actions 云端每天北京时间 09:00 / 21:00 自动抓取并发布',
  };

  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), 'utf-8');
  console.log(`[cloud-sync] 完成！新增 ${added.length} 条，当前最新截止：${state.meta.lastCutoffBJT}`);
}

main().catch((err) => {
  console.error('[cloud-sync] 失败:', err);
  process.exit(1);
});
