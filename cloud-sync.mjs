import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectExtraChannelItems } from './channels.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
// 自动兼容「GitHub 根目录扁平结构 (./state.json)」与「本地源码目录 (../data/state.json)」
const FLAT_STATE_PATH = path.join(__dirname, 'state.json');
const IS_FLAT_REPO = fs.existsSync(FLAT_STATE_PATH);
const STATE_PATH = IS_FLAT_REPO ? FLAT_STATE_PATH : path.join(ROOT, 'data', 'state.json');
const PUBLIC_STATE_PATH = IS_FLAT_REPO ? null : path.join(ROOT, 'public', 'data', 'state.json');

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

function isSummaryStubOrDuplicate(title = '', summary = '') {
  const sRaw = cleanText(summary);
  if (!sRaw || sRaw.length < 24) return true;
  if (/正文受站点防爬限制|点击「原帖 ↗」查看完整正文|点击「原帖 ↗」阅读完整正文|请点击原帖核对/.test(sRaw)) {
    return true;
  }
  const t = cleanText(title).replace(/[^\u4e00-\u9fa5a-z0-9]/gi, '').toLowerCase();
  const s = sRaw.replace(/[^\u4e00-\u9fa5a-z0-9]/gi, '').toLowerCase();
  if (s === t) return true;
  const prefix = t.slice(0, Math.min(18, t.length));
  if (prefix.length >= 8 && s.includes(prefix) && s.length - t.length < 24) return true;
  return false;
}

function unwrapRedirectUrl(rawUrl = '') {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes('bing.com') && u.searchParams.get('url')) {
      return u.searchParams.get('url');
    }
  } catch {}
  return rawUrl;
}

function extractArticleExcerptFromHtml(html = '', title = '') {
  if (!html || html.length < 200) return '';
  const candidates = [];

  const metaPatterns = [
    /<meta[^>]+(?:property|name)=["'](?:og:description|twitter:description|description)["'][^>]+content=["']([\s\S]*?)["'][^>]*>/gi,
    /<meta[^>]+content=["']([\s\S]*?)["'][^>]+(?:property|name)=["'](?:og:description|twitter:description|description)["'][^>]*>/gi,
  ];
  for (const re of metaPatterns) {
    let m;
    while ((m = re.exec(html)) !== null) {
      const txt = cleanText(m[1]);
      if (txt.length >= 26 && !isSummaryStubOrDuplicate(title, txt) && !/请开启JavaScript|浏览器不支持|登录|扫码/.test(txt)) {
        candidates.push(txt);
      }
    }
  }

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
      txt.length >= 26 &&
      /[\u4e00-\u9fa5]{10,}/.test(txt) &&
      !/版权所有|免责声明|责任编辑|扫一扫|下载客户端|点击查看|原文链接|京ICP备|粤ICP备|违法和不良信息|客户端专享/.test(txt) &&
      !isSummaryStubOrDuplicate(title, txt)
    ) {
      paras.push(txt);
      if (paras.join(' ').length >= 210) break;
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
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7',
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
  if (!targetUrl || /news\.google\.com\/rss\/articles\//i.test(targetUrl)) {
    return { excerpt: '', finalUrl: targetUrl };
  }
  try {
    const res = await fetchSafe(targetUrl, {}, 7000);
    if (!res.ok) return { excerpt: '', finalUrl: targetUrl };
    const ct = res.headers.get('content-type') || '';
    if (!/html|xml|text/i.test(ct)) return { excerpt: '', finalUrl: res.url || targetUrl };
    const buf = await res.arrayBuffer();
    let html = new TextDecoder('utf-8', { fatal: false }).decode(buf.slice(0, 240000));
    if (/charset=["']?gb(?:k|2312|18030)/i.test(html.slice(0, 2200))) {
      try {
        html = new TextDecoder('gb18030').decode(buf.slice(0, 240000));
      } catch {}
    }
    const excerpt = extractArticleExcerptFromHtml(html, title);
    return { excerpt, finalUrl: res.url || targetUrl };
  } catch {
    return { excerpt: '', finalUrl: targetUrl };
  }
}

// 1. 新浪新闻公开搜索接口（直接返回中文标题 + 真实正文 intro 摘要 + 原文直链！）
async function fetchSinaNews(q) {
  const url = `https://search.api.sina.com.cn/?c=news&q=${encodeURIComponent(q)}&page=1&size=12&sort=time`;
  const res = await fetchSafe(url, { Referer: 'https://search.sina.com.cn/' });
  if (!res.ok) throw new Error(`Sina HTTP ${res.status}`);
  const data = await res.json();
  const list = data?.result?.list || [];
  return list
    .filter((n) => n.title && n.url)
    .map((n) => ({
      title: cleanText(n.title),
      link: n.url,
      pubDate: n.datetime || (n.ctime ? new Date(Number(n.ctime) * 1000).toISOString() : new Date().toISOString()),
      source: cleanText(n.media || '新浪娱乐'),
      description: cleanText(n.intro || n.summary || ''),
      provider: '新浪新闻',
    }));
}

// 2. Bing News 中文 RSS（自带真实摘要 + 可解包直链）
async function fetchBingNews(q) {
  const res = await fetchSafe(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&mkt=zh-CN`);
  if (!res.ok) throw new Error(`Bing HTTP ${res.status}`);
  return parseRss(await res.text()).map((x) => ({
    ...x,
    link: unwrapRedirectUrl(x.link),
    provider: 'Bing News 中文',
  }));
}

// 3. 腾讯新闻公开搜索接口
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
  return out.slice(0, 10);
}

// 4. 百度资讯实时搜索（解析真实标题 + 中文摘要 + 原文直链）
/** 把百度资讯的「5天前 / 12月10日 / 2025年11月3日」等展示时间换算成绝对时间（拿不准就返回 null，宁缺毋滥） */
function parseBaiduDispTime(dispTime, nowMs = Date.now()) {
  const s = String(dispTime || '').trim();
  if (!s) return null;
  if (/^刚刚/.test(s)) return nowMs;
  let m = /^(\d+)\s*分钟前/.exec(s);
  if (m) return nowMs - Number(m[1]) * 60000;
  m = /^(\d+)\s*小时前/.exec(s);
  if (m) return nowMs - Number(m[1]) * 3600000;
  if (/^昨天/.test(s)) return nowMs - 24 * 3600000;
  if (/^前天/.test(s)) return nowMs - 48 * 3600000;
  m = /^(\d+)\s*天前/.exec(s);
  if (m) return nowMs - Number(m[1]) * 86400000;
  m = /^(\d{1,2})月(\d{1,2})日/.exec(s);
  if (m) {
    const year = Number(getBeijingTime(new Date(nowMs)).date.slice(0, 4));
    let ms = Date.parse(`${year}-${String(m[1]).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}T12:00:00+08:00`);
    if (Number.isNaN(ms)) return null;
    if (ms > nowMs + 86400000) ms -= 365 * 86400000; // 跨年处理
    return ms;
  }
  m = /^(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(s);
  if (m) {
    const ms = Date.parse(`${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}T12:00:00+08:00`);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

// 4. 百度资讯（结果块里的 s-data JSON 含 标题/链接/摘要/展示时间/来源，比 HTML 选择器稳）
async function fetchBaiduNews(q) {
  const url = `https://www.baidu.com/s?tn=news&rtt=4&bsst=1&cl=2&wd=${encodeURIComponent(q)}`;
  const res = await fetchSafe(url, { Referer: 'https://news.baidu.com/' });
  if (!res.ok) throw new Error(`Baidu HTTP ${res.status}`);
  const html = await res.text();
  const out = [];
  const seen = new Set();
  const nowMs = Date.now();
  const dataRe = /<!--s-data:([\s\S]*?)-->/g;
  let m;
  while ((m = dataRe.exec(html)) !== null && out.length < 10) {
    let d;
    try {
      d = JSON.parse(m[1]);
    } catch {
      continue;
    }
    if (!d || !d.title || !d.titleUrl || !/^https?:\/\//.test(d.titleUrl)) continue;
    if (seen.has(d.titleUrl)) continue;
    const title = cleanText(String(d.title).replace(/<\/?em[^>]*>/gi, ''));
    if (!title) continue;
    // 关键：百度结果必须带展示时间并换算成真实时间，否则旧闻会被当成新动态灌进来
    const pubMs = parseBaiduDispTime(d.dispTime, nowMs);
    if (!pubMs) continue;
    const ageHours = (nowMs - pubMs) / 3600000;
    if (ageHours > 96 || ageHours < -6) continue;
    seen.add(d.titleUrl);
    out.push({
      title,
      link: d.titleUrl,
      pubDate: new Date(pubMs).toISOString(),
      source: cleanText(d.sourceName || d.rtses || '百度资讯'),
      description: cleanText(String(d.summary || '').replace(/<\/?em[^>]*>/gi, '')),
      provider: '百度资讯',
    });
  }
  return out;
}

// 5. 搜狐新闻公开搜索接口（直接返回中文简介 + 搜狐直链）
async function fetchSohuNews(q) {
  const url = `https://search.sohu.com/search/meta?keyword=${encodeURIComponent(q)}&terminalType=pc&source=direct&queryType=edit&from=0&size=10&sortType=1`;
  const res = await fetchSafe(url, { Referer: 'https://search.sohu.com/' });
  if (!res.ok) throw new Error(`Sohu HTTP ${res.status}`);
  const data = await res.json();
  const list = data?.data?.news || [];
  return list
    .filter((n) => n.title && n.url)
    .map((n) => ({
      title: cleanText(n.title),
      link: n.url.startsWith('http') ? n.url : `https:${n.url}`,
      pubDate: n.postTime ? new Date(Number(n.postTime)).toISOString() : new Date().toISOString(),
      source: cleanText(n.authorName || '搜狐娱乐'),
      description: cleanText(n.brief || n.content || ''),
      provider: '搜狐新闻',
    }));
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

function isStalePollutionItem(it) {
  const txt = `${it.title || ''} ${it.summary || ''}`;
  // 清理 Run 3 误抓的 2023-2025 百度旧闻（当年无时间过滤导致被标成 2026-12-25）
  if (
    String(it.id || '').startsWith('cloud-17981763214') ||
    /直播讲高数|近期热播剧《一念关山》|想为苏昌河正|暗河传中的真实与矛盾|吃拉面被递名片|偶遇白鹿名场面|资源这么好,到底什么来头/.test(txt)
  ) {
    return true;
  }
  // 清理早期无正文 Google 加密占位条
  if (
    String(it.id || '').startsWith('cloud-') &&
    isSummaryStubOrDuplicate(it.title, it.summary) &&
    /news\.google\.com/i.test(it.url || '')
  ) {
    return true;
  }
  // 清理旧版未升级到 schemaVersion:2 的微博/B站/豆瓣条目，让新版带着完整长文与无重复标题重抓一次
  if (
    /^(wb|bili|douban)-/.test(String(it.id || '')) &&
    it.schemaVersion !== 2
  ) {
    return true;
  }
  return false;
}

function pruneOldStubItems(state) {
  for (const d of state.digests || []) {
    const seenBody = new Set();
    d.items = (d.items || []).filter((it) => {
      it.title = cleanText(it.title || '');
      it.summary = cleanText(it.summary || '');
      it.account = cleanText(it.account || '');
      if (isStalePollutionItem(it)) return false;
      const bKey = normTitle(it.summary || it.title);
      if (bKey && seenBody.has(bKey)) return false;
      if (bKey) seenBody.add(bKey);
      return true;
    });
  }
}

function fmtCount(n) {
  const num = Number(n) || 0;
  if (num >= 10000) return `${(num / 10000).toFixed(1)}万`;
  return String(num);
}

function trimSentence(str = '', maxLen = 78) {
  const s = cleanText(str);
  if (s.length <= maxLen) return s;
  const sub = s.slice(0, maxLen);
  const cut = Math.max(sub.lastIndexOf('。'), sub.lastIndexOf('！'), sub.lastIndexOf('？'), sub.lastIndexOf('，'));
  return cut >= maxLen * 0.55 ? sub.slice(0, cut + 1) : `${sub}…`;
}

function buildDynamicHeadlines(items = [], todayDate = '') {
  const topSummary = [];
  const urgent = [];
  const usedIds = new Set();

  // 1. 紧急直播提醒：优先抓「带具体几点官宣的直播」放进顶部胶囊，绝不把同一条塞三遍！
  const liveCandidates = items.filter(
    (it) =>
      /直播|养花局|陪看局|见面会/.test(`${it.title} ${it.summary}`) &&
      !/回看|全程回看|已结束/.test(`${it.title} ${it.summary}`) &&
      (it.actualDate === todayDate || /今日|今晚|明天直播/.test(`${it.title} ${it.summary}`))
  );
  const officialLive =
    liveCandidates.find((it) => /\d+\s*点|\d{1,2}:\d{2}|养花局/.test(`${it.title} ${it.summary}`)) ||
    liveCandidates[0];

  if (officialLive) {
    usedIds.add(officialLive.id);
    const timeHit = /(?:今日|今晚)?\s*\d{1,2}(?::\d{2}|点)/.exec(`${officialLive.title} ${officialLive.summary}`);
    const topicHit = /#([^#]{2,14})#/.exec(`${officialLive.title} ${officialLive.summary}`);
    const shortLivePill = topicHit && timeHit
      ? `🔴 ${timeHit[0].trim()} ${topicHit[1]}直播`
      : `🔴 直播提醒：${officialLive.account} 预告直播`;
    urgent.push(shortLivePill);
    topSummary.push(`🔴 直播看点（${officialLive.account}）：${trimSentence(officialLive.summary || officialLive.title, 76)}`);
  }

  // 2. 常华森本人最新原话（跳过已被直播卡用过的同一条，绝不重复！）
  const selfPosts = items.filter((it) => (it.isSelf || it.account === '@常华森') && !usedIds.has(it.id));
  const bestSelf = selfPosts.find((it) => (it.summary || '').length > 4) || selfPosts[0];
  if (bestSelf) {
    usedIds.add(bestSelf.id);
    topSummary.push(`🌟 常华森本人（${(bestSelf.publishTimeBJT || '').slice(5)}）：「${trimSentence(bestSelf.summary || bestSelf.title, 66)}」`);
  }

  // 3. 工作室最新完整物料（按完整句截取，不再出现半截词！）
  const studioPost = items.find(
    (it) => (it.account === '@常华森Waston工作室' || /^工作室/.test(it.title || '')) && !usedIds.has(it.id)
  );
  if (studioPost) {
    usedIds.add(studioPost.id);
    const mTag = studioPost.mediaLabel ? `（${studioPost.mediaLabel}）` : '';
    topSummary.push(`🎬 工作室更新${mTag}：${trimSentence(studioPost.summary || studioPost.title, 72)}`);
  }

  // 4. 最热讨论/出圈热梗或最高播B站切片（与上面完全不重复）
  const hotCommunity = items
    .filter(
      (it) =>
        !usedIds.has(it.id) &&
        !it.isOfficialAuthor &&
        it.account !== '@常华森' &&
        it.account !== '@常华森Waston工作室'
    )
    .sort((a, b) => {
      const sa = (a.metrics?.likes || 0) + (a.metrics?.play || 0) * 0.2 + (a.metrics?.replies || 0) * 20;
      const sb = (b.metrics?.likes || 0) + (b.metrics?.play || 0) * 0.2 + (b.metrics?.replies || 0) * 20;
      return sb - sa;
    })[0];
  if (hotCommunity) {
    usedIds.add(hotCommunity.id);
    const statTag = hotCommunity.metrics?.likes
      ? `${fmtCount(hotCommunity.metrics.likes)}赞`
      : hotCommunity.metrics?.play
      ? `${fmtCount(hotCommunity.metrics.play)}播放`
      : hotCommunity.metrics?.replies
      ? `${hotCommunity.metrics.replies}回复`
      : hotCommunity.platform;
    const textPreview = hotCommunity.title && !hotCommunity.hideRedundantTitle
      ? `${hotCommunity.title} · ${trimSentence(hotCommunity.summary || '', 54)}`
      : trimSentence(hotCommunity.summary || hotCommunity.title, 68);
    topSummary.push(`🔥 热门看点（${statTag}）：${textPreview}`);
  }

  urgent.push('📺 今晚 18:00《新聊斋》双更');
  urgent.push('⏰ 微博之夜今日票 23:59 清零');

  return {
    topSummary: topSummary.length ? topSummary : ['已同步最新公开动态，点击下方卡片查看完整内容。'],
    urgentDeadlines: urgent,
  };
}

async function main() {
  const state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf-8'));
  const now = getBeijingTime();
  const prevCutoffMs = state.meta?.lastCutoffMs || (now.ms - 24 * 3600 * 1000);
  const winStartBJT = getBeijingTime(new Date(Math.min(prevCutoffMs, now.ms - 24 * 3600 * 1000))).short;

  // 先清理旧版无正文的加密 Google 新闻占位条
  pruneOldStubItems(state);

  const extraKws = (state.watchlist?.keywords || []).slice(0, 2);
  const queries = [
    '常华森 新聊斋 夏飞雪',
    '常华森',
    '常华森 古乐风华录',
    ...extraKws.map((k) => `常华森 ${k}`),
  ];

  // 全面并发直链新闻源：新浪 + 搜狐 + Bing + 腾讯 + 百度（全都有真实中文正文摘要或直链网页！）
  const settled = await Promise.allSettled([
    ...queries.slice(0, 3).map((q) => fetchSinaNews(q)),
    ...queries.slice(0, 2).map((q) => fetchSohuNews(q)),
    ...queries.slice(0, 3).map((q) => fetchBingNews(q)),
    ...queries.slice(0, 2).map((q) => fetchQQNews(q)),
    ...queries.slice(0, 2).map((q) => fetchBaiduNews(q)),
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
    if (ageHours > 96 || ageHours < -6) continue;
    const isDelayed = ageHours > 26;

    const cleanTitle = cleanText(raw.title).replace(/\s*[-–—|_]\s*[^-–—|_]{2,22}$/, '').trim();
    let finalSummary = cleanText(raw.description);
    let finalUrl = raw.link;

    // 如果列表接口的摘要太短或重复标题，直接抓原网页 HTML 抽取真实正文 <p> 段落！
    if (isSummaryStubOrDuplicate(cleanTitle, finalSummary)) {
      const fetched = await fetchArticleSummary(raw.link, cleanTitle);
      if (fetched.excerpt) {
        finalSummary = fetched.excerpt;
        finalUrl = fetched.finalUrl || finalUrl;
      }
    }

    // 严守高质量：没有抓到真实中文正文的空壳链接不灌水入榜
    if (isSummaryStubOrDuplicate(cleanTitle, finalSummary)) continue;

    const item = {
      id: `cloud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: classify(cleanTitle, finalSummary, raw.source),
      credibility: credibility(cleanTitle, finalSummary, raw.source),
      title: cleanTitle,
      summary: finalSummary.slice(0, 185),
      platform: raw.platform || raw.provider || '公开媒体',
      account: cleanText(raw.source || raw.provider),
      publishTimeBJT: pubBJT.short,
      actualDate: pubBJT.date,
      isDelayed,
      originalDate: isDelayed ? pubBJT.date : '',
      url: finalUrl,
      sourceNote: '',
      mergedPlatforms: [],
      tags: extractTags(`${cleanTitle} ${finalSummary}`),
      clipHighlight: raw.provider?.includes('Bilibili') ? '可前往 B 站查看原片弹幕与高能节点' : '',
    };
    batchMap.set(key, item);
    existingKeys.add(key);
    if (finalUrl) existingKeys.add(finalUrl);
    const cleanKey = normTitle(cleanTitle);
    if (cleanKey) existingKeys.add(cleanKey);
    added.push(item);
    if (added.length >= 12) break;
  }

  // 扩展渠道：微博（本人/工作室时间线 + 关键词实时搜索）、豆瓣小组讨论、B站
  const extra = await collectExtraChannelItems({ state, nowMs: now.ms, existingKeys });
  if (extra.items.length > 0) added.push(...extra.items);
  const wbStat = !extra.stats.weibo
    ? '无'
    : extra.stats.weibo.ok
    ? `官博${extra.stats.weibo.officialAdded}+讨论${extra.stats.weibo.fanAdded} 条`
    : `失败(${extra.stats.weibo.error})`;
  const fmtChannelStat = (s, totalKey) =>
    !s ? '无' : s.ok ? `${s[totalKey]} 条` : `失败(${s.error})`;
  console.log(
    `[cloud-sync] 扩展渠道 | 微博 ${wbStat} | 豆瓣 ${fmtChannelStat(extra.stats.douban, 'added')} | B站 ${fmtChannelStat(extra.stats.bilibili, 'added')}`
  );

  let todayDigest = (state.digests || []).find((d) => d.date === now.date);
  if (!todayDigest) {
    todayDigest = {
      date: now.date,
      cutoffTimeBJT: `${now.short} (北京时间)`,
      windowDescription: `覆盖 ${winStartBJT} 至 ${now.short}`,
      hasReliableNewItems: added.length > 0,
      topSummary: added.length > 0
        ? [`本次新增 ${added.length} 条带完整正文的公开动态，已完成跨源去重。`, ...added.slice(0, 2).map((a) => `【${a.category}】${a.title}`)]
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

    // 如果当天已有真实的微博/豆瓣/B站一手抓取内容，自动移除早期泛泛而谈的手工占位汇总条
    const realLiveCount = todayDigest.items.filter((it) => /^(wb|bili|douban|cloud)-/.test(String(it.id || ''))).length;
    if (realLiveCount >= 4) {
      todayDigest.items = todayDigest.items.filter((it) => !/^d20261225-0[123]$/.test(String(it.id || '')));
    }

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

  // 每次巡检都基于真实最新内容动态刷新「今日重点」与「紧急提醒」，绝不保留公式化官话
  if (todayDigest && todayDigest.items.length > 0) {
    const { topSummary, urgentDeadlines } = buildDynamicHeadlines(todayDigest.items, now.date);
    todayDigest.topSummary = topSummary;
    todayDigest.urgentDeadlines = urgentDeadlines;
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
  if (PUBLIC_STATE_PATH) {
    // 本地模式同时同步给 public/data/state.json
    fs.mkdirSync(path.dirname(PUBLIC_STATE_PATH), { recursive: true });
    fs.writeFileSync(PUBLIC_STATE_PATH, JSON.stringify(state, null, 2), 'utf-8');
  }
  console.log(`[cloud-sync] 完成！新增 ${added.length} 条带真实正文动态，当前最新截止：${state.meta.lastCutoffBJT}`);
}

main().catch((err) => {
  console.error('[cloud-sync] 失败:', err);
  process.exit(1);
});
