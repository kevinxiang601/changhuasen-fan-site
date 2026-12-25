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

const NAMED_ENTITIES = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  middot: '·',
  bull: '•',
  copy: '©',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
};

function decodeEntities(str = '') {
  let prev = String(str);
  // Loop twice to handle double-encoded entities like &amp;nbsp;
  for (let pass = 0; pass < 2; pass++) {
    prev = prev
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        const cp = parseInt(hex, 16);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : ' ';
      })
      .replace(/&#(\d+);/g, (_, dec) => {
        const cp = parseInt(dec, 10);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : ' ';
      })
      .replace(/&([a-z]+);/gi, (m, name) => NAMED_ENTITIES[name.toLowerCase()] ?? m);
  }
  return prev.replace(/\u00a0/g, ' ');
}

function cleanText(str = '') {
  return decodeEntities(String(str).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'))
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRss(xml) {
  const out = [];
  const re = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const block = m[1];
    const tagRaw = (t) => {
      const hit = new RegExp(`<${t}[^>]*>([\\s\\S]*?)<\\/${t}>`, 'i').exec(block);
      return hit ? hit[1] : '';
    };
    const title = cleanText(tagRaw('title'));
    const link = decodeEntities(tagRaw('link').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).trim();
    if (title && link) {
      out.push({
        title,
        link,
        pubDate: cleanText(tagRaw('pubDate')),
        source: cleanText(tagRaw('source') || tagRaw('news:source')) || '公开媒体源',
        description: cleanText(tagRaw('description')),
      });
    }
  }
  return out;
}

function normTitle(s = '') {
  return cleanText(s)
    .toLowerCase()
    .replace(/[-–—|｜_].*$/, '')
    .replace(/[^\u4e00-\u9fa5a-z0-9]/g, '')
    .slice(0, 26);
}

function isSummaryDuplicateOfTitle(title = '', summary = '') {
  const t = cleanText(title).replace(/[^\u4e00-\u9fa5a-z0-9]/gi, '').toLowerCase();
  const s = cleanText(summary).replace(/[^\u4e00-\u9fa5a-z0-9]/gi, '').toLowerCase();
  if (!s || s.length < 22) return true;
  if (s === t) return true;
  // If summary starts with the title and adds fewer than 18 extra chars (e.g. just "Title  SourceName")
  const prefix = t.slice(0, Math.min(18, t.length));
  if (prefix.length >= 8 && s.includes(prefix) && s.length - t.length < 24) return true;
  return false;
}

function unwrapRedirectUrl(rawUrl = '') {
  try {
    const u = new URL(rawUrl);
    // Bing News RSS wraps real article URL in ?url=...
    if (u.hostname.includes('bing.com') && u.searchParams.get('url')) {
      return u.searchParams.get('url');
    }
  } catch {}
  return rawUrl;
}

function extractArticleExcerptFromHtml(html = '', title = '') {
  if (!html || html.length < 200) return '';
  const candidates = [];

  // 1. og:description / twitter:description / meta description
  const metaPatterns = [
    /<meta[^>]+(?:property|name)=["'](?:og:description|twitter:description|description)["'][^>]+content=["']([\s\S]*?)["'][^>]*>/gi,
    /<meta[^>]+content=["']([\s\S]*?)["'][^>]+(?:property|name)=["'](?:og:description|twitter:description|description)["'][^>]*>/gi,
  ];
  for (const re of metaPatterns) {
    let m;
    while ((m = re.exec(html)) !== null) {
      const txt = cleanText(m[1]);
      if (txt.length >= 26 && !isSummaryDuplicateOfTitle(title, txt) && !/请开启JavaScript|浏览器不支持|登录|扫码/.test(txt)) {
        candidates.push(txt);
      }
    }
  }

  // 2. Clean <p> body paragraphs from main article content
  const bodyHtml = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(?:header|footer|nav|aside)[\s\S]*?<\/(?:header|footer|nav|aside)>/gi, ' ');

  const paras = [];
  const pRe = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let pm;
  while ((pm = pRe.exec(bodyHtml)) !== null) {
    const txt = cleanText(pm[1]);
    if (
      txt.length >= 24 &&
      /[\u4e00-\u9fa5]{8,}/.test(txt) &&
      !/版权所有|免责声明|责任编辑|扫一扫|下载客户端|点击查看|原文链接|京ICP备|粤ICP备|违法和不良信息/.test(txt) &&
      !isSummaryDuplicateOfTitle(title, txt)
    ) {
      paras.push(txt);
      if (paras.join(' ').length >= 200) break;
    }
  }

  if (paras.length > 0) {
    const joined = paras.join(' ').slice(0, 175).trim();
    if (joined.length >= 30) return joined.length >= 175 ? `${joined}…` : joined;
  }
  if (candidates.length > 0) {
    candidates.sort((a, b) => b.length - a.length);
    const best = candidates[0].slice(0, 175).trim();
    return best.length >= 175 ? `${best}…` : best;
  }
  return '';
}

async function fetchSafe(url, headers = {}, timeoutMs = 8500) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    return await fetch(url, {
      redirect: 'follow',
      signal: ac.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        ...headers,
      },
    });
  } finally {
    clearTimeout(t);
  }
}

async function fetchArticleSummary(url, title) {
  const targetUrl = unwrapRedirectUrl(url);
  // Skip opaque Google News encrypted redirect URLs that return JS-only stubs
  if (/news\.google\.com\/rss\/articles\//i.test(targetUrl)) {
    return { excerpt: '', finalUrl: targetUrl };
  }
  try {
    const res = await fetchSafe(targetUrl, {}, 6500);
    if (!res.ok) return { excerpt: '', finalUrl: targetUrl };
    const ct = res.headers.get('content-type') || '';
    if (!/html|xml|text/i.test(ct)) return { excerpt: '', finalUrl: res.url || targetUrl };
    const buf = await res.arrayBuffer();
    // Handle GBK / UTF-8 smoothly
    let html = new TextDecoder('utf-8', { fatal: false }).decode(buf.slice(0, 220000));
    if (/charset=["']?gb(?:k|2312|18030)/i.test(html.slice(0, 2000))) {
      try {
        html = new TextDecoder('gb18030').decode(buf.slice(0, 220000));
      } catch {}
    }
    const excerpt = extractArticleExcerptFromHtml(html, title);
    return { excerpt, finalUrl: res.url || targetUrl };
  } catch {
    return { excerpt: '', finalUrl: targetUrl };
  }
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
  const dict = ['新聊斋', '夏飞雪', '星光大赏', '微博之夜', '范思哲', '古乐风华录', '千晓', '美人余', '从红月开始', '白月梵星', '一念关山', '风华合伙人'];
  const hit = dict.filter((d) => text.includes(d));
  return hit.length ? hit : ['常华森'];
}

async function fetchBingNews(q) {
  const res = await fetchSafe(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&mkt=zh-CN`);
  if (!res.ok) throw new Error(`Bing HTTP ${res.status}`);
  return parseRss(await res.text()).map((x) => ({
    ...x,
    link: unwrapRedirectUrl(x.link),
    provider: 'Bing News 中文',
  }));
}

async function fetchGoogleNews(q) {
  const res = await fetchSafe(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`);
  if (!res.ok) throw new Error(`Google HTTP ${res.status}`);
  return parseRss(await res.text()).map((x) => ({ ...x, provider: 'Google News 中文' }));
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
          title: cleanText(n.title),
          link: n.url,
          pubDate: n.time || new Date().toISOString(),
          source: cleanText(n.source || '腾讯新闻'),
          description: cleanText(n.abstract || ''),
          provider: '腾讯新闻',
        });
      }
    }
  }
  return out.slice(0, 8);
}

async function cleanExistingDigests(state) {
  for (const d of state.digests || []) {
    for (const it of d.items || []) {
      it.title = cleanText(it.title || '');
      it.summary = cleanText(it.summary || '');
      it.account = cleanText(it.account || '');
      if (isSummaryDuplicateOfTitle(it.title, it.summary) && it.url) {
        const { excerpt, finalUrl } = await fetchArticleSummary(it.url, it.title);
        if (excerpt) {
          it.summary = excerpt;
          if (finalUrl) it.url = finalUrl;
        } else {
          it.summary = `${it.account || '媒体'}发布的《${it.title.slice(0, 32)}》相关报道，点击「原帖 ↗」阅读完整正文与配图。`;
        }
      }
    }
  }
}

async function main() {
  const state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf-8'));
  const now = getBeijingTime();
  const prevCutoffMs = state.meta?.lastCutoffMs || (now.ms - 24 * 3600 * 1000);
  const winStartBJT = getBeijingTime(new Date(Math.min(prevCutoffMs, now.ms - 24 * 3600 * 1000))).short;

  // 先清洗历史条目里的 &nbsp; 与标题重复正文
  await cleanExistingDigests(state);

  const extraKws = (state.watchlist?.keywords || []).slice(0, 3);
  const queries = [
    '常华森 新聊斋 夏飞雪',
    '常华森 工作室 微博 活动',
    '常华森 直播 杂志 商务',
    ...extraKws.map((k) => `常华森 ${k}`),
  ];

  // Bing 与腾讯新闻自带真实摘要与原文直链，优先排在前面
  const settled = await Promise.allSettled([
    ...queries.slice(0, 4).map((q) => fetchBingNews(q)),
    ...queries.slice(0, 2).map((q) => fetchQQNews(q)),
    ...queries.map((q) => fetchGoogleNews(q)),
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
    if (!/常华森|夏飞雪|新聊斋|千晓/.test(text)) continue;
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

    const cleanTitle = cleanText(raw.title).replace(/\s*[-–—|]\s*[^-–—|]{2,22}$/, '').trim();
    let finalSummary = cleanText(raw.description);
    let finalUrl = raw.link;

    // 如果 RSS 摘要缺失或和标题几乎一模一样，实时抓取原网页正文提取真正摘要！
    if (isSummaryDuplicateOfTitle(cleanTitle, finalSummary)) {
      const fetched = await fetchArticleSummary(raw.link, cleanTitle);
      if (fetched.excerpt) {
        finalSummary = fetched.excerpt;
        finalUrl = fetched.finalUrl || finalUrl;
      } else {
        finalSummary = `由 ${raw.source || raw.provider} 于 ${pubBJT.short} 发布的相关报道，正文受站点防爬限制，请点击「原帖 ↗」直达阅读全文。`;
      }
    }

    const item = {
      id: `cloud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: classify(cleanTitle, finalSummary, raw.source),
      credibility: credibility(cleanTitle, finalSummary, raw.source),
      title: cleanTitle,
      summary: finalSummary.slice(0, 180),
      platform: '公开媒体/资讯',
      account: cleanText(raw.source || raw.provider),
      publishTimeBJT: pubBJT.short,
      actualDate: pubBJT.date,
      isDelayed,
      originalDate: isDelayed ? pubBJT.date : '',
      url: finalUrl,
      sourceNote: '',
      mergedPlatforms: [],
      tags: extractTags(`${cleanTitle} ${finalSummary}`),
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
      windowDescription: `覆盖 ${winStartBJT} 至 ${now.short}`,
      hasReliableNewItems: added.length > 0,
      topSummary: added.length > 0
        ? [`本次新增 ${added.length} 条公开动态，已完成正文摘录与去重。`, ...added.slice(0, 2).map((a) => `【${a.category}】${a.title}`)]
        : ['截至本次巡检暂未发现新增公开动态。'],
      urgentDeadlines: [
        '2026微博之夜线上投票截至 2027-01-06 12:00（每日任务票次日清零，记得今晚前投完！）',
        '腾讯视频《新聊斋》VIP/SVIP 每晚 18:00 更新 2 集',
      ],
      items: [],
    };
    state.digests.unshift(todayDigest);
  } else {
    todayDigest.cutoffTimeBJT = `${now.short} (北京时间)`;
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
          dateDisplay: `${item.actualDate || now.date}`,
          deadlineBJT: '',
          city: '以官宣为准',
          venue: item.account,
          requirement: item.summary,
          entryUrl: item.url,
          changes: `自动同步（${now.short}）`,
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
          clipTips: '点击原链接查看完整内容',
          tags: item.tags,
          favorited: false,
        });
        arKeys.add(k);
      }
    }
  }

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

  if (state.digests.length > 30) state.digests = state.digests.slice(0, 30);

  state.meta = {
    ...(state.meta || {}),
    lastCutoffMs: now.ms,
    lastCutoffBJT: `${now.short} (北京时间)`,
    lastRefreshAddedCount: added.length,
    autoScheduleNote: '云端每天 09:00 / 21:00 自动抓取并发布',
  };

  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), 'utf-8');
  console.log(`[cloud-sync] 完成！新增 ${added.length} 条，当前最新截止：${state.meta.lastCutoffBJT}`);
}

main().catch((err) => {
  console.error('[cloud-sync] 失败:', err);
  process.exit(1);
});
