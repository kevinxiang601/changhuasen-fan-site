// 飞雪小筑 · 常华森多主题包实时追星站 前端交互逻辑
import {
  jellyBounce,
  burstParticles,
  updateLiquidNav,
  animateSpatialFoldIn,
  attach3DTilt,
  radialThemeTransition,
  initLivingCanvas,
  setLivingMotif,
  setLivingPaused,
  renderThemeStickers,
  initDynamicIsland,
  islandNotify,
  updateIslandCountdown,
  renderStackedDeck,
  cycleDeckNext,
  initEasterEggs,
  trackRoleHeartEgg,
  triggerMeteorEgg,
} from './animations.js';

let APP_STATE = null;
let THEME_PACKS = [];
let activePack = null;
let IS_STATIC_MODE = false;
const STATIC_STORE_KEY = 'fx_static_user_overlay_v1';
const STATIC_PACKS_KEY = 'fx_static_custom_packs_v1';
let selectedDigestDate = null;
let selectedCategory = 'ALL';
let selectedCredibility = 'ALL';
let digestSearchText = '';
let selectedArchiveType = 'ALL';
let archiveSearchText = '';
let selectedCalMonth = '2026-12';
let livingBgEnabled = true;

const THEME_PRESETS = [
  { id: 'sky', name: '🩵 晴空浅蓝', dot: '#d6e9ff', isLight: true },
  { id: 'white', name: '🤍 纯白清雪', dot: '#ffffff', isLight: true },
  { id: 'pink', name: '🌸 樱粉桃花', dot: '#ffd9e8', isLight: true },
  { id: 'mint', name: '🍃 青竹浅绿', dot: '#d5f2e3', isLight: true },
  { id: 'paper', name: '🏮 暖纸手账', dot: '#f3e7d1', isLight: true },
  { id: 'lavender', name: '💜 幽兰浅紫', dot: '#e5dcff', isLight: true },
  { id: 'peach', name: '🍑 暖杏奶油', dot: '#ffe7cf', isLight: true },
  { id: 'night', name: '🌙 暗夜星光', dot: '#1d2846', isLight: false },
];

let mascotIdx = 0;

const COPY_TEMPLATES = [
  {
    title: '超话日常暖心签到帖',
    text: '#常华森[超话]# 提灯踏雪来签到！今天也在腾讯视频追《新聊斋》，黑衣捉妖师夏飞雪清冷又深情，打戏和眼神戏太戳人了！常来皆为森，继续陪你走花路～ @常华森',
  },
  {
    title: '《新聊斋》夏飞雪追剧安利帖',
    text: '#常华森新聊斋# #常华森夏飞雪# 强推《新聊斋》！常华森饰演的黑衣捉妖师夏飞雪抱剑氛围感拉满，从执拗除妖到勘破人心灰度的成长线超细腻，每晚18:00腾讯视频一起入斋热聊！',
  },
  {
    title: '2026微博之夜拉票打卡帖',
    text: '#常华森[超话]# 花生们冲冲冲！2026微博之夜「年度星光人物」&「微博KING」双赛道每日免费票记得领完投完（当日票次日清零，1月6日12:00总截止），一起送森森闪耀登场！',
  },
];

// ==================== Utilities ====================
function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getBeijingNow() {
  const now = new Date();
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
  const str = fmt.format(now);
  const [date, time] = str.split(' ');
  return { date, time, full: `${date} ${time}`, now };
}

function showToast(msg, duration = 3400) {
  islandNotify(msg, duration, '✨');
}

function hydrateClientDynamicState(state) {
  const bjt = getBeijingNow();
  const nowMs = Date.now();
  if (state.dramaTracker) {
    const startDate = state.dramaTracker.airingStartDate || '2026-12-16';
    const startMs = new Date(`${startDate}T18:00:00+08:00`).getTime();
    const daysElapsed = Math.max(0, Math.floor((nowMs - startMs) / 86400000));
    const airedBonus = bjt.time >= '18:00:00' ? 2 : 0;
    const aired = Math.min(state.dramaTracker.totalEpisodes || 40, Math.max(3, 3 + daysElapsed * 2 + airedBonus));
    state.dramaTracker.airedEpisodes = aired;
    state.dramaTracker.airingStartDate = startDate;
    state.dramaTracker.airingEndDate = state.dramaTracker.airingEndDate || '2027-01-05';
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
      ev.status = nowMs > endMs ? '已收官·可回看' : '进行中';
    } else if (ev.deadlineBJT) {
      const dlMs = new Date(ev.deadlineBJT.replace(' ', 'T') + '+08:00').getTime();
      if (!Number.isNaN(dlMs)) {
        const diffH = (dlMs - nowMs) / 3600000;
        if (diffH < 0) ev.status = '已结束·有回放';
        else if (diffH <= 72) ev.status = '即将截止';
      }
    }
  }
  return state;
}

function saveStaticOverlay() {
  if (!IS_STATIC_MODE || !APP_STATE) return;
  const overlay = {
    checkins: APP_STATE.checkins,
    watchedEpisodes: APP_STATE.dramaTracker?.watchedEpisodes,
    lanterns: APP_STATE.lanterns,
    watchlist: APP_STATE.watchlist,
    fortune: APP_STATE.fortune,
    roleHearts: Object.fromEntries((APP_STATE.roles || []).map((r) => [r.id, r.hearts])),
    archiveFavs: Object.fromEntries((APP_STATE.archive || []).map((a) => [a.id, a.favorited])),
    customArchive: (APP_STATE.archive || []).filter((a) => String(a.id).startsWith('arch-')),
    customDigestItems: (APP_STATE.digests || []).flatMap((d) =>
      (d.items || []).filter((i) => String(i.id).startsWith('manual-')).map((i) => ({ date: d.date, item: i }))
    ),
  };
  localStorage.setItem(STATIC_STORE_KEY, JSON.stringify(overlay));
}

function mergeStaticOverlay(state) {
  try {
    const raw = localStorage.getItem(STATIC_STORE_KEY);
    if (!raw) return state;
    const ov = JSON.parse(raw);
    if (ov.checkins) state.checkins = ov.checkins;
    if (Array.isArray(ov.watchedEpisodes) && state.dramaTracker) state.dramaTracker.watchedEpisodes = ov.watchedEpisodes;
    if (Array.isArray(ov.lanterns)) state.lanterns = ov.lanterns;
    if (ov.watchlist) state.watchlist = ov.watchlist;
    if (ov.fortune) state.fortune = ov.fortune;
    if (ov.roleHearts) {
      for (const r of state.roles || []) {
        if (typeof ov.roleHearts[r.id] === 'number') r.hearts = ov.roleHearts[r.id];
      }
    }
    if (ov.archiveFavs) {
      for (const a of state.archive || []) {
        if (typeof ov.archiveFavs[a.id] === 'boolean') a.favorited = ov.archiveFavs[a.id];
      }
    }
    if (Array.isArray(ov.customArchive)) {
      const existing = new Set((state.archive || []).map((a) => a.id));
      for (const ca of ov.customArchive) {
        if (!existing.has(ca.id)) state.archive.unshift(ca);
      }
    }
    if (Array.isArray(ov.customDigestItems)) {
      for (const { date, item } of ov.customDigestItems) {
        if (String(item.id || '').startsWith('manual-live-') && isSummaryDuplicateClient(item.title, item.summary)) {
          continue;
        }
        const d = (state.digests || []).find((x) => x.date === date);
        if (d && !d.items.some((x) => x.id === item.id)) d.items.unshift(item);
      }
    }
  } catch {}
  return state;
}

function normTitleClient(s = '') {
  return String(s).toLowerCase().replace(/[-–—|｜].*$/, '').replace(/[^\u4e00-\u9fa5a-z0-9]/g, '').slice(0, 26);
}

function classifyClientItem(text) {
  if (/工作室|本人微博|常华森发文|常华森回应|常华森晒|常华森回复/.test(text)) return '本人及工作室更新';
  if (/直播|见面会|扫楼|盛典|红毯|晚会|星光大赏|微博之夜|跨年|线下|活动/.test(text)) return '线下公开活动与直播';
  if (/采访|专访|杂志|封面|大片|代言|范思哲|Versace|品牌|商务/.test(text)) return '采访/杂志/商务';
  if (/二创|混剪|安利|直拍|超话|豆瓣|热议|粉丝|花生|剪辑/.test(text)) return '粉丝原创与社交平台讨论';
  return '剧综与幕后花絮';
}

function judgeClientCredibility(text) {
  if (/网传|爆料|瓜主|传闻|疑|或将|据传/.test(text)) return '未证实说法';
  if (/工作室|官宣|官微|腾讯视频|新聊斋官微|范思哲/.test(text)) return '官宣';
  if (/超话|粉丝|豆瓣|UP主|二创|网友/.test(text)) return '粉丝记录';
  return '媒体报道';
}

function extractClientTags(text) {
  const dict = ['新聊斋', '夏飞雪', '星光大赏', '微博之夜', '范思哲', '古乐风华录', '美人余', '从红月开始', '白月梵星', '一念关山'];
  const hit = dict.filter((d) => text.includes(d));
  return hit.length ? hit : ['常华森'];
}

const CLIENT_HTML_ENTITIES = {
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
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
};

function decodeHtmlEntitiesClient(str = '') {
  let out = String(str);
  for (let pass = 0; pass < 2; pass++) {
    out = out
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        const cp = parseInt(hex, 16);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : ' ';
      })
      .replace(/&#(\d+);/g, (_, dec) => {
        const cp = parseInt(dec, 10);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : ' ';
      })
      .replace(/&([a-z]+);/gi, (m, name) => CLIENT_HTML_ENTITIES[name.toLowerCase()] ?? m);
  }
  return out.replace(/\u00a0/g, ' ');
}

function stripHtmlClient(s = '') {
  return decodeHtmlEntitiesClient(String(s))
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSummaryDuplicateClient(title = '', summary = '') {
  const sRaw = stripHtmlClient(summary);
  if (!sRaw || sRaw.length < 24) return true;
  if (/正文受站点防爬限制|点击「原帖 ↗」查看完整正文|点击「原帖 ↗」阅读完整正文|请点击原帖核对/.test(sRaw)) {
    return true;
  }
  const t = stripHtmlClient(title).replace(/[^\u4e00-\u9fa5a-z0-9]/gi, '').toLowerCase();
  const s = sRaw.replace(/[^\u4e00-\u9fa5a-z0-9]/gi, '').toLowerCase();
  if (s === t) return true;
  const prefix = t.slice(0, Math.min(18, t.length));
  if (prefix.length >= 8 && s.includes(prefix) && s.length - t.length < 24) return true;
  return false;
}

function unwrapBingUrlClient(rawUrl = '') {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes('bing.com') && u.searchParams.get('url')) {
      return u.searchParams.get('url');
    }
  } catch {}
  return rawUrl;
}

async function fetchRealArticleExcerptClient(url, title) {
  const targetUrl = unwrapBingUrlClient(url);
  if (!targetUrl || /news\.google\.com\/rss\/articles\//i.test(targetUrl)) return '';
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 4500);
  try {
    const res = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`, { signal: ac.signal });
    if (!res.ok) return '';
    const html = (await res.text()).slice(0, 160000);
    if (!html || html.length < 200) return '';
    const doc = new DOMParser().parseFromString(html, 'text/html');
    // 1. 尝试正文 <p> 段落提取
    const paras = [];
    for (const p of doc.querySelectorAll('article p, main p, .article p, p')) {
      const txt = stripHtmlClient(p.textContent || '');
      if (
        txt.length >= 24 &&
        /[\u4e00-\u9fa5]{8,}/.test(txt) &&
        !/版权所有|免责声明|责任编辑|扫一扫|下载客户端|京ICP备|粤ICP备|登录/.test(txt) &&
        !isSummaryDuplicateClient(title, txt)
      ) {
        paras.push(txt);
        if (paras.join(' ').length >= 175) break;
      }
    }
    if (paras.length) {
      const joined = paras.join(' ').slice(0, 170).trim();
      if (joined.length >= 28) return joined.length >= 170 ? `${joined}…` : joined;
    }
    // 2. 回退到 og:description / meta description
    const metas = [
      doc.querySelector('meta[property="og:description"]')?.getAttribute('content'),
      doc.querySelector('meta[name="description"]')?.getAttribute('content'),
    ];
    for (const m of metas) {
      const txt = stripHtmlClient(m || '');
      if (txt.length >= 26 && !isSummaryDuplicateClient(title, txt)) {
        return txt.length > 170 ? `${txt.slice(0, 170)}…` : txt;
      }
    }
    return '';
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

function formatBjtFromDate(d) {
  const dt = d instanceof Date && !Number.isNaN(d.getTime()) ? d : new Date();
  const str = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dt);
  const [date, time] = str.split(' ');
  return { date, short: `${date} ${time}`, ms: dt.getTime() };
}

async function fetchLiveNewsFromBrowser(extraKeywords = []) {
  const queries = [
    '常华森 新聊斋 夏飞雪',
    '常华森 工作室 活动',
    ...(extraKeywords || []).slice(0, 1).map((k) => `常华森 ${k}`),
  ];

  // Bing News RSS 自带真实中文正文摘要与原文链接，排在最前面优先采纳！
  const bingFeeds = queries.slice(0, 2).map(
    (q) => `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&mkt=zh-CN`
  );
  const googleFeeds = queries.map(
    (q) => `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`
  );

  const fetchViaRss2Json = async (rssUrl) => {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 7000);
    try {
      const res = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`, { signal: ac.signal });
      if (!res.ok) return [];
      const data = await res.json();
      if (data.status !== 'ok' || !Array.isArray(data.items)) return [];
      return data.items.map((it) => ({
        title: stripHtmlClient(it.title || ''),
        link: unwrapBingUrlClient(it.link || ''),
        pubDate: it.pubDate || '',
        source: stripHtmlClient(it.author || data.feed?.title || '公开资讯'),
        description: stripHtmlClient(it.description || ''),
        provider: rssUrl.includes('bing.com') ? 'Bing 中文实时新闻' : 'Google News 中文',
      }));
    } finally {
      clearTimeout(timer);
    }
  };

  const fetchViaAllOrigins = async (rssUrl) => {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 7000);
    try {
      const res = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(rssUrl)}`, { signal: ac.signal });
      if (!res.ok) return [];
      const xml = await res.text();
      const doc = new DOMParser().parseFromString(xml, 'text/xml');
      return Array.from(doc.querySelectorAll('item')).slice(0, 10).map((node) => ({
        title: stripHtmlClient(node.querySelector('title')?.textContent || ''),
        link: unwrapBingUrlClient((node.querySelector('link')?.textContent || '').trim()),
        pubDate: node.querySelector('pubDate')?.textContent || '',
        source: stripHtmlClient(node.querySelector('source')?.textContent || '公开媒体源'),
        description: stripHtmlClient(node.querySelector('description')?.textContent || ''),
        provider: rssUrl.includes('bing.com') ? 'Bing 中文实时新闻' : '全网公开新闻源',
      }));
    } finally {
      clearTimeout(timer);
    }
  };

  const settled = await Promise.allSettled([
    ...bingFeeds.map((u) => fetchViaRss2Json(u)),
    fetchViaAllOrigins(bingFeeds[0]),
    ...googleFeeds.map((u) => fetchViaRss2Json(u)),
  ]);

  const raw = [];
  for (const r of settled) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) raw.push(...r.value);
  }
  return raw;
}

async function handleStaticApiPost(url, payload) {
  const bjt = getBeijingNow();
  if (url === '/api/refresh') {
    // 1) 先同步云端最新 state.json（包含 GitHub Actions 早九/晚九抓取成果）
    const res = await fetch(`./state.json?t=${Date.now()}`, { cache: 'no-store' });
    const fresh = hydrateClientDynamicState(mergeStaticOverlay(await res.json()));

    // 2) 同时在浏览器端实时联网检索全网最新公开新闻并去重合并！
    const existingKeys = new Set();
    for (const d of fresh.digests || []) {
      for (const it of d.items || []) {
        existingKeys.add(normTitleClient(it.title));
        if (it.url) existingKeys.add(it.url);
      }
    }

    const rawList = await fetchLiveNewsFromBrowser(payload?.keywords || fresh.watchlist?.keywords || []);
    const nowMs = Date.now();
    const seen = new Set();
    const newlyAdded = [];

    for (const raw of rawList) {
      const fullText = `${raw.title} ${raw.description}`;
      if (!raw.title || !raw.link || !/常华森|夏飞雪|新聊斋/.test(fullText)) continue;
      if (['私生', '航班号', '酒店房号', '私下行程', '跟机', '住址'].some((k) => fullText.includes(k))) continue;
      const k = normTitleClient(raw.title);
      if (!k || existingKeys.has(k) || existingKeys.has(raw.link) || seen.has(k)) continue;

      const pub = formatBjtFromDate(raw.pubDate ? new Date(raw.pubDate) : new Date());
      const ageH = (nowMs - pub.ms) / 3600000;
      if (ageH > 72 || ageH < -6) continue;
      const isDelayed = ageH > 26;

      const cleanTitle = stripHtmlClient(raw.title).replace(/\s*[-–—|_]\s*[^-–—|_]{2,22}$/, '').trim();
      let cleanSummary = stripHtmlClient(raw.description);
      if (isSummaryDuplicateClient(cleanTitle, cleanSummary)) {
        const fetchedExcerpt = await fetchRealArticleExcerptClient(raw.link, cleanTitle);
        cleanSummary = fetchedExcerpt || '';
      }
      // 严守高质量：仅收录抓到真实中文正文的动态，不灌水空壳跳转条
      if (!cleanSummary || isSummaryDuplicateClient(cleanTitle, cleanSummary)) continue;
      seen.add(k);
      newlyAdded.push({
        id: `manual-live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        category: classifyClientItem(fullText),
        credibility: judgeClientCredibility(fullText),
        title: cleanTitle,
        summary: cleanSummary.slice(0, 185),
        platform: raw.provider || '公开媒体',
        account: stripHtmlClient(raw.source || raw.provider),
        publishTimeBJT: pub.short,
        actualDate: pub.date,
        isDelayed,
        originalDate: isDelayed ? pub.date : '',
        url: raw.link,
        sourceNote: '',
        mergedPlatforms: [],
        tags: extractClientTags(`${cleanTitle} ${cleanSummary}`),
        clipHighlight: '',
      });
      if (newlyAdded.length >= 10) break;
    }

    let todayDigest = (fresh.digests || []).find((d) => d.date === bjt.date);
    if (!todayDigest) {
      todayDigest = {
        date: bjt.date,
        cutoffTimeBJT: `${bjt.full.slice(0, 16)} (北京时间)`,
        windowDescription: `实时在线检索截至 ${bjt.full.slice(0, 16)}（北京时间），历史快报已独立留档。`,
        hasReliableNewItems: newlyAdded.length > 0,
        topSummary: newlyAdded.length > 0
          ? [`本次实时联网检索新增 ${newlyAdded.length} 条可核实公开动态。`, ...newlyAdded.slice(0, 2).map((x) => `【${x.category}】${x.title}`)]
          : ['截至本次实时检索，暂未发现超出已收录列表的新增动态（不填充旧闻）。'],
        urgentDeadlines: [
          '2026微博之夜线上投票截至 2027-01-06 12:00（每日任务票次日清零！）',
          '腾讯视频《新聊斋》VIP/SVIP 每晚 18:00 更新 2 集',
        ],
        items: [],
      };
      fresh.digests.unshift(todayDigest);
    } else {
      todayDigest.cutoffTimeBJT = `${bjt.full.slice(0, 16)} (北京时间)`;
    }

    if (newlyAdded.length > 0) {
      todayDigest.items = [...newlyAdded, ...todayDigest.items];
      todayDigest.hasReliableNewItems = true;
    }

    fresh.meta = {
      ...(fresh.meta || {}),
      lastCutoffBJT: `${bjt.full.slice(0, 16)} (北京时间)`,
    };

    APP_STATE = fresh;
    saveStaticOverlay();
    return {
      ok: true,
      state: fresh,
      summary: {
        message: newlyAdded.length > 0
          ? `实时联网检索成功！新增 ${newlyAdded.length} 条最新公开新闻并已同步入今日快报！`
          : `已完成实时联网检索（已同步云端最新数据，暂未发现更新条目，不填充旧闻）`,
      },
    };
  }
  if (url === '/api/checkin/toggle') {
    const today = bjt.date;
    if (!APP_STATE.checkins.dailyLogs[today]) {
      APP_STATE.checkins.dailyLogs[today] = { completedTasks: [], sealed: false, note: '' };
    }
    const log = APP_STATE.checkins.dailyLogs[today];
    if (payload.action === 'toggleTask' && payload.taskId) {
      const i = log.completedTasks.indexOf(payload.taskId);
      if (i >= 0) log.completedTasks.splice(i, 1);
      else log.completedTasks.push(payload.taskId);
    } else if (payload.action === 'stampSeal') {
      log.sealed = true;
      log.sealedAtBJT = bjt.full.slice(0, 16);
      if (!APP_STATE.checkins.signedDates.includes(today)) {
        APP_STATE.checkins.signedDates.push(today);
        APP_STATE.checkins.signedDates.sort();
      }
    } else if (payload.action === 'saveNote') {
      log.note = String(payload.note || '').slice(0, 200);
    }
    saveStaticOverlay();
    return { ok: true, checkins: APP_STATE.checkins };
  }
  if (url === '/api/drama/episode') {
    const ep = Number(payload.episode);
    const list = APP_STATE.dramaTracker.watchedEpisodes;
    const i = list.indexOf(ep);
    if (i >= 0) list.splice(i, 1);
    else list.push(ep);
    list.sort((a, b) => a - b);
    saveStaticOverlay();
    return { ok: true, dramaTracker: APP_STATE.dramaTracker };
  }
  if (url === '/api/archive/favorite') {
    const found = APP_STATE.archive.find((a) => a.id === payload.id);
    if (found) found.favorited = !found.favorited;
    saveStaticOverlay();
    return { ok: true, archive: APP_STATE.archive };
  }
  if (url === '/api/archive/item') {
    const item = {
      id: `arch-${Date.now()}`,
      type: payload.type || '高清图',
      roleTag: payload.roleTag || '夏飞雪·新聊斋',
      title: String(payload.title || '').trim(),
      platform: String(payload.platform || '微博').trim(),
      account: String(payload.account || '@常华森Waston工作室').trim(),
      date: String(payload.date || bjt.date).trim(),
      url: String(payload.url || '').trim(),
      highlight: String(payload.highlight || '').trim(),
      clipTips: String(payload.clipTips || '').trim(),
      tags: Array.isArray(payload.tags) ? payload.tags : String(payload.tags || '精选物料').split(/[,，\s]+/).filter(Boolean),
      favorited: true,
      credibility: payload.credibility || '官宣',
    };
    APP_STATE.archive.unshift(item);
    saveStaticOverlay();
    return { ok: true, item, state: APP_STATE };
  }
  if (url === '/api/digests/item') {
    const d = APP_STATE.digests.find((x) => x.date === (payload.digestDate || bjt.date)) || APP_STATE.digests[0];
    const item = {
      id: `manual-${Date.now()}`,
      category: payload.category || '本人及工作室更新',
      credibility: payload.credibility || '官宣',
      title: String(payload.title || '').trim(),
      summary: String(payload.summary || '').trim(),
      platform: String(payload.platform || '微博').trim(),
      account: String(payload.account || '@常华森').trim(),
      publishTimeBJT: String(payload.publishTimeBJT || bjt.full.slice(0, 16)),
      actualDate: String(payload.actualDate || bjt.date),
      isDelayed: Boolean(payload.isDelayed),
      originalDate: payload.isDelayed ? String(payload.originalDate || bjt.date) : '',
      url: String(payload.url || 'https://weibo.com/n/%E5%B8%B8%E5%8D%8E%E6%A3%AE'),
      sourceNote: '本机手动收录',
      mergedPlatforms: [],
      tags: ['手动收录'],
      clipHighlight: '',
    };
    if (d) d.items.unshift(item);
    saveStaticOverlay();
    return { ok: true, item, state: APP_STATE };
  }
  if (url === '/api/lanterns') {
    APP_STATE.lanterns.unshift({
      id: `lan-${Date.now()}`,
      text: String(payload.text || '').trim().slice(0, 120),
      author: String(payload.author || '一颗小花生').trim().slice(0, 24),
      style: payload.style || 'crimson',
      createdAtBJT: bjt.full.slice(0, 16),
    });
    saveStaticOverlay();
    return { ok: true, lanterns: APP_STATE.lanterns };
  }
  if (url === '/api/roles/heart') {
    const r = APP_STATE.roles.find((x) => x.id === payload.id);
    if (r) r.hearts = (r.hearts || 0) + 1;
    saveStaticOverlay();
    return { ok: true, roles: APP_STATE.roles };
  }
  if (url === '/api/watchlist') {
    if (Array.isArray(payload.keywords)) APP_STATE.watchlist.keywords = payload.keywords;
    if (typeof payload.reminderNote === 'string') APP_STATE.watchlist.reminderNote = payload.reminderNote;
    saveStaticOverlay();
    return { ok: true, watchlist: APP_STATE.watchlist };
  }
  if (url === '/api/fortune') {
    const pool = APP_STATE.fortune.pool || [];
    APP_STATE.fortune.lastDate = bjt.date;
    APP_STATE.fortune.current = pool[Math.floor(Math.random() * pool.length)];
    saveStaticOverlay();
    return { ok: true, fortune: APP_STATE.fortune };
  }
  if (url === '/api/theme-packs') {
    const newPack = {
      id: `custom-${Date.now()}`,
      name: String(payload.name || '').trim(),
      badge: '自定义新剧',
      dramaTitle: String(payload.dramaTitle || '').trim(),
      roleName: String(payload.roleName || '新角色').trim(),
      siteTitle: String(payload.siteTitle || '森筑小站').trim(),
      brandSeal: `常华森 · ${payload.roleName || '新剧专属'}`,
      subtitle: `${payload.dramaTitle}主题包 · 每日公开动态同步`,
      heroKicker: `${payload.dramaTitle} · ${payload.roleName || '常华森'}`,
      heroHeadingPrefix: String(payload.heroHeadingPrefix || `共赴${payload.dramaTitle}之约，`).trim(),
      heroHeadingAccent: '常来皆为森',
      heroDesc: `已切换至 ${payload.dramaTitle} 专属主题包！`,
      avatarUrl: './feixue-avatar.jpg?v=2',
      heroBgUrl: './liaozhai-scene.jpg',
      defaultColorTheme: payload.defaultColorTheme || 'sky',
      ambientMotif: payload.ambientMotif || 'starlight',
      islandTitle: `✨ ${String(payload.siteTitle || '森筑').slice(0, 4)}灵动岛`,
      mascotTag: `✨ 戳戳${payload.roleName || '森森'}`,
      sealText: `${(payload.roleName || '森森').slice(0, 2)}印`,
      mascotQuotes: [`“${payload.dramaTitle} ${payload.roleName || ''}前来报到！”`, '常来皆为森 ✨'],
    };
    const savedCustom = JSON.parse(localStorage.getItem(STATIC_PACKS_KEY) || '[]');
    savedCustom.push(newPack);
    localStorage.setItem(STATIC_PACKS_KEY, JSON.stringify(savedCustom));
    THEME_PACKS.push(newPack);
    return { ok: true, pack: newPack, themePacks: THEME_PACKS };
  }
  return { ok: true };
}

async function apiPost(url, payload = {}) {
  if (IS_STATIC_MODE) {
    return handleStaticApiPost(url, payload);
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || '请求失败');
  }
  return data;
}

function credibilityBadgeClass(c) {
  if (c === '官宣') return 'badge-official';
  if (c === '媒体报道') return 'badge-media';
  if (c === '粉丝记录') return 'badge-fan';
  return 'badge-unverified';
}

function calcStreak(signedDates = []) {
  if (!signedDates.length) return 0;
  const set = new Set(signedDates);
  const today = getBeijingNow().date;
  let cur = new Date(`${today}T00:00:00+08:00`);
  if (!set.has(today)) {
    cur.setDate(cur.getDate() - 1);
  }
  let streak = 0;
  while (true) {
    const key = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(cur);
    if (set.has(key)) {
      streak++;
      cur.setDate(cur.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

// ==================== 静默预加载并解码所有剧集主题资源（切肤零卡顿关键） ====================
const PRELOADED_IMG_SET = new Set();
let heroBgUseAlt = false;

function preloadImageUrl(url) {
  if (!url || PRELOADED_IMG_SET.has(url)) return;
  PRELOADED_IMG_SET.add(url);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  if (typeof img.decode === 'function') {
    img.decode().catch(() => {});
  }
}

function preloadAllThemeAssets() {
  const run = () => {
    for (const p of THEME_PACKS || []) {
      preloadImageUrl(p.avatarUrl);
      preloadImageUrl(p.heroBgUrl);
    }
  };
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(run, { timeout: 1500 });
  } else {
    setTimeout(run, 350);
  }
}

function crossfadeHeroBackground(url) {
  const primary = document.getElementById('hero-bg-art');
  const alt = document.getElementById('hero-bg-art-alt');
  if (!primary || !alt || !url) return;
  if (heroBgUseAlt) {
    primary.style.backgroundImage = `url('${url}')`;
    alt.classList.remove('visible');
    primary.style.opacity = '';
  } else {
    alt.style.backgroundImage = `url('${url}')`;
    alt.classList.add('visible');
    primary.style.opacity = '0';
  }
  heroBgUseAlt = !heroBgUseAlt;
}

// ==================== Drama Theme Packs (一键换剧主题包 · 差异化角色/场景/贴纸/动态画布) ====================
function applyThemePack(packId, { switchColor = true, initial = false } = {}) {
  const pack = THEME_PACKS.find((p) => p.id === packId) || THEME_PACKS[0];
  if (!pack) return;
  activePack = pack;
  localStorage.setItem('fx_pack_id', pack.id);

  document.title = `${pack.siteTitle} · 常华森实时追星站`;
  document.getElementById('brand-title-text').textContent = pack.siteTitle;
  document.getElementById('brand-seal-text').textContent = pack.brandSeal;
  document.getElementById('brand-sub-text').textContent = pack.subtitle;

  const brandImg = document.getElementById('brand-avatar-img');
  const mascotImg = document.getElementById('mascot-avatar-img');
  if (brandImg && brandImg.getAttribute('src') !== pack.avatarUrl) {
    brandImg.src = pack.avatarUrl;
    brandImg.alt = `${pack.dramaTitle} ${pack.roleName}`;
  }
  if (mascotImg && mascotImg.getAttribute('src') !== pack.avatarUrl) {
    mascotImg.src = pack.avatarUrl;
    mascotImg.alt = `${pack.dramaTitle} ${pack.roleName}`;
    if (!initial) jellyBounce(document.getElementById('mascot-btn'), 0.95);
  }

  document.getElementById('island-title').textContent = pack.islandTitle;
  if (initial) {
    const primary = document.getElementById('hero-bg-art');
    if (primary) primary.style.backgroundImage = `url('${pack.heroBgUrl}')`;
  } else {
    crossfadeHeroBackground(pack.heroBgUrl);
  }

  const kickerEl = document.getElementById('hero-kicker');
  if (kickerEl) kickerEl.textContent = pack.heroKicker;
  document.getElementById('hero-heading-prefix').textContent = pack.heroHeadingPrefix;
  document.getElementById('hero-heading-accent').textContent = pack.heroHeadingAccent;
  const descEl = document.getElementById('hero-desc');
  if (descEl) descEl.textContent = pack.heroDesc;
  document.getElementById('mascot-tag').textContent = pack.mascotTag;

  mascotIdx = 0;
  if (pack.mascotQuotes?.length) {
    document.getElementById('mascot-bubble').textContent = pack.mascotQuotes[0];
  }

  // 每部剧专属流光光晕配色
  const orbs = pack.orbColors || ['#60a5fa', '#e0505b', '#f5c96b'];
  document.documentElement.style.setProperty('--orb-1', orbs[0]);
  document.documentElement.style.setProperty('--orb-2', orbs[1]);
  document.documentElement.style.setProperty('--orb-3', orbs[2]);

  // 切换剧集专属 Canvas 物理动态背景 & 专属卡通 SVG 贴纸
  setLivingMotif(pack.ambientMotif || 'liaozhai', initial);
  renderThemeStickers(pack.stickerSet || pack.ambientMotif || 'liaozhai');

  if (switchColor && pack.defaultColorTheme) {
    applyTheme(pack.defaultColorTheme);
  }
  renderThemePacksUI();

  // 轻量化更新打卡页印章文字，避免重绘整张 Tab 导致卡顿
  const sealLabel = pack.sealText || '飞雪印';
  document.querySelectorAll('#seal-wall .seal-stamp.stamped span:first-child').forEach((el) => {
    el.textContent = sealLabel;
  });
  const sealBtn = document.getElementById('btn-stamp-seal');
  if (sealBtn) {
    sealBtn.textContent = sealBtn.textContent.includes('已盖') ? `🏮 今日已盖${sealLabel}` : `🧧 盖下今日${sealLabel}`;
  }
}

function renderThemePacksUI() {
  const curId = activePack?.id || THEME_PACKS[0]?.id;

  const headerList = document.getElementById('header-pack-list');
  if (headerList) {
    headerList.innerHTML = THEME_PACKS.map(
      (p) => `
        <button class="pack-pill-btn ${p.id === curId ? 'active' : ''}" data-select-pack="${escapeHtml(p.id)}">
          <span class="pack-pill-left">
            <img class="pack-mini-avatar" src="${escapeHtml(p.avatarUrl)}" alt="" loading="lazy" />
            <span>${escapeHtml(p.name)}</span>
          </span>
          <span class="badge badge-cat">${escapeHtml(p.badge)}</span>
        </button>`
    ).join('');
  }

  const gardenGrid = document.getElementById('garden-pack-grid');
  if (gardenGrid) {
    gardenGrid.innerHTML = THEME_PACKS.map(
      (p) => `
        <button class="pack-card ${p.id === curId ? 'active' : ''}" data-select-pack="${escapeHtml(p.id)}">
          <div>
            <div class="pack-card-top">
              <img class="pack-card-avatar" src="${escapeHtml(p.avatarUrl)}" alt="${escapeHtml(p.roleName)}" loading="lazy" />
              <span class="badge ${p.id === curId ? 'badge-official' : 'badge-media'}">${p.id === curId ? '当前使用' : escapeHtml(p.badge)}</span>
            </div>
            <div class="pack-card-title">${escapeHtml(p.name)}</div>
            <div class="pack-card-sub">${escapeHtml(p.dramaTitle)} · ${escapeHtml(p.roleName)}</div>
          </div>
          <div style="margin-top:10px;font-size:0.8rem;color:var(--accent);font-weight:700;">
            ${p.id === curId ? '✓ 已启用此主题包' : '点击丝滑换装 →'}
          </div>
        </button>`
    ).join('');
  }
}

// ==================== DIY Theme & Font Scale ====================
function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function mixHex(hex, targetRgb, weight) {
  const { r, g, b } = hexToRgb(hex);
  const nr = Math.round(r * (1 - weight) + targetRgb.r * weight);
  const ng = Math.round(g * (1 - weight) + targetRgb.g * weight);
  const nb = Math.round(b * (1 - weight) + targetRgb.b * weight);
  return `rgb(${nr}, ${ng}, ${nb})`;
}

function clearCustomThemeVars() {
  const props = [
    '--bg', '--bg-elev', '--bg-card', '--bg-card-2',
    '--header-bg', '--surface-subtle', '--hero-bg', '--hero-overlay',
    '--hero-stat-bg', '--border', '--border-accent',
    '--text', '--text-muted', '--indigo', '--indigo-bright', '--accent', '--gold',
  ];
  for (const p of props) {
    document.body.style.removeProperty(p);
  }
}

function applyTheme(themeId, customHex = null) {
  const body = document.body;
  body.className = '';
  clearCustomThemeVars();

  if (themeId === 'custom' && customHex) {
    const { r, g, b } = hexToRgb(customHex);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const isLight = luminance > 0.54;
    body.classList.add(isLight ? 'theme-light-mode' : 'theme-night');
    body.classList.add('theme-custom');

    body.style.setProperty('--bg', customHex);
    if (isLight) {
      const cardSoft = mixHex(customHex, { r: 255, g: 255, b: 255 }, 0.78);
      body.style.setProperty('--bg-elev', mixHex(customHex, { r: 220, g: 228, b: 240 }, 0.32));
      body.style.setProperty('--bg-card', '#ffffff');
      body.style.setProperty('--bg-card-2', cardSoft);
      body.style.setProperty('--header-bg', `rgba(${r}, ${g}, ${b}, 0.93)`);
      body.style.setProperty('--surface-subtle', mixHex(customHex, { r: 255, g: 255, b: 255 }, 0.52));
      body.style.setProperty('--hero-bg', `linear-gradient(135deg, #ffffff 0%, ${cardSoft} 55%, ${customHex} 100%)`);
      body.style.setProperty('--hero-overlay', `linear-gradient(100deg, rgba(255,255,255,0.92) 0%, rgba(${r},${g},${b},0.78) 65%, rgba(${r},${g},${b},0.68) 100%)`);
      body.style.setProperty('--hero-stat-bg', 'rgba(255, 255, 255, 0.86)');
      body.style.setProperty('--border', mixHex(customHex, { r: 70, g: 88, b: 120 }, 0.25));
      body.style.setProperty('--border-accent', 'rgba(44, 95, 184, 0.42)');
      body.style.setProperty('--text', '#1c2434');
      body.style.setProperty('--text-muted', '#536078');
      body.style.setProperty('--indigo', '#2c5fb8');
      body.style.setProperty('--indigo-bright', '#1e4b99');
      body.style.setProperty('--accent', '#2c5fb8');
      body.style.setProperty('--gold', '#b56c08');
    } else {
      body.style.setProperty('--bg-elev', mixHex(customHex, { r: 255, g: 255, b: 255 }, 0.08));
      body.style.setProperty('--bg-card', mixHex(customHex, { r: 255, g: 255, b: 255 }, 0.12));
      body.style.setProperty('--bg-card-2', mixHex(customHex, { r: 255, g: 255, b: 255 }, 0.17));
      body.style.setProperty('--header-bg', `rgba(${r}, ${g}, ${b}, 0.92)`);
      body.style.setProperty('--surface-subtle', 'rgba(0, 0, 0, 0.25)');
      body.style.setProperty('--hero-bg', `linear-gradient(135deg, ${mixHex(customHex, { r: 255, g: 255, b: 255 }, 0.14)} 0%, ${customHex} 100%)`);
      body.style.setProperty('--hero-overlay', `linear-gradient(100deg, rgba(${r},${g},${b},0.88) 0%, rgba(${r},${g},${b},0.74) 100%)`);
      body.style.setProperty('--hero-stat-bg', 'rgba(0, 0, 0, 0.28)');
      body.style.setProperty('--border', mixHex(customHex, { r: 255, g: 255, b: 255 }, 0.26));
      body.style.setProperty('--text', '#f7f1e5');
      body.style.setProperty('--text-muted', '#c5d2ea');
      body.style.setProperty('--accent', '#f5c96b');
    }
    localStorage.setItem('fx_theme', 'custom');
    localStorage.setItem('fx_custom_hex', customHex);
    document.getElementById('custom-bg-picker').value = customHex;
    document.getElementById('custom-hex-label').textContent = customHex.toUpperCase();
  } else {
    const preset = THEME_PRESETS.find((t) => t.id === themeId) || THEME_PRESETS[0];
    body.classList.add(`theme-${preset.id}`);
    if (preset.isLight) body.classList.add('theme-light-mode');
    localStorage.setItem('fx_theme', preset.id);
  }

  document.querySelectorAll('.swatch-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeId === themeId);
  });
}

function applyFontScale(scale) {
  const num = Number(scale) || 1;
  document.documentElement.style.setProperty('--font-scale', String(num));
  localStorage.setItem('fx_font_scale', String(num));
  document.querySelectorAll('[data-font-scale]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.fontScale) === num);
  });
  requestAnimationFrame(() => {
    const activeTab = document.querySelector('.nav-tab.active');
    if (activeTab) updateLiquidNav(activeTab, true);
  });
}

function renderThemeSwatches() {
  const activeTheme = localStorage.getItem('fx_theme') || 'sky';
  const html = THEME_PRESETS.map(
    (t) => `
      <button class="swatch-btn ${activeTheme === t.id ? 'active' : ''}" data-theme-id="${t.id}">
        <span class="swatch-dot" style="background:${t.dot};"></span>
        <span>${t.name}</span>
      </button>`
  ).join('');
  document.getElementById('header-swatch-grid').innerHTML = html;
  document.getElementById('garden-swatch-grid').innerHTML = html;
}

// ==================== Live Clock & Countdowns ====================
function updateClockAndCountdowns() {
  const bjt = getBeijingNow();
  document.getElementById('clock-text').textContent = `北京时间 ${bjt.full}`;

  const nowMs = Date.now();
  let nextDrama = new Date(`${bjt.date}T18:00:00+08:00`).getTime();
  if (nowMs > nextDrama) {
    nextDrama += 24 * 3600 * 1000;
  }
  const diffD = Math.max(0, nextDrama - nowMs);
  const dh = Math.floor(diffD / 3600000);
  const dm = Math.floor((diffD % 3600000) / 60000);
  const ds = Math.floor((diffD % 60000) / 1000);
  const cdStr = `${String(dh).padStart(2, '0')}:${String(dm).padStart(2, '0')}:${String(ds).padStart(2, '0')}`;
  document.getElementById('stat-drama-countdown').textContent = cdStr;
  updateIslandCountdown(`18:00追剧 ${cdStr}`);

  const voteDeadline = new Date('2027-01-06T12:00:00+08:00').getTime();
  const diffV = voteDeadline - nowMs;
  if (diffV > 0) {
    const days = Math.floor(diffV / 86400000);
    const hours = Math.floor((diffV % 86400000) / 3600000);
    document.getElementById('stat-vote-countdown').textContent = `剩 ${days} 天 ${hours} 小时`;
  } else {
    document.getElementById('stat-vote-countdown').textContent = '投票已截止';
  }
}

// ==================== Tab Switching Helper ====================
function switchToTab(tabId) {
  const btn = document.querySelector(`.nav-tab[data-tab="${tabId}"]`);
  const panel = document.getElementById(`tab-${tabId}`);
  if (!btn || !panel) return;
  document.querySelectorAll('.nav-tab').forEach((b) => b.classList.remove('active'));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
  btn.classList.add('active');
  updateLiquidNav(btn);
  panel.classList.add('active');
  animateSpatialFoldIn(panel);
}

// ==================== Renderers ====================
// ==================== Mobile / WeChat Smart App-Wake URLs ====================
const IS_WECHAT = /MicroMessenger/i.test(navigator.userAgent);
const IS_MOBILE = IS_WECHAT || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

function resolvePortalUrl(p) {
  if (!IS_MOBILE) return p.url;
  const name = p.name || '';
  if (name.includes('常华森 · 微博')) return 'https://m.weibo.cn/n/%E5%B8%B8%E5%8D%8E%E6%A3%AE';
  if (name.includes('工作室 · 微博')) return 'https://m.weibo.cn/n/%E5%B8%B8%E5%8D%8E%E6%A3%AEWaston%E5%B7%A5%E4%BD%9C%E5%AE%A4';
  if (name.includes('超话')) return 'https://m.weibo.cn/p/index?containerid=100808b2b1b36be9ca2830f6a27e742a78f307';
  if (name.includes('新聊斋官微')) return 'https://m.weibo.cn/n/%E6%96%B0%E8%81%8A%E6%96%8B%E5%AE%98%E5%BE%AE';
  if (name.includes('腾讯视频')) return 'https://m.v.qq.com/search.html?act=0&keyWord=%E6%96%B0%E8%81%8A%E6%96%8B';
  if (name.includes('B站')) return 'https://m.bilibili.com/search?keyword=%E5%B8%B8%E5%8D%8E%E6%A3%AE%20%E5%A4%8F%E9%A3%9E%E9%9B%AA';
  if (name.includes('豆瓣')) return 'https://m.douban.com/search/?query=%E6%96%B0%E8%81%8A%E6%96%8B';
  if (name.includes('常华森 · 抖音')) return 'https://m.douyin.com/share/user/MS4wLjABAAAAi9mQ08rLq963gJgKjY29aHk14xX2gW88b50XlV5bY64';
  if (name.includes('工作室 · 抖音')) return 'https://www.iesdouyin.com/share/search/chsstudio';
  if (name.includes('小红书')) return 'https://www.xiaohongshu.com/search_result?keyword=%E5%B8%B8%E5%8D%8E%E6%A3%AE';
  return p.url;
}

function renderPortals() {
  const envBadge = document.getElementById('portal-env-badge');
  if (envBadge) {
    envBadge.textContent = IS_WECHAT
      ? '📱 微信模式 · 点击进入支持一键打开 App 的移动页'
      : IS_MOBILE
      ? '📱 手机模式 · 已切换移动唤起页'
      : '';
  }
  const list = document.getElementById('portals-list');
  list.innerHTML = (APP_STATE.officialPortals || [])
    .map((p) => {
      const targetUrl = resolvePortalUrl(p);
      const wxTag = IS_WECHAT && p.name.includes('腾讯视频') ? ' · 微信直开' : '';
      return `
      <a class="portal-chip" href="${escapeHtml(targetUrl)}" ${IS_WECHAT ? '' : 'target="_blank" rel="noopener noreferrer"'}>
        <span>${escapeHtml(p.name)}${wxTag}</span>
        <span aria-hidden="true">↗</span>
      </a>`;
    })
    .join('');
}

function fmtCompactNum(n) {
  const num = Number(n) || 0;
  if (num >= 10000) return `${(num / 10000).toFixed(1)}万`;
  return String(num);
}

function getPlatformClass(platform = '') {
  if (platform.includes('微博')) return 'plat-weibo';
  if (platform.includes('B站') || platform.includes('Bili')) return 'plat-bili';
  if (platform.includes('豆瓣')) return 'plat-douban';
  return 'plat-media';
}

function buildMetricsHtml(item) {
  const m = item.metrics || {};
  const pills = [];
  if (m.likes > 0) pills.push(`<span class="metric-pill">❤️ ${fmtCompactNum(m.likes)}</span>`);
  if (m.comments > 0) pills.push(`<span class="metric-pill">💬 ${fmtCompactNum(m.comments)}</span>`);
  if (m.reposts > 0) pills.push(`<span class="metric-pill">🔁 ${fmtCompactNum(m.reposts)}</span>`);
  if (m.play > 0) pills.push(`<span class="metric-pill">▶ ${fmtCompactNum(m.play)}</span>`);
  if (m.danmaku > 0) pills.push(`<span class="metric-pill">弹幕 ${fmtCompactNum(m.danmaku)}</span>`);
  if (m.replies > 0) pills.push(`<span class="metric-pill">💬 ${m.replies} 条热议</span>`);
  if (item.mediaLabel) pills.push(`<span class="metric-pill metric-media">🎬 ${escapeHtml(item.mediaLabel)}</span>`);
  return pills.length ? `<div class="metrics-row">${pills.join('')}</div>` : '';
}

function buildImagesHtml(item) {
  const imgs = (item.images || []).filter(Boolean).slice(0, 3);
  if (!imgs.length) return '';
  const cls = imgs.length === 1 ? 'card-media-single' : 'card-media-grid';
  return `
    <div class="${cls}">
      ${imgs
        .map(
          (src) =>
            `<img src="${escapeHtml(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()" />`
        )
        .join('')}
    </div>`;
}

function resolveItemUrl(item) {
  if (IS_MOBILE && item.url?.includes('weibo.com/n/')) {
    return item.url.replace('https://weibo.com/n/', 'https://m.weibo.cn/n/');
  }
  if (IS_MOBILE && item.url?.includes('v.qq.com/x/search/')) {
    return 'https://m.v.qq.com/search.html?act=0&keyWord=%E6%96%B0%E8%81%8A%E6%96%8B';
  }
  return item.url || '#';
}

function renderSummaryBlock(text = '', id = '') {
  if (!text) return '';
  if (text.length <= 185) {
    return `<p class="news-summary">${escapeHtml(text)}</p>`;
  }
  const shortText = `${text.slice(0, 170)}…`;
  return `
    <p class="news-summary expandable-summary" data-expanded="0">
      <span class="summary-short">${escapeHtml(shortText)}</span>
      <span class="summary-full hidden">${escapeHtml(text)}</span>
      <button type="button" class="btn-expand-text" data-toggle-expand="${escapeHtml(id)}">展开全文 ▾</button>
    </p>`;
}

function renderCardHtml(item, { spotlight = false } = {}) {
  const cleanTitle = stripHtmlClient(item.title || '');
  const rawSummary = stripHtmlClient(item.summary || '');
  const cleanAccount = stripHtmlClient(item.account || '');
  const postUrl = resolveItemUrl(item);
  const platCls = getPlatformClass(item.platform || '');
  const metricsHtml = buildMetricsHtml(item);
  const mediaHtml = buildImagesHtml(item);
  const delayedBadge = item.isDelayed
    ? `<span class="badge badge-delayed">原日期 ${escapeHtml(item.originalDate || item.actualDate)}</span>`
    : '';
  const isSelf = item.isSelf || cleanAccount === '@常华森';
  const isStudio = cleanAccount === '@常华森Waston工作室';
  const isQuoteCard = Boolean(item.isShortQuote || (isSelf && rawSummary && rawSummary.length <= 42 && !/^#/.test(cleanTitle)));

  const authorBadge = isSelf
    ? '<span class="badge badge-self">🌟 常华森本人</span>'
    : isStudio
    ? '<span class="badge badge-studio">🎬 官方工作室</span>'
    : `<span class="badge ${platCls}">${escapeHtml(item.platform || '资讯')}</span>`;

  // 彻底消除“标题把正文截一半、下面又把正文复读一遍”的问题！
  let bodyHtml = '';
  if (isQuoteCard) {
    bodyHtml = `<blockquote class="quote-bubble-text">“${escapeHtml(rawSummary || cleanTitle)}”</blockquote>`;
  } else if (item.hideRedundantTitle && rawSummary) {
    bodyHtml = renderSummaryBlock(rawSummary, item.id);
  } else {
    const isDuplicateBody = !rawSummary || isSummaryDuplicateClient(cleanTitle, rawSummary);
    bodyHtml = `
      <h3 class="news-title">${escapeHtml(cleanTitle)}</h3>
      ${isDuplicateBody ? '' : renderSummaryBlock(rawSummary, item.id)}
    `;
  }

  return `
    <article class="news-card ${spotlight ? 'news-card-spotlight' : ''} ${isSelf ? 'card-is-self' : ''}">
      <div>
        <div class="news-card-top">
          <div class="news-badges">
            ${authorBadge}
            <span class="badge badge-cat">${escapeHtml(item.category)}</span>
            ${delayedBadge}
          </div>
          <span class="news-time-chip">${escapeHtml((item.publishTimeBJT || '').slice(5))}</span>
        </div>
        ${bodyHtml}
        ${mediaHtml}
        ${metricsHtml}
      </div>
      <div class="news-footer">
        <div class="news-account-chip">${escapeHtml(cleanAccount)}</div>
        <div style="display:flex;gap:8px;align-items:center;">
          <button class="btn btn-ghost btn-sm jelly-btn" data-save-to-archive="${escapeHtml(item.id)}">📥 收藏</button>
          <a class="btn btn-outline btn-sm" href="${escapeHtml(postUrl)}" ${IS_WECHAT ? '' : 'target="_blank" rel="noopener noreferrer"'}>原帖 ↗</a>
        </div>
      </div>
    </article>`;
}

function renderDigest() {
  const digests = [...(APP_STATE.digests || [])].sort((a, b) => b.date.localeCompare(a.date));
  if (!digests.length) return;
  if (!selectedDigestDate || !digests.some((d) => d.date === selectedDigestDate)) {
    selectedDigestDate = digests[0].date;
  }
  const curIdx = digests.findIndex((d) => d.date === selectedDigestDate);
  const digest = digests[curIdx] || digests[0];
  const todayStr = getBeijingNow().date;

  const cutoffEl = document.getElementById('stat-cutoff');
  if (cutoffEl) cutoffEl.textContent = (digests[0].cutoffTimeBJT || '').replace(' (北京时间)', '');

  const pillsEl = document.getElementById('digest-date-pills');
  pillsEl.innerHTML = digests
    .slice(0, 6)
    .map((d) => {
      const label = d.date === todayStr ? `${d.date.slice(5)} 今日` : d.date.slice(5);
      return `<button class="date-pill ${d.date === digest.date ? 'active' : ''}" data-pick-date="${d.date}">${label}</button>`;
    })
    .join('');

  document.getElementById('btn-prev-day').disabled = curIdx >= digests.length - 1;
  document.getElementById('btn-next-day').disabled = curIdx <= 0;

  const sel = document.getElementById('digest-date-select');
  sel.innerHTML = digests
    .map((d) => `<option value="${d.date}" ${d.date === digest.date ? 'selected' : ''}>${d.date}${d.date === todayStr ? ' (今日)' : ' (历史归档)'}</option>`)
    .join('');

  document.getElementById('digest-day-tag').textContent = digest.date === todayStr ? '今日头条' : '历史归档';
  document.getElementById('digest-date-heading').textContent = digest.date;
  document.getElementById('digest-cutoff-label').textContent = (digest.cutoffTimeBJT || '').replace(' (北京时间)', '');

  // 第一眼紧急/直播提醒胶囊条
  const urgentStrip = document.getElementById('digest-urgent-strip');
  if (urgentStrip) {
    urgentStrip.innerHTML = (digest.urgentDeadlines || [])
      .map((s) => {
        const isLive = /直播|养花局|陪看/.test(s);
        return `<div class="urgent-pill ${isLive ? 'urgent-pill-live' : ''}">${escapeHtml(s)}</div>`;
      })
      .join('');
  }

  // 真·今日看点亮点卡（替换原来公式化的小圆点文字）
  const topSumEl = document.getElementById('digest-top-summary');
  if (topSumEl) {
    topSumEl.innerHTML = (digest.topSummary || [])
      .map((s) => {
        const isHot = /直播|本人/.test(s);
        return `<div class="headline-chip ${isHot ? 'headline-chip-hot' : ''}">${escapeHtml(s)}</div>`;
      })
      .join('');
  }

  const kw = digestSearchText.trim().toLowerCase();
  const filtered = (digest.items || []).filter((item) => {
    if (selectedCategory !== 'ALL' && item.category !== selectedCategory) return false;
    if (selectedCredibility !== 'ALL' && item.credibility !== selectedCredibility) return false;
    if (kw) {
      const hay = `${item.title} ${item.summary} ${item.account} ${item.platform} ${(item.tags || []).join(' ')}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  // 🌟 把「本人 & 工作室一手动态」单独置顶高亮，一眼先看本人说了什么、发了什么图！
  const spotlightEl = document.getElementById('official-spotlight');
  const shouldSplitSpotlight =
    (selectedCategory === 'ALL' || selectedCategory === '本人及工作室更新') && !kw;

  const officialItems = shouldSplitSpotlight
    ? filtered.filter(
        (it) => it.isOfficialAuthor || it.account === '@常华森' || it.account === '@常华森Waston工作室'
      )
    : [];
  const restItems = shouldSplitSpotlight
    ? filtered.filter((it) => !officialItems.includes(it))
    : filtered;

  if (spotlightEl) {
    if (officialItems.length > 0) {
      spotlightEl.classList.remove('hidden');
      spotlightEl.innerHTML = `
        <div class="spotlight-head">
          <h3>🌟 本人 & 工作室一手直击</h3>
          <span class="spotlight-count">${officialItems.length} 条最新</span>
        </div>
        <div class="spotlight-grid">
          ${officialItems.map((it) => renderCardHtml(it, { spotlight: true })).join('')}
        </div>`;
    } else {
      spotlightEl.classList.add('hidden');
      spotlightEl.innerHTML = '';
    }
  }

  const container = document.getElementById('digest-list');
  if (!restItems.length && !officialItems.length) {
    container.innerHTML = `
      <div class="empty-bulletin">
        <h3>🏮 暂无匹配条目</h3>
      </div>`;
    return;
  }

  container.innerHTML = restItems.length
    ? restItems.map((item) => renderCardHtml(item)).join('')
    : '';
}

function renderCalendarAndDrama() {
  const [yearStr, monthStr] = selectedCalMonth.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  document.getElementById('calendar-month-title').textContent = `${year}年${month}月 · 动态追星与追剧月历`;

  const firstDay = new Date(year, month - 1, 1);
  const daysInMonth = new Date(year, month, 0).getDate();
  let startOffset = firstDay.getDay() - 1;
  if (startOffset < 0) startOffset = 6;

  const todayStr = getBeijingNow().date;
  const dt = APP_STATE.dramaTracker || {};
  const airStart = dt.airingStartDate || '2026-12-16';
  const airEnd = dt.airingEndDate || '2027-01-05';
  const digestDates = new Set((APP_STATE.digests || []).map((d) => d.date));

  // 动态按事件数据构建日期映射（不再硬编码！）
  const eventMap = new Map();
  for (const ev of APP_STATE.events || []) {
    if (!ev.date || ev.id === 'evt-xlz-daily') continue;
    if (!eventMap.has(ev.date)) eventMap.set(ev.date, []);
    const cls = /投票|截止/.test(ev.type + ev.status) ? 'cal-mini-red' : /剧集/.test(ev.type) ? 'cal-mini-blue' : 'cal-mini-gold';
    const shortTitle = ev.title.replace(/《.*?》|2026腾讯视频|2026|（.*?）/g, '').trim().slice(0, 8);
    eventMap.get(ev.date).push({ cls, text: `${cls === 'cal-mini-red' ? '⏰' : '🌟'} ${shortTitle}` });
  }

  const grid = document.getElementById('calendar-grid');
  let html = '';

  for (let i = 0; i < startOffset; i++) {
    html += `<div class="cal-day empty"></div>`;
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${yearStr}-${monthStr}-${String(day).padStart(2, '0')}`;
    const isToday = dateStr === todayStr;
    const hasDigest = digestDates.has(dateStr);
    const markers = [];

    if (dateStr >= airStart && dateStr <= airEnd) {
      markers.push({ cls: 'cal-mini-blue', text: `📺 ${dt.title || '新聊斋'} 18:00` });
    }
    if (eventMap.has(dateStr)) {
      markers.push(...eventMap.get(dateStr));
    }
    if (hasDigest) {
      markers.push({ cls: 'cal-mini-gold', text: '📜 已留档快报' });
    }

    html += `
      <div class="cal-day ${isToday ? 'today' : ''} ${hasDigest ? 'has-digest' : ''}" ${hasDigest ? `data-jump-digest="${dateStr}" title="点击查看 ${dateStr} 每日快报"` : ''}>
        <span class="cal-day-num">${day}${isToday ? ' · 今' : ''}</span>
        <div class="cal-day-events">
          ${markers.slice(0, 3).map((m) => `<span class="cal-mini-tag ${m.cls}" title="${escapeHtml(m.text)}">${escapeHtml(m.text)}</span>`).join('')}
        </div>
      </div>`;
  }
  grid.innerHTML = html;

  const eventsEl = document.getElementById('events-list');
  eventsEl.innerHTML = (APP_STATE.events || [])
    .map(
      (ev) => `
      <div class="event-card ${/截止/.test(ev.status) ? 'urgent' : ''}">
        <div class="event-head">
          <h4 class="event-title">${escapeHtml(ev.title)}</h4>
          <span class="badge ${/截止/.test(ev.status) ? 'badge-official' : 'badge-media'}">${escapeHtml(ev.status)}</span>
        </div>
        <div class="news-badges" style="margin-bottom:4px;">
          <span class="badge ${credibilityBadgeClass(ev.credibility)}">${escapeHtml(ev.credibility)}</span>
          <span class="badge badge-cat">${escapeHtml(ev.type)}</span>
        </div>
        <div class="event-details">
          <div>📅 <strong>日期与截止：</strong>${escapeHtml(ev.dateDisplay)}</div>
          <div>📍 <strong>城市与场地：</strong>${escapeHtml(ev.city)} · ${escapeHtml(ev.venue)}</div>
          <div>🎟️ <strong>参与条件：</strong>${escapeHtml(ev.requirement)}</div>
          <div>🔔 <strong>最新备注/变更：</strong>${escapeHtml(ev.changes)}</div>
        </div>
        <a class="btn btn-outline btn-sm" href="${escapeHtml(ev.entryUrl)}" target="_blank" rel="noopener noreferrer">前往官方入口 ↗</a>
      </div>`
    )
    .join('');

  const watchedSet = new Set(dt.watchedEpisodes || []);
  document.getElementById('drama-watched-count').textContent = watchedSet.size;
  document.getElementById('drama-progress-fill').style.width = `${Math.round((watchedSet.size / (dt.totalEpisodes || 40)) * 100)}%`;
  const airedInfo = dt.airedEpisodes ? ` · 平台按北京时间实时已更新至第 ${dt.airedEpisodes} 集` : '';
  document.getElementById('drama-subtitle').textContent = `常华森 饰 夏飞雪 × 张淼怡 饰 喜悦${airedInfo} · 点击集数标记已追`;

  document.getElementById('drama-units-grid').innerHTML = (dt.units || [])
    .map((u) => {
      let eps = '';
      for (let e = u.range[0]; e <= u.range[1]; e++) {
        eps += `<button class="ep-btn ${watchedSet.has(e) ? 'watched' : ''}" data-ep="${e}" title="标记第${e}集">${e}</button>`;
      }
      return `
        <div class="unit-box">
          <div class="unit-head">
            <span class="unit-title">${escapeHtml(u.name)}</span>
            <span class="badge badge-cat">${escapeHtml(u.status)}</span>
          </div>
          <p class="unit-desc">${escapeHtml(u.highlight)}</p>
          <div class="ep-chips">${eps}</div>
        </div>`;
    })
    .join('');
}

function renderCheckins() {
  const ck = APP_STATE.checkins;
  const today = getBeijingNow().date;
  const log = ck.dailyLogs[today] || { completedTasks: [], sealed: false, note: '' };
  const streak = calcStreak(ck.signedDates || []);
  const totalDays = (ck.signedDates || []).length;
  const sealLabel = activePack?.sealText || '飞雪印';

  const streakEl = document.getElementById('stat-streak');
  if (streakEl) streakEl.textContent = `${streak} 天`;
  document.getElementById('streak-days-big').textContent = `${streak} 天`;
  document.getElementById('total-signed-days').textContent = `${totalDays} 天`;

  let level = '见习小花生';
  if (totalDays >= 30) level = '飞雪大侠首席花生';
  else if (totalDays >= 14) level = '聊斋画卷守护者';
  else if (totalDays >= 5) level = '捉妖司正式书童';
  document.getElementById('fan-level-badge').textContent = `🏅 ${level}`;

  document.getElementById('checkin-tasks-list').innerHTML = (ck.tasks || [])
    .map((t) => {
      const done = (log.completedTasks || []).includes(t.id);
      return `
        <div class="task-item ${done ? 'done' : ''}">
          <div class="task-left" data-toggle-task="${escapeHtml(t.id)}">
            <span class="task-check">${done ? '✓' : ''}</span>
            <div>
              <div class="task-title">${escapeHtml(t.title)}</div>
              <div class="task-desc">${escapeHtml(t.desc)} (+${t.points} 灵力值)</div>
            </div>
          </div>
          <a class="btn btn-outline btn-sm" href="${escapeHtml(t.url)}" target="_blank" rel="noopener noreferrer">去完成 ↗</a>
        </div>`;
    })
    .join('');

  document.getElementById('checkin-note-input').value = log.note || '';

  const sealBtn = document.getElementById('btn-stamp-seal');
  if (log.sealed) {
    document.getElementById('seal-status-title').textContent = `✅ 今日已盖章（${log.sealedAtBJT || today}）`;
    document.getElementById('seal-status-sub').textContent = `已完成今日超话与追星打卡，明天继续保持～`;
    sealBtn.textContent = `🏮 今日已盖${sealLabel}`;
  } else {
    document.getElementById('seal-status-title').textContent = '今日尚未加盖朱砂印章';
    document.getElementById('seal-status-sub').textContent = `已完成 ${(log.completedTasks || []).length} / ${ck.tasks.length} 项任务，完成后盖下今日专属${sealLabel}！`;
    sealBtn.textContent = `🧧 盖下今日${sealLabel}`;
  }

  const wallEl = document.getElementById('seal-wall');
  const signedSet = new Set(ck.signedDates || []);
  let wallHtml = '';
  for (let i = 13; i >= 0; i--) {
    const d = new Date(`${today}T00:00:00+08:00`);
    d.setDate(d.getDate() - i);
    const key = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(d);
    const shortD = key.slice(5);
    const isSigned = signedSet.has(key);
    wallHtml += `
      <div class="seal-stamp ${isSigned ? 'stamped' : ''}" title="${key}">
        <span>${isSigned ? escapeHtml(sealLabel) : '未签'}</span>
        <span>${shortD}</span>
      </div>`;
  }
  wallEl.innerHTML = wallHtml;

  document.getElementById('copy-templates').innerHTML = COPY_TEMPLATES.map(
    (tpl, idx) => `
      <div class="template-box">
        <strong>${escapeHtml(tpl.title)}</strong>
        <p class="muted">${escapeHtml(tpl.text)}</p>
        <button class="btn btn-gold btn-sm jelly-btn" data-copy-tpl="${idx}">📋 一键复制文案</button>
      </div>`
  ).join('');
}

function renderArchive() {
  const kw = archiveSearchText.trim().toLowerCase();
  const list = (APP_STATE.archive || []).filter((item) => {
    if (selectedArchiveType === 'FAV' && !item.favorited) return false;
    if (selectedArchiveType !== 'ALL' && selectedArchiveType !== 'FAV' && item.type !== selectedArchiveType) return false;
    if (kw) {
      const hay = `${item.title} ${item.roleTag} ${item.highlight} ${item.clipTips} ${(item.tags || []).join(' ')}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  const grid = document.getElementById('archive-grid');
  if (!list.length) {
    grid.innerHTML = `<div class="empty-bulletin"><h3>暂无匹配的归档物料</h3><p class="muted">可以点击右上角「➕ 归档新物料」收录你新发现的高清图或神仙二创！</p></div>`;
    return;
  }

  grid.innerHTML = list
    .map(
      (item) => `
      <article class="archive-card">
        <div>
          <div class="archive-top">
            <div class="news-badges" style="margin:0;">
              <span class="badge badge-official">${escapeHtml(item.type)}</span>
              <span class="badge badge-media">${escapeHtml(item.roleTag)}</span>
              <span class="badge ${credibilityBadgeClass(item.credibility)}">${escapeHtml(item.credibility || '官宣')}</span>
            </div>
            <button class="fav-btn ${item.favorited ? 'active' : ''}" data-fav-id="${escapeHtml(item.id)}">
              ${item.favorited ? '❤️ 已收藏' : '🤍 收藏'}
            </button>
          </div>
          <h3 class="news-title">${escapeHtml(item.title)}</h3>
          <div class="muted" style="font-size:0.84rem;margin-bottom:8px;">
            📅 ${escapeHtml(item.date)} · 📱 ${escapeHtml(item.platform)} · 👤 ${escapeHtml(item.account)}
          </div>
          <p class="news-summary"><strong>✨ 看点简述：</strong>${escapeHtml(item.highlight)}</p>
          ${
            item.clipTips
              ? `<div class="news-clip-tip">✂️ <strong>可剪辑亮点：</strong>${escapeHtml(item.clipTips)}</div>`
              : ''
          }
        </div>
        <div class="news-footer">
          <div class="tags-row">
            ${(item.tags || []).map((t) => `<span class="tag-mini">#${escapeHtml(t)}</span>`).join('')}
          </div>
          ${
            item.url
              ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">直达原物料 ↗</a>`
              : ''
          }
        </div>
      </article>`
    )
    .join('');
}

async function handleRoleHeart(roleId) {
  const res = await apiPost('/api/roles/heart', { id: roleId });
  APP_STATE.roles = res.roles;
  renderGarden();
}

function renderGarden() {
  renderThemePacksUI();

  const f = APP_STATE.fortune;
  const fBox = document.getElementById('fortune-display');
  if (f && f.current) {
    fBox.innerHTML = `
      <div class="fortune-level">${escapeHtml(f.current.level)}</div>
      <div style="font-weight:800;font-size:1.1rem;">${escapeHtml(f.current.title)}</div>
      <div class="fortune-poem">「${escapeHtml(f.current.poem)}」</div>
      <p class="muted" style="margin:8px 0;">${escapeHtml(f.current.advice)}</p>
      <div class="badge badge-fan" style="display:inline-block;">今日护佑角色：${escapeHtml(f.current.luckyRole)}</div>
    `;
  }

  const wl = APP_STATE.watchlist || { keywords: [], reminderNote: '' };
  document.getElementById('watchlist-tags').innerHTML = (wl.keywords || [])
    .map(
      (kw) => `
      <span class="kw-chip">
        #${escapeHtml(kw)}
        <button class="kw-del" data-del-kw="${escapeHtml(kw)}" title="移除关键词">×</button>
      </span>`
    )
    .join('');
  document.getElementById('watchlist-reminder').value = wl.reminderNote || '';

  renderStackedDeck(APP_STATE.roles || [], handleRoleHeart);

  document.getElementById('roles-grid').innerHTML = (APP_STATE.roles || [])
    .map(
      (r) => `
      <div class="role-item tilt-3d" style="--role-color:${escapeHtml(r.color)};">
        <div>
          <div class="role-name-row">
            <span class="role-name">${escapeHtml(r.name)}</span>
            <span class="badge badge-cat">${escapeHtml(r.badge)}</span>
          </div>
          <div class="role-drama">${escapeHtml(r.drama)} · ${escapeHtml(r.year)}</div>
          <p class="muted" style="margin:6px 0 0;">${escapeHtml(r.tagline)}</p>
        </div>
        <button class="heart-btn" data-role-heart="${escapeHtml(r.id)}">❤️ 心动值 ${r.hearts || 0}</button>
      </div>`
    )
    .join('');

  attach3DTilt('.tilt-3d');

  document.getElementById('lanterns-sky').innerHTML = (APP_STATE.lanterns || [])
    .map(
      (l) => `
      <div class="lantern-tile lantern-${escapeHtml(l.style || 'crimson')}">
        <p class="lantern-msg">🏮 “${escapeHtml(l.text)}”</p>
        <div class="lantern-foot">
          <span>—— ${escapeHtml(l.author)}</span>
          <span>${escapeHtml(l.createdAtBJT)}</span>
        </div>
      </div>`
    )
    .join('');
}

function renderAll() {
  renderPortals();
  renderDigest();
  renderCalendarAndDrama();
  renderCheckins();
  renderArchive();
  renderGarden();
  attach3DTilt('.tilt-3d');
}

function buildPlainTextDigest() {
  const digest = (APP_STATE.digests || []).find((d) => d.date === selectedDigestDate) || APP_STATE.digests[0];
  if (!digest) return '';
  const lines = [
    `【常华森每日公开动态日报 · ${digest.date}】`,
    `截至时间：${digest.cutoffTimeBJT}`,
    `覆盖范围：${digest.windowDescription}`,
    '',
    '✨ 重点新增与快截止提醒：',
    ...(digest.topSummary || []).map((s) => `- ${s}`),
    ...(digest.urgentDeadlines || []).map((s) => `- [截止提醒] ${s}`),
    '',
  ];
  const groups = ['本人及工作室更新', '剧综与幕后花絮', '采访/杂志/商务', '线下公开活动与直播', '粉丝原创与社交平台讨论'];
  for (const g of groups) {
    const items = (digest.items || []).filter((it) => it.category === g);
    if (!items.length) continue;
    lines.push(`▌${g}`);
    for (const it of items) {
      const delayStr = it.isDelayed ? ` [补收·原日期:${it.originalDate || it.actualDate}]` : '';
      lines.push(`• [${it.credibility}]${delayStr} ${it.title}`);
      lines.push(`  摘要：${it.summary}`);
      lines.push(`  发布：${it.publishTimeBJT} | 实际发生：${it.actualDate} | ${it.platform} ${it.account}`);
      if (it.clipHighlight) lines.push(`  看点/剪辑亮点：${it.clipHighlight}`);
      lines.push(`  原帖/来源：${it.url}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

// ==================== Event Bindings ====================
function bindEvents() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchToTab(btn.dataset.tab);
    });
  });

  window.addEventListener('resize', () => {
    const activeTab = document.querySelector('.nav-tab.active');
    if (activeTab) updateLiquidNav(activeTab, true);
  });

  document.addEventListener('click', (e) => {
    const jBtn = e.target.closest('.jelly-btn');
    if (jBtn) jellyBounce(jBtn, 0.85);
  });

  // Living background toggle
  document.getElementById('toggle-snow-btn').addEventListener('click', (e) => {
    livingBgEnabled = !livingBgEnabled;
    document.getElementById('living-bg-layer').classList.toggle('paused', !livingBgEnabled);
    setLivingPaused(!livingBgEnabled);
    e.currentTarget.textContent = livingBgEnabled ? '✨ 动态背景: 开' : '✨ 动态背景: 关';
  });

  // Theme Pack Popover & Color Popover
  const packPopover = document.getElementById('pack-popover');
  const themePopover = document.getElementById('theme-popover');

  document.getElementById('btn-pack-drawer').addEventListener('click', (e) => {
    e.stopPropagation();
    themePopover.classList.add('hidden');
    packPopover.classList.toggle('hidden');
    if (!packPopover.classList.contains('hidden')) animateSpatialFoldIn(packPopover);
  });
  document.getElementById('btn-close-pack-popover').addEventListener('click', () => packPopover.classList.add('hidden'));

  document.getElementById('btn-theme-drawer').addEventListener('click', (e) => {
    e.stopPropagation();
    packPopover.classList.add('hidden');
    themePopover.classList.toggle('hidden');
    if (!themePopover.classList.contains('hidden')) animateSpatialFoldIn(themePopover);
  });
  document.getElementById('btn-close-theme-popover').addEventListener('click', () => themePopover.classList.add('hidden'));

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.theme-picker-anchor')) {
      themePopover.classList.add('hidden');
      packPopover.classList.add('hidden');
    }
  });

  // Theme Pack selection (header popover or garden grid) with Radial Transition!
  document.addEventListener('click', (e) => {
    const packBtn = e.target.closest('[data-select-pack]');
    if (packBtn) {
      const id = packBtn.dataset.selectPack;
      const target = THEME_PACKS.find((p) => p.id === id);
      packPopover.classList.add('hidden');
      radialThemeTransition(e, () => applyThemePack(id, { switchColor: true }), target?.rippleColor);
      showToast(`已切换剧集主题包「${target?.name || id}」`);
      return;
    }

    const swatch = e.target.closest('.swatch-btn');
    if (swatch) {
      const id = swatch.dataset.themeId;
      jellyBounce(swatch, 0.9);
      const preset = THEME_PRESETS.find((t) => t.id === id);
      radialThemeTransition(e, () => applyTheme(id), preset?.dot ? `${preset.dot}66` : undefined);
      if (id === 'night') triggerMeteorEgg();
      else showToast(`已切换为「${preset?.name || id}」背景风格`);
    }
    const fontBtn = e.target.closest('[data-font-scale]');
    if (fontBtn) {
      jellyBounce(fontBtn, 0.8);
      applyFontScale(fontBtn.dataset.fontScale);
      showToast(`已切换字号为「${fontBtn.textContent}」`);
    }
  });

  // New Theme Pack Modal
  const openNewPackModal = () => {
    packPopover.classList.add('hidden');
    const m = document.getElementById('modal-new-pack');
    m.classList.remove('hidden');
    animateSpatialFoldIn(m.querySelector('.modal-box'));
  };
  document.getElementById('btn-open-new-pack')?.addEventListener('click', openNewPackModal);
  document.getElementById('btn-open-new-pack-from-header')?.addEventListener('click', openNewPackModal);

  document.getElementById('form-new-pack')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const res = await apiPost('/api/theme-packs', {
      name: fd.get('name'),
      dramaTitle: fd.get('dramaTitle'),
      roleName: fd.get('roleName'),
      siteTitle: fd.get('siteTitle'),
      defaultColorTheme: fd.get('defaultColorTheme'),
      ambientMotif: fd.get('ambientMotif'),
      heroHeadingPrefix: fd.get('heroHeadingPrefix'),
    });
    THEME_PACKS = res.themePacks;
    e.target.reset();
    document.getElementById('modal-new-pack').classList.add('hidden');
    radialThemeTransition(null, () => applyThemePack(res.pack.id, { switchColor: true }));
    showToast(`已创建并启用新剧主题包「${res.pack.name}」！`);
  });

  document.getElementById('custom-bg-picker').addEventListener('input', (e) => {
    applyTheme('custom', e.target.value);
  });

  document.getElementById('mascot-btn').addEventListener('click', (e) => {
    const quotes = activePack?.mascotQuotes?.length ? activePack.mascotQuotes : ['常来皆为森！'];
    mascotIdx = (mascotIdx + 1) % quotes.length;
    document.getElementById('mascot-bubble').textContent = quotes[mascotIdx];
    jellyBounce(e.currentTarget, 1.05);
  });

  document.getElementById('btn-live-refresh').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.innerHTML = '⏳ 正在实时同步全站...';
    islandNotify('正在联网巡检动态、日历与物料百宝箱…', 5000, '📡');
    try {
      const res = await apiPost('/api/refresh', { keywords: APP_STATE.watchlist?.keywords || [] });
      APP_STATE = res.state;
      selectedDigestDate = APP_STATE.digests[0]?.date;
      renderAll();
      const rect = btn.getBoundingClientRect();
      burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, { count: 20 });
      showToast(res.summary.message, 4200);
    } catch (err) {
      showToast(`刷新失败：${err.message}`);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<span class="btn-icon">⚡</span> 实时更新新闻';
    }
  });

  // Calendar day click jumps to that day's Digest!
  document.getElementById('calendar-grid').addEventListener('click', (e) => {
    const dayEl = e.target.closest('[data-jump-digest]');
    if (!dayEl) return;
    selectedDigestDate = dayEl.dataset.jumpDigest;
    renderDigest();
    switchToTab('digest');
    showToast(`已跳转到 ${selectedDigestDate} 历史快报`);
  });

  document.getElementById('digest-date-select').addEventListener('change', (e) => {
    selectedDigestDate = e.target.value;
    renderDigest();
    animateSpatialFoldIn(document.getElementById('digest-list'));
  });

  document.getElementById('digest-date-pills').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-date]');
    if (!btn) return;
    jellyBounce(btn, 0.9);
    selectedDigestDate = btn.dataset.pickDate;
    renderDigest();
    animateSpatialFoldIn(document.getElementById('digest-list'));
  });

  document.getElementById('btn-prev-day').addEventListener('click', () => {
    const digests = [...(APP_STATE.digests || [])].sort((a, b) => b.date.localeCompare(a.date));
    const idx = digests.findIndex((d) => d.date === selectedDigestDate);
    if (idx >= 0 && idx < digests.length - 1) {
      selectedDigestDate = digests[idx + 1].date;
      renderDigest();
      animateSpatialFoldIn(document.getElementById('digest-list'));
    }
  });

  document.getElementById('btn-next-day').addEventListener('click', () => {
    const digests = [...(APP_STATE.digests || [])].sort((a, b) => b.date.localeCompare(a.date));
    const idx = digests.findIndex((d) => d.date === selectedDigestDate);
    if (idx > 0) {
      selectedDigestDate = digests[idx - 1].date;
      renderDigest();
      animateSpatialFoldIn(document.getElementById('digest-list'));
    }
  });

  document.getElementById('category-filters').addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-pill');
    if (!btn) return;
    jellyBounce(btn, 0.8);
    document.querySelectorAll('#category-filters .filter-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedCategory = btn.dataset.cat;
    renderDigest();
  });

  document.getElementById('credibility-filter').addEventListener('change', (e) => {
    selectedCredibility = e.target.value;
    renderDigest();
  });

  document.getElementById('digest-search').addEventListener('input', (e) => {
    digestSearchText = e.target.value;
    renderDigest();
  });

  document.getElementById('btn-copy-digest').addEventListener('click', async (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const text = buildPlainTextDigest();
    await navigator.clipboard.writeText(text);
    burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, { count: 16 });
    showToast('已复制完整北京时间纯文本日报，可直接粘贴到追星群！');
  });

  document.getElementById('tab-digest').addEventListener('click', async (e) => {
    const expBtn = e.target.closest('[data-toggle-expand]');
    if (expBtn) {
      const box = expBtn.closest('.expandable-summary');
      if (box) {
        const expanded = box.dataset.expanded === '1';
        box.dataset.expanded = expanded ? '0' : '1';
        box.querySelector('.summary-short')?.classList.toggle('hidden', !expanded);
        box.querySelector('.summary-full')?.classList.toggle('hidden', expanded);
        expBtn.textContent = expanded ? '展开全文 ▾' : '收起 ▴';
      }
      return;
    }
    const btn = e.target.closest('[data-save-to-archive]');
    if (!btn) return;
    const digest = APP_STATE.digests.find((d) => d.date === selectedDigestDate) || APP_STATE.digests[0];
    const item = digest?.items.find((i) => i.id === btn.dataset.saveToArchive);
    if (!item) return;
    try {
      const rect = btn.getBoundingClientRect();
      burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, { count: 14 });
      const res = await apiPost('/api/archive/item', {
        type: item.category === '粉丝原创与社交平台讨论' ? '高燃二创' : '原声直拍',
        roleTag: item.tags?.includes('夏飞雪') ? '夏飞雪·新聊斋' : '常华森日常',
        title: item.title,
        platform: item.platform,
        account: item.account,
        date: item.actualDate,
        url: item.url,
        highlight: item.summary,
        clipTips: item.clipHighlight || '收藏自每日动态日报',
        tags: item.tags || ['日报收录'],
        credibility: item.credibility,
      });
      APP_STATE = res.state;
      renderArchive();
      showToast('已收入「物料归档百宝箱」！');
    } catch (err) {
      showToast(err.message);
    }
  });

  document.querySelectorAll('.cal-month-switch button').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.cal-month-switch button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      selectedCalMonth = btn.dataset.month;
      renderCalendarAndDrama();
    });
  });

  document.getElementById('drama-units-grid').addEventListener('click', async (e) => {
    const btn = e.target.closest('.ep-btn');
    if (!btn) return;
    jellyBounce(btn, 1.15);
    const rect = btn.getBoundingClientRect();
    burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, {
      colors: ['#2c5fb8', '#f5c96b', '#60a5fa'],
      count: 10,
      speed: 3.4,
    });
    const res = await apiPost('/api/drama/episode', { episode: Number(btn.dataset.ep) });
    APP_STATE.dramaTracker = res.dramaTracker;
    renderCalendarAndDrama();
  });

  document.getElementById('checkin-tasks-list').addEventListener('click', async (e) => {
    const box = e.target.closest('[data-toggle-task]');
    if (!box) return;
    jellyBounce(box, 0.7);
    const rect = box.getBoundingClientRect();
    burstParticles(rect.left + 16, rect.top + 16, { colors: ['#22c55e', '#f5c96b'], count: 10, speed: 3 });
    const res = await apiPost('/api/checkin/toggle', {
      action: 'toggleTask',
      taskId: box.dataset.toggleTask,
    });
    APP_STATE.checkins = res.checkins;
    renderCheckins();
  });

  document.getElementById('btn-stamp-seal').addEventListener('click', async (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, {
      colors: ['#d13d48', '#f5c96b', '#ff8aa8', '#ffffff'],
      count: 28,
      speed: 6,
    });
    const res = await apiPost('/api/checkin/toggle', { action: 'stampSeal' });
    APP_STATE.checkins = res.checkins;
    renderCheckins();
    showToast(`啪！已加盖今日“${activePack?.sealText || '飞雪印'}”朱砂印！`);
  });

  document.getElementById('btn-save-note').addEventListener('click', async () => {
    const note = document.getElementById('checkin-note-input').value;
    const res = await apiPost('/api/checkin/toggle', { action: 'saveNote', note });
    APP_STATE.checkins = res.checkins;
    showToast('今日追星小日记已保存！');
  });

  document.getElementById('copy-templates').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-copy-tpl]');
    if (!btn) return;
    const tpl = COPY_TEMPLATES[Number(btn.dataset.copyTpl)];
    await navigator.clipboard.writeText(tpl.text);
    const rect = btn.getBoundingClientRect();
    burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, { count: 14 });
    showToast(`已复制「${tpl.title}」，快去超话发帖吧！`);
  });

  document.getElementById('archive-type-filters').addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-pill');
    if (!btn) return;
    jellyBounce(btn, 0.8);
    document.querySelectorAll('#archive-type-filters .filter-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedArchiveType = btn.dataset.type;
    renderArchive();
  });

  document.getElementById('archive-search').addEventListener('input', (e) => {
    archiveSearchText = e.target.value;
    renderArchive();
  });

  document.getElementById('archive-grid').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-fav-id]');
    if (!btn) return;
    jellyBounce(btn, 1.1);
    const rect = btn.getBoundingClientRect();
    burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, {
      colors: ['#e0505b', '#ff8aa8', '#f5c96b'],
      count: 14,
      shape: 'petal',
    });
    const res = await apiPost('/api/archive/favorite', { id: btn.dataset.favId });
    APP_STATE.archive = res.archive;
    renderArchive();
  });

  document.getElementById('btn-draw-fortune').addEventListener('click', async (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, {
      colors: ['#f5c96b', '#d13d48', '#ffffff'],
      count: 24,
      shape: 'star',
    });
    const res = await apiPost('/api/fortune', { redraw: true });
    APP_STATE.fortune = res.fortune;
    renderGarden();
    animateSpatialFoldIn(document.getElementById('fortune-display'));
    showToast(`抽中【${res.fortune.current.level} · ${res.fortune.current.title}】！`);
  });

  document.getElementById('btn-deck-next').addEventListener('click', () => {
    cycleDeckNext(APP_STATE.roles || [], handleRoleHeart);
  });

  document.getElementById('btn-add-kw').addEventListener('click', async () => {
    const input = document.getElementById('watchlist-new-kw');
    const kw = input.value.trim();
    if (!kw) return;
    const next = [...new Set([...(APP_STATE.watchlist.keywords || []), kw])];
    const res = await apiPost('/api/watchlist', { keywords: next });
    APP_STATE.watchlist = res.watchlist;
    input.value = '';
    renderGarden();
    showToast(`已添加关注词「${kw}」，下次联网更新将自动检索！`);
  });

  document.getElementById('watchlist-tags').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-del-kw]');
    if (!btn) return;
    const next = (APP_STATE.watchlist.keywords || []).filter((k) => k !== btn.dataset.delKw);
    const res = await apiPost('/api/watchlist', { keywords: next });
    APP_STATE.watchlist = res.watchlist;
    renderGarden();
  });

  document.getElementById('btn-save-watchlist').addEventListener('click', async () => {
    const reminderNote = document.getElementById('watchlist-reminder').value;
    const res = await apiPost('/api/watchlist', {
      keywords: APP_STATE.watchlist.keywords,
      reminderNote,
    });
    APP_STATE.watchlist = res.watchlist;
    showToast('我的 DIY 关注配置已保存！');
  });

  document.getElementById('roles-grid').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-role-heart]');
    if (!btn) return;
    jellyBounce(btn, 1.15);
    const rect = btn.getBoundingClientRect();
    burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, {
      colors: ['#e0505b', '#ff8aa8', '#f5c96b'],
      count: 14,
      shape: 'petal',
    });
    trackRoleHeartEgg(btn.dataset.roleHeart);
    await handleRoleHeart(btn.dataset.roleHeart);
  });

  document.getElementById('lantern-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const author = document.getElementById('lantern-author').value.trim() || '一颗小花生';
    const text = document.getElementById('lantern-text').value.trim();
    const style = document.getElementById('lantern-style').value;
    if (!text) return;
    const res = await apiPost('/api/lanterns', { author, text, style });
    APP_STATE.lanterns = res.lanterns;
    document.getElementById('lantern-text').value = '';
    renderGarden();
    burstParticles(window.innerWidth / 2, window.innerHeight * 0.65, {
      colors: ['#f5c96b', '#d13d48', '#fde68a'],
      count: 26,
      upward: 4,
    });
    showToast('你的许愿灯已升空并保存在小筑里！');
  });

  document.getElementById('btn-open-add-digest').addEventListener('click', () => {
    const m = document.getElementById('modal-add-digest');
    m.classList.remove('hidden');
    animateSpatialFoldIn(m.querySelector('.modal-box'));
  });
  document.getElementById('btn-open-add-archive').addEventListener('click', () => {
    const m = document.getElementById('modal-add-archive');
    m.classList.remove('hidden');
    animateSpatialFoldIn(m.querySelector('.modal-box'));
  });
  document.querySelectorAll('[data-close]').forEach((el) => {
    el.addEventListener('click', () => {
      document.getElementById(el.dataset.close).classList.add('hidden');
    });
  });

  document.getElementById('form-add-digest').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
      digestDate: selectedDigestDate,
      title: fd.get('title'),
      category: fd.get('category'),
      credibility: fd.get('credibility'),
      platform: fd.get('platform'),
      account: fd.get('account'),
      publishTimeBJT: fd.get('publishTimeBJT') || getBeijingNow().full.slice(0, 16),
      actualDate: fd.get('actualDate') || getBeijingNow().date,
      url: fd.get('url'),
      summary: fd.get('summary'),
      isDelayed: fd.get('isDelayed') === 'on',
      originalDate: fd.get('actualDate') || getBeijingNow().date,
    };
    const res = await apiPost('/api/digests/item', payload);
    APP_STATE = res.state;
    e.target.reset();
    document.getElementById('modal-add-digest').classList.add('hidden');
    renderDigest();
    showToast('已手动收录到当前日报！');
  });

  document.getElementById('form-add-archive').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
      title: fd.get('title'),
      type: fd.get('type'),
      roleTag: fd.get('roleTag'),
      platform: fd.get('platform'),
      account: fd.get('account'),
      url: fd.get('url'),
      highlight: fd.get('highlight'),
      clipTips: fd.get('clipTips'),
      tags: fd.get('tags'),
    };
    const res = await apiPost('/api/archive/item', payload);
    APP_STATE = res.state;
    e.target.reset();
    document.getElementById('modal-add-archive').classList.add('hidden');
    renderArchive();
    showToast('新物料已归档到百宝箱！');
  });
}

// ==================== Bootstrap ====================
async function init() {
  renderThemeSwatches();
  const savedTheme = localStorage.getItem('fx_theme') || 'sky';
  const savedHex = localStorage.getItem('fx_custom_hex') || '#eef6ff';
  applyTheme(savedTheme, savedHex);
  applyFontScale(localStorage.getItem('fx_font_scale') || 1);

  initDynamicIsland({
    onQuickTheme: (themeId, ev) => {
      radialThemeTransition(ev, () => applyTheme(themeId));
    },
  });
  initEasterEggs();
  bindEvents();
  updateClockAndCountdowns();
  setInterval(updateClockAndCountdowns, 1000);

  const IS_PUBLIC_STATIC_HOST =
    location.protocol === 'https:' ||
    (!['localhost', '127.0.0.1'].includes(location.hostname));
  const CACHE_STATE_KEY = 'fx_swr_state_v2';
  const CACHE_PACKS_KEY = 'fx_swr_packs_v2';

  const applyLoadedData = (stateData, packsData, { isInitial = false } = {}) => {
    APP_STATE = stateData;
    THEME_PACKS = packsData;
    if (!selectedDigestDate || !APP_STATE.digests?.some((d) => d.date === selectedDigestDate)) {
      selectedDigestDate = APP_STATE.digests?.[0]?.date || getBeijingNow().date;
    }
    const savedPackId = localStorage.getItem('fx_pack_id') || THEME_PACKS[0]?.id;
    if (savedPackId) {
      applyThemePack(savedPackId, { switchColor: false, initial: isInitial });
    } else if (isInitial) {
      renderThemeStickers('liaozhai');
    }
    renderAll();
  };

  initLivingCanvas('liaozhai');

  // 1) 秒开策略（Stale-While-Revalidate）：先用本地快照 30ms 内瞬间出首屏，再后台拉最新云端数据无缝刷新！
  let renderedFromCache = false;
  if (IS_PUBLIC_STATIC_HOST) {
    IS_STATIC_MODE = true;
    try {
      const cachedState = JSON.parse(localStorage.getItem(CACHE_STATE_KEY) || 'null');
      const cachedPacks = JSON.parse(localStorage.getItem(CACHE_PACKS_KEY) || 'null');
      if (cachedState && Array.isArray(cachedPacks) && cachedPacks.length) {
        const customPacks = JSON.parse(localStorage.getItem(STATIC_PACKS_KEY) || '[]');
        applyLoadedData(
          hydrateClientDynamicState(mergeStaticOverlay(cachedState)),
          [...cachedPacks, ...customPacks],
          { isInitial: true }
        );
        renderedFromCache = true;
      }
    } catch {}
  }

  // 2) 直接并发拉取最新数据（公网不再白白请求必然 404 的 /api/bootstrap，立省一次网络往返！）
  if (!IS_PUBLIC_STATIC_HOST) {
    try {
      const res = await fetch('/api/bootstrap');
      if (!res.ok) throw new Error('fallback');
      const boot = await res.json();
      applyLoadedData(boot, boot.themePacks || [], { isInitial: !renderedFromCache });
    } catch {
      IS_STATIC_MODE = true;
    }
  }

  if (IS_STATIC_MODE) {
    const [stateRes, packsRes] = await Promise.all([
      fetch(`./state.json?t=${Date.now()}`, { cache: 'no-store' }),
      fetch(`./theme-packs.json?v=16`),
    ]);
    const [rawState, basePacks] = await Promise.all([stateRes.json(), packsRes.json()]);
    try {
      localStorage.setItem(CACHE_STATE_KEY, JSON.stringify(rawState));
      localStorage.setItem(CACHE_PACKS_KEY, JSON.stringify(basePacks));
    } catch {}
    const customPacks = JSON.parse(localStorage.getItem(STATIC_PACKS_KEY) || '[]');
    applyLoadedData(
      hydrateClientDynamicState(mergeStaticOverlay(rawState)),
      [...basePacks, ...customPacks],
      { isInitial: !renderedFromCache }
    );
  }

  preloadAllThemeAssets();

  const alignNav = () => {
    const activeTab = document.querySelector('.nav-tab.active');
    if (activeTab) updateLiquidNav(activeTab, true);
  };
  requestAnimationFrame(alignNav);
}

init().catch((err) => {
  console.error(err);
  showToast('初始化失败，请检查本地服务是否已启动');
});
