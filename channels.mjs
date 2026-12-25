/**
 * 飞雪小筑 · 扩展信息渠道采集模块
 *
 * 2026-12 实测结论（本机 + 无登录匿名访问）：
 *
 * ✅ 已接入：
 *   1. 微博移动端公开接口 m.weibo.cn
 *      - 匿名访客 Cookie 流程：genvisitor2 → incarnate（无需登录，拿到 SUB/SUBP 即可读取公开接口）
 *      - 常华森本人时间线（uid 5656129896）
 *      - 常华森Waston工作室时间线（uid 7573776743，官方认证）
 *      - 关键词实时搜索（综合排序第一页）
 *   2. 豆瓣小组讨论搜索（按最新发布排序，含精准时间 / 小组名 / 回复数）
 *   3. B 站视频搜索（按发布时间排序）
 *
 * ❌ 暂时拿不到（均已实测被拦，保留「官方直达」入口即可，不硬凑）：
 *   - 小红书：搜索结果是前端签名接口（x-s / x-t）返回，未登录首屏 feeds 为空，旧接口已下线
 *   - 微信公众号：搜狗微信搜索（weixin.sogou.com）触发反爬，302 跳转 / 空响应
 *   - 抖音：页面为 JS 风控挑战，无匿名可用接口
 *   - 百度 / 360 / 神马 / 头条 / Google 网页版：验证码或 JS 渲染，拿不到结构化结果
 */

const UA_MOBILE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const UA_DESKTOP =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** 常华森本人 & 官方工作室微博 uid（2026-12 经 m.weibo.cn 用户资料接口核实） */
export const WEIBO_UIDS = {
  changhuasen: '5656129896',
  studio: '7573776743',
};
const OFFICIAL_WEIBO_UIDS = new Set([WEIBO_UIDS.changhuasen, WEIBO_UIDS.studio]);

const TAG_DICT = ['新聊斋', '夏飞雪', '星光大赏', '微博之夜', '范思哲', '古乐风华录', '千晓', '美人余', '从红月开始', '白月梵星', '一念关山', '风华合伙人'];

const BLOCKED_PRIVACY_WORDS = ['私生', '航班号', '酒店房号', '身份证', '私下行程', '跟机', '代拍私行程', '住址'];

function isPrivateInfo(text = '') {
  return BLOCKED_PRIVACY_WORDS.some((k) => text.includes(k));
}

// ---------------------------------------------------------------------------
// 通用工具：带超时的 fetch / HTML 实体解码 / 纯文本清洗 / 北京时间
// ---------------------------------------------------------------------------

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    return await fetch(url, {
      redirect: 'follow',
      ...options,
      signal: ac.signal,
      headers: {
        'Accept-Language': 'zh-CN,zh;q=0.9',
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

const NAMED_ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ldquo: '“', rdquo: '”',
  lsquo: '‘', rsquo: '’', mdash: '—', ndash: '–', hellip: '…', middot: '·', bull: '•',
  copy: '©', ensp: ' ', emsp: ' ', thinsp: ' ',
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
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 与 cloud-sync.mjs 的 normTitle 保持完全一致，确保跨脚本去重口径统一 */
function normKey(s = '') {
  return cleanText(s)
    .toLowerCase()
    .replace(/[-–—|｜_].*$/, '')
    .replace(/[^\u4e00-\u9fa5a-z0-9]/g, '')
    .slice(0, 26);
}

function getBjt(ms) {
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
  const [date, time] = fmt.format(new Date(ms)).split(' ');
  return { date, short: `${date} ${time.slice(0, 5)}` };
}

function extractTags(text = '') {
  const hit = TAG_DICT.filter((d) => text.includes(d));
  return hit.length ? hit : ['常华森'];
}

export function buildExistingKeysFromState(state) {
  const keys = new Set();
  for (const d of state?.digests || []) {
    for (const it of d.items || []) {
      const k = normKey(it.title || '');
      if (k) keys.add(k);
      if (it.url) keys.add(it.url);
      if (it.id) keys.add(String(it.id));
    }
  }
  return keys;
}

// ---------------------------------------------------------------------------
// 微博：匿名访客 Cookie + 移动端公开接口
// ---------------------------------------------------------------------------

function getSetCookieList(res) {
  if (typeof res.headers.getSetCookie === 'function') return res.headers.getSetCookie();
  const raw = res.headers.get('set-cookie');
  if (!raw) return [];
  // 兜底拆分（Expires 里的逗号后面跟的是 "01 Jan ..."，不会误拆）
  return raw.split(/,\s*(?=[A-Za-z0-9_-]+=)/);
}

function createCookieJar() {
  const jar = new Map();
  return {
    absorb(res) {
      for (const item of getSetCookieList(res)) {
        const first = String(item).split(';')[0];
        const eq = first.indexOf('=');
        if (eq > 0) jar.set(first.slice(0, eq).trim(), first.slice(eq + 1).trim());
      }
    },
    header() {
      return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    },
    has(name) {
      return jar.has(name);
    },
  };
}

/**
 * 生成微博匿名访客会话（m.weibo.cn 接口必需）
 * 流程：访问首页拿 WEIBOCN_FROM → POST genvisitor2 拿 tid → GET incarnate 换 SUB/SUBP Cookie
 */
async function createWeiboSession() {
  const jar = createCookieJar();
  const baseHeaders = { 'User-Agent': UA_MOBILE, 'Accept-Language': 'zh-CN,zh;q=0.9' };
  const visitorReferer =
    'https://visitor.passport.weibo.cn/visitor/visitor?entry=sinawap&a=enter&url=https%3A%2F%2Fm.weibo.cn%2F&domain=.weibo.cn';

  try {
    const home = await fetchWithTimeout('https://m.weibo.cn/', { headers: baseHeaders }, 8000);
    jar.absorb(home);
    await home.arrayBuffer().catch(() => {});

    const body = [
      'cb=visitor_gray_callback',
      'ver=20250916',
      `request_id=feixue${Math.random().toString(36).slice(2, 10)}`,
      'tid=',
      'from=weibo',
      'webdriver=false',
      `rid=${Date.now()}`,
      `return_url=${encodeURIComponent('https://m.weibo.cn/')}`,
    ].join('&');
    const gvRes = await fetchWithTimeout(
      'https://visitor.passport.weibo.cn/visitor/genvisitor2',
      {
        method: 'POST',
        headers: { ...baseHeaders, 'Content-Type': 'application/x-www-form-urlencoded', Referer: visitorReferer },
        body,
      },
      8000
    );
    jar.absorb(gvRes);
    const gvText = await gvRes.text();
    const tid = /"tid"\s*:\s*"([^"]+)"/.exec(gvText)?.[1];
    if (!tid) throw new Error('微博访客 tid 获取失败');

    const incRes = await fetchWithTimeout(
      `https://visitor.passport.weibo.cn/visitor/visitor?a=incarnate&t=${encodeURIComponent(tid)}&w=2&c=095&gc=&cb=cross_domain&from=weibo&_rand=${Math.random()}`,
      { headers: { ...baseHeaders, Referer: visitorReferer } },
      8000
    );
    jar.absorb(incRes);
    await incRes.arrayBuffer().catch(() => {});

    if (!jar.has('SUB')) throw new Error('微博访客 SUB Cookie 获取失败');
    return { jar, headers: baseHeaders };
  } catch (err) {
    throw new Error(`微博访客会话建立失败：${err?.message || err}`);
  }
}

async function weiboGetJson(session, url, timeoutMs = 8000) {
  const res = await fetchWithTimeout(
    url,
    {
      headers: {
        ...session.headers,
        Referer: 'https://m.weibo.cn/',
        'X-Requested-With': 'XMLHttpRequest',
        'MWeibo-Pwa': '1',
        Accept: 'application/json, text/plain, */*',
        Cookie: session.jar.header(),
      },
    },
    timeoutMs
  );
  if (!res.ok) throw new Error(`微博接口 HTTP ${res.status}`);
  const data = await res.json();
  if (data.ok !== 1) throw new Error(`微博接口返回 ok=${data.ok}`);
  return data;
}

function extractWeiboMblogs(data) {
  const out = [];
  const visit = (card) => {
    if (!card || typeof card !== 'object') return;
    if (card.mblog) out.push(card.mblog);
    if (Array.isArray(card.card_group)) card.card_group.forEach(visit);
  };
  for (const card of data?.data?.cards || []) visit(card);
  return out;
}

const MONTH_MAP = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };

/** 解析微博 created_at，如 "Thu Dec 24 22:31:21 +0800 2026" */
function parseWeiboTime(createdAt) {
  const s = String(createdAt || '').trim();
  const m = /^[A-Za-z]{3}\s+([A-Za-z]{3})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\s+([+-]\d{4})\s+(\d{4})$/.exec(s);
  if (m) {
    const tz = `${m[6].slice(0, 3)}:${m[6].slice(3)}`;
    const iso = `${m[7]}-${MONTH_MAP[m[1]] || '01'}-${String(m[2]).padStart(2, '0')}T${m[3]}:${m[4]}:${m[5]}${tz}`;
    const t = Date.parse(iso);
    return Number.isNaN(t) ? null : t;
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
}

async function fetchWeiboLongText(session, id) {
  try {
    const data = await weiboGetJson(session, `https://m.weibo.cn/statuses/extend?id=${id}`, 6500);
    const html = data?.data?.longTextContent || '';
    return html ? cleanText(html) : '';
  } catch {
    return '';
  }
}

async function enrichWeiboLongTexts(session, posts) {
  const targets = posts.filter((p) => p.isLongText || /全文\s*$/.test(p.text || '') || /\.\.\.\s*$/.test(p.text || ''));
  if (!targets.length) return;
  await Promise.allSettled(
    targets.slice(0, 12).map(async (p) => {
      const full = await fetchWeiboLongText(session, p.id);
      if (full && full.length > (p.text || '').length) {
        p.text = full;
        p.isLongText = false;
      }
    })
  );
}

function normalizeWeiboMblog(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.promotion?.adid || m.ad_state === 1) return null; // 广告博文直接跳过
  const user = m.user || {};
  const id = String(m.id || m.mid || '');
  const uid = String(user.id || '');
  if (!id || !uid) return null;

  const text = cleanText(m.text || '');
  const pageInfo = m.page_info || {};
  const pageType = `${pageInfo.type || ''} ${pageInfo.object_type || ''}`;
  const hasVideo = /video/i.test(pageType) || Boolean(pageInfo.media_info);
  const picList = Array.isArray(m.pics)
    ? m.pics.map((p) => p?.url || p?.large?.url || '').filter(Boolean).slice(0, 3)
    : [];
  const videoThumb = pageInfo?.page_pic?.url || '';
  if (!picList.length && videoThumb) picList.push(videoThumb);
  const picCount = (m.pics && m.pics.length) || (m.pic_ids && m.pic_ids.length) || 0;

  return {
    id,
    uid,
    bid: String(m.bid || ''),
    screenName: cleanText(user.screen_name || '微博用户'),
    verified: Boolean(user.verified),
    verifiedReason: cleanText(user.verified_reason || ''),
    createdAtMs: parseWeiboTime(m.created_at),
    text,
    isLongText: Boolean(m.isLongText),
    picCount,
    images: picList,
    hasVideo,
    reposts: Number(m.reposts_count) || 0,
    comments: Number(m.comments_count) || 0,
    likes: Number(m.attitudes_count) || 0,
    url: `https://m.weibo.cn/detail/${id}`,
  };
}

async function fetchWeiboSearch(session, keyword) {
  const containerid = `100103type=1&q=${keyword}`;
  const url = `https://m.weibo.cn/api/container/getIndex?containerid=${encodeURIComponent(containerid)}&page_type=searchall`;
  const data = await weiboGetJson(session, url);
  return extractWeiboMblogs(data).map(normalizeWeiboMblog).filter(Boolean);
}

async function fetchWeiboUserTimeline(session, uid) {
  const url = `https://m.weibo.cn/api/container/getIndex?type=uid&value=${uid}&containerid=107603${uid}`;
  const data = await weiboGetJson(session, url);
  return extractWeiboMblogs(data).map(normalizeWeiboMblog).filter(Boolean);
}

function weiboFanScore(p) {
  return (p.likes || 0) + (p.reposts || 0) * 3 + (p.comments || 0) * 2;
}

function isShareableFanPost(p) {
  const text = p.text || '';
  if (!text && p.picCount === 0 && !p.hasVideo) return false;
  if (/^(转发微博|转发|\/\/|Repost)/i.test(text)) return false;
  if (isPrivateInfo(`${text} ${p.screenName}`)) return false;
  if (p.verified && p.verifiedReason && /官方|工作室/.test(p.verifiedReason) && !OFFICIAL_WEIBO_UIDS.has(p.uid)) {
    // 其他带蓝V的账号（如合作演员、官微）也算可信公开发声，但至少要有点互动量
  }
  return weiboFanScore(p) >= 60;
}

function classifyWeiboPost(post) {
  if (OFFICIAL_WEIBO_UIDS.has(post.uid)) return '本人及工作室更新';
  const text = post.text || '';
  if (/直播|见面会|扫楼|盛典|红毯|晚会|星光大赏|微博之夜|跨年|线下|活动/.test(text)) return '线下公开活动与直播';
  if (/采访|专访|杂志|封面|大片|代言|范思哲|Versace|品牌|商务/.test(text)) return '采访/杂志/商务';
  if (/二创|混剪|安利|直拍|超话|豆瓣|热议|粉丝|花生|剪辑|打卡|投票|产粮|切片|饭拍/.test(text)) return '粉丝原创与社交平台讨论';
  return '剧综与幕后花絮';
}

function judgeWeiboCredibility(post) {
  if (OFFICIAL_WEIBO_UIDS.has(post.uid)) return '官宣';
  if (/网传|爆料|瓜主|传闻|疑|或将|据传/.test(post.text || '')) return '未证实说法';
  if (post.verified) return '媒体报道';
  return '粉丝记录';
}

function buildWeiboItem(post, { nowMs }) {
  const pub = getBjt(post.createdAtMs);
  const ageHours = (nowMs - post.createdAtMs) / 3600000;
  const isDelayed = ageHours > 26;
  const official = OFFICIAL_WEIBO_UIDS.has(post.uid);

  // 清洗微博附带的尾巴（“网页链接”、“xxx的微博视频”、“...全文”）但保留完整原话！
  const body = post.text
    .replace(/^常华森\s+/, '')
    .replace(/\s*网页链接\s*/g, ' ')
    .replace(/\s*[^\s]+的微博视频\s*/g, ' ')
    .replace(/\s*\.\.\.\s*全文\s*$/g, '')
    .replace(/\s*全文\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const mediaBits = [];
  if (post.hasVideo) mediaBits.push('视频');
  if (post.picCount > 0) mediaBits.push(`${post.picCount}图`);
  const mediaLabel = mediaBits.join(' · ');

  // 提取所有 #话题# 作为清晰小标签，正文保留完整原话，不再硬截 34 字拼重复标题！
  const topicMatches = [...body.matchAll(/#([^#]{2,24})#/g)].map((m) => m[1]);
  const primaryTopic = topicMatches[0] || '';
  const bodyWithoutLeadingTopics = body
    .replace(/^(?:[\p{Emoji_Presentation}\p{Extended_Pictographic}\s]*#[^#]{2,24}#\s*)+/u, '')
    .replace(/(?:\s*#[^#]{2,24}#)+$/g, '')
    .trim();

  const isShortQuote = Boolean(body && body.length <= 42 && !primaryTopic);
  // 标题仅用于简洁提纲（话题名或账号动作），绝不再把正文截半遍放进标题里造成重复！
  let title;
  let displayBody;
  if (primaryTopic && bodyWithoutLeadingTopics.length >= 8) {
    title = `#${primaryTopic}#`;
    displayBody = bodyWithoutLeadingTopics.slice(0, 600);
  } else if (body) {
    title = official
      ? post.uid === WEIBO_UIDS.studio
        ? '工作室最新动态'
        : '常华森本人发声'
      : `@${post.screenName} 分享`;
    displayBody = body.slice(0, 600);
  } else {
    title = official ? '官方发布新动态' : `@${post.screenName} 发布动态`;
    displayBody = mediaLabel ? `发布了 ${mediaLabel}` : '发布了一条新微博';
  }

  return {
    id: `wb-${post.id}`,
    schemaVersion: 2,
    category: classifyWeiboPost(post),
    credibility: judgeWeiboCredibility(post),
    isOfficialAuthor: official,
    isSelf: post.uid === WEIBO_UIDS.changhuasen,
    isShortQuote,
    hideRedundantTitle: !primaryTopic,
    title,
    summary: displayBody,
    platform: '微博',
    account: `@${post.screenName}`,
    publishTimeBJT: pub.short,
    actualDate: pub.date,
    isDelayed,
    originalDate: isDelayed ? pub.date : '',
    url: post.url,
    images: post.images || [],
    mediaLabel,
    metrics: {
      reposts: post.reposts || 0,
      comments: post.comments || 0,
      likes: post.likes || 0,
    },
    sourceNote: '',
    mergedPlatforms: [],
    tags: [...new Set([...topicMatches.slice(0, 2), ...extractTags(`${post.text} ${post.screenName}`)])].slice(0, 4),
    clipHighlight: '',
  };
}

/**
 * 采集微博渠道：本人时间线 + 工作室时间线 + 关键词搜索
 * @returns {{items: object[], stats: object}}
 */
export async function collectWeiboItems({
  nowMs = Date.now(),
  existingKeys,
  maxOfficial = 5,
  maxFanPosts = 5,
  windowHours = 72,
} = {}) {
  const keys = existingKeys || new Set();
  const session = await createWeiboSession();

  const jobs = [
    { kind: 'timeline', label: '常华森本人时间线', run: () => fetchWeiboUserTimeline(session, WEIBO_UIDS.changhuasen) },
    { kind: 'timeline', label: '工作室时间线', run: () => fetchWeiboUserTimeline(session, WEIBO_UIDS.studio) },
    { kind: 'search', label: '搜索:常华森', run: () => fetchWeiboSearch(session, '常华森') },
    { kind: 'search', label: '搜索:常华森 新聊斋', run: () => fetchWeiboSearch(session, '常华森 新聊斋') },
    { kind: 'search', label: '搜索:夏飞雪', run: () => fetchWeiboSearch(session, '夏飞雪') },
  ];
  const settled = await Promise.allSettled(jobs.map((j) => j.run()));

  const pool = new Map();
  let okJobs = 0;
  const failedJobs = [];
  settled.forEach((r, i) => {
    if (r.status !== 'fulfilled') {
      failedJobs.push(`${jobs[i].label}(${r.reason?.message || '失败'})`);
      return;
    }
    okJobs += 1;
    for (const p of r.value) {
      if (!p || !p.id) continue;
      const prev = pool.get(p.id);
      if (prev) prev.sources.add(jobs[i].kind);
      else pool.set(p.id, { ...p, sources: new Set([jobs[i].kind]) });
    }
  });
  if (!okJobs) throw new Error(`微博接口全部失败：${failedJobs.join('；')}`);

  const fresh = [...pool.values()].filter((p) => {
    if (!p.createdAtMs) return false;
    const age = (nowMs - p.createdAtMs) / 3600000;
    return age <= windowHours && age >= -6;
  });

  const officialPosts = fresh
    .filter((p) => OFFICIAL_WEIBO_UIDS.has(p.uid) && !isPrivateInfo(p.text || ''))
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, maxOfficial + 2);
  const fanPosts = fresh
    .filter((p) => !OFFICIAL_WEIBO_UIDS.has(p.uid) && isShareableFanPost(p))
    .sort((a, b) => weiboFanScore(b) - weiboFanScore(a))
    .slice(0, maxFanPosts + 3);

  // 对截断的长微博并发拉取 /statuses/extend 补全完整正文，绝不让人看一半云里雾里！
  await enrichWeiboLongTexts(session, [...officialPosts, ...fanPosts]);

  const items = [];
  const bodyKeys = new Set();
  const addPost = (post) => {
    const item = buildWeiboItem(post, { nowMs });
    const bKey = normKey(item.summary || item.title);
    if (keys.has(item.url) || keys.has(item.id) || (bKey && (keys.has(bKey) || bodyKeys.has(bKey)))) {
      return false;
    }
    if (bKey) {
      keys.add(bKey);
      bodyKeys.add(bKey);
    }
    keys.add(item.url);
    keys.add(item.id);
    items.push(item);
    return true;
  };

  let officialAdded = 0;
  for (const p of officialPosts) {
    if (officialAdded >= maxOfficial) break;
    if (addPost(p)) officialAdded += 1;
  }
  let fanAdded = 0;
  for (const p of fanPosts) {
    if (fanAdded >= maxFanPosts) break;
    if (addPost(p)) fanAdded += 1;
  }

  return {
    items,
    stats: {
      ok: true,
      fetched: pool.size,
      fresh: fresh.length,
      officialAdded,
      fanAdded,
      jobsOk: okJobs,
      jobsFailed: failedJobs,
    },
  };
}

// ---------------------------------------------------------------------------
// 豆瓣小组讨论搜索（按最新发布排序）
// ---------------------------------------------------------------------------

function parseDoubanSearchHtml(html) {
  const rows = [];
  const blocks = String(html).split(/<tr\s+class="pl">/i).slice(1);
  for (const block of blocks) {
    const linkMatch = /<td class="td-subject">\s*<a[^>]*href="([^"]+)"[^>]*title="([^"]*)"/i.exec(block);
    if (!linkMatch) continue;
    const href = decodeEntities(linkMatch[1]);
    const idMatch = /\/group\/topic\/(\d+)/.exec(href);
    if (!idMatch) continue;

    const timeMatch = /<td class="td-time"[^>]*title="([^"]+)"/i.exec(block);
    const replyMatch = /<td class="td-reply"[^>]*>[\s\S]*?(\d+)\s*回复/i.exec(block);
    const groupMatch = /<a[^>]*href="https?:\/\/www\.douban\.com\/group\/\d+\/?"[^>]*>([\s\S]*?)<\/a>/i.exec(block);

    const timeStr = timeMatch ? timeMatch[1].trim() : '';
    const timeMs = timeStr ? Date.parse(`${timeStr.replace(' ', 'T')}+08:00`) : NaN;

    rows.push({
      topicId: idMatch[1],
      title: cleanText(linkMatch[2]),
      timeStr,
      timeMs: Number.isNaN(timeMs) ? null : timeMs,
      replies: replyMatch ? Number(replyMatch[1]) : 0,
      groupName: groupMatch ? cleanText(groupMatch[1]) : '豆瓣小组',
    });
  }
  return rows;
}

export async function fetchDoubanGroupSearch(keyword = '常华森') {
  const url = `https://www.douban.com/group/search?cat=1013&q=${encodeURIComponent(keyword)}&sort=time`;
  const res = await fetchWithTimeout(
    url,
    { headers: { 'User-Agent': UA_DESKTOP, Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' } },
    9000
  );
  if (!res.ok) throw new Error(`豆瓣 HTTP ${res.status}`);
  const html = await res.text();
  return parseDoubanSearchHtml(html);
}

/**
 * 采集豆瓣小组讨论（按最新发布排序）
 * @returns {{items: object[], stats: object}}
 */
export async function collectDoubanItems({
  nowMs = Date.now(),
  existingKeys,
  limit = 4,
  windowHours = 48,
  keyword = '常华森',
} = {}) {
  const keys = existingKeys || new Set();
  const rows = await fetchDoubanGroupSearch(keyword);
  const picked = [];

  for (const r of rows) {
    if (!r.title || !r.topicId || !r.timeMs) continue;
    const ageH = (nowMs - r.timeMs) / 3600000;
    if (ageH > windowHours || ageH < -6) continue;
    if (!/常华森|夏飞雪|新聊斋|千晓|李同光|重昭|陌离/.test(r.title)) continue;
    if (r.replies < 2) continue;
    if (isPrivateInfo(r.title)) continue;

    const url = `https://www.douban.com/group/topic/${r.topicId}/`;
    const key = normKey(r.title);
    if (!key || keys.has(key) || keys.has(url)) continue;

    const pub = getBjt(r.timeMs);
    const isDelayed = ageH > 26;
    const item = {
      id: `douban-${r.topicId}`,
      schemaVersion: 2,
      category: '粉丝原创与社交平台讨论',
      credibility: '粉丝记录',
      title: r.title,
      summary: '',
      platform: '豆瓣',
      account: r.groupName,
      publishTimeBJT: pub.short,
      actualDate: pub.date,
      isDelayed,
      originalDate: isDelayed ? pub.date : '',
      url,
      metrics: { replies: r.replies },
      sourceNote: '',
      mergedPlatforms: [],
      tags: extractTags(r.title),
      clipHighlight: '',
    };
    picked.push(item);
    keys.add(key);
    keys.add(url);
    if (picked.length >= limit) break;
  }

  return { items: picked, stats: { ok: true, scanned: rows.length, added: picked.length } };
}

// ---------------------------------------------------------------------------
// B 站视频搜索（按发布时间）—— 直接产出成品条目
// 不走「抓原网页正文」那一套：B 站视频页抓回来的是导航栏/推荐位垃圾，摘要会变味
// ---------------------------------------------------------------------------

export async function collectBilibiliItems({
  nowMs = Date.now(),
  existingKeys,
  keyword = '常华森 夏飞雪',
  maxItems = 4,
  windowHours = 72,
} = {}) {
  const keys = existingKeys || new Set();
  const url = `https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${encodeURIComponent(keyword)}&order=pubdate&page=1`;
  const headers = { 'User-Agent': UA_DESKTOP, Referer: 'https://search.bilibili.com/' };
  let res = await fetchWithTimeout(url, { headers }, 8000);
  if (res.status === 412) {
    // 412 = B 站风控。去指纹接口领一个 buvid Cookie 再试一次，通常就能过
    try {
      const spiRes = await fetchWithTimeout('https://api.bilibili.com/x/frontend/finger/spi', { headers: { 'User-Agent': UA_DESKTOP } }, 6000);
      const spi = await spiRes.json();
      if (spi?.code === 0 && spi.data?.b_3) {
        res = await fetchWithTimeout(
          url,
          { headers: { ...headers, Cookie: `buvid3=${spi.data.b_3}; buvid4=${spi.data.b_4 || ''}` } },
          8000
        );
      }
    } catch {}
  }
  if (!res.ok) throw new Error(`Bilibili HTTP ${res.status}`);
  const data = await res.json();
  if (data.code !== 0 || !data.data?.result) throw new Error(`Bilibili code ${data.code}`);

  const items = [];
  let scanned = 0;
  for (const v of data.data.result) {
    scanned += 1;
    const pubMs = v.pubdate ? Number(v.pubdate) * 1000 : NaN;
    if (!Number.isFinite(pubMs)) continue;
    const ageH = (nowMs - pubMs) / 3600000;
    if (ageH > windowHours || ageH < -6) continue;

    const title = cleanText(v.title || '');
    if (!title) continue;
    const descText = cleanText(v.description || '');
    const tagText = cleanText(v.tag || '');
    const full = `${title} ${descText} ${tagText}`;
    if (!/常华森|夏飞雪|新聊斋/.test(full)) continue;
    if (isPrivateInfo(full)) continue;

    const videoUrl = `https://www.bilibili.com/video/${v.bvid}`;
    const key = normKey(title);
    if (!key || keys.has(key) || keys.has(videoUrl)) continue;

    const pub = getBjt(pubMs);
    const isDelayed = ageH > 26;
    const author = cleanText(v.author || 'UP主');
    const descUseful = descText.length >= 6 && !/^[-—\s]+$/.test(descText) && !descText.includes(title.slice(0, 10));
    const summary = descUseful ? descText.slice(0, 240) : '';
    const coverPic = v.pic ? (String(v.pic).startsWith('//') ? `https:${v.pic}` : String(v.pic)) : '';
    const isFanEdit = /二创|混剪|安利|直拍|剪辑|切片|饭拍|产出|卡点|个人向/.test(full);

    items.push({
      id: `bili-${v.bvid}`,
      schemaVersion: 2,
      category: isFanEdit ? '粉丝原创与社交平台讨论' : '剧综与幕后花絮',
      credibility: '粉丝记录',
      title,
      summary,
      platform: 'B站',
      account: `UP主 ${author}`,
      publishTimeBJT: pub.short,
      actualDate: pub.date,
      isDelayed,
      originalDate: isDelayed ? pub.date : '',
      url: videoUrl,
      images: coverPic ? [coverPic] : [],
      mediaLabel: v.duration ? `时长 ${v.duration}` : '视频',
      metrics: {
        play: Number(v.play) || 0,
        danmaku: Number(v.video_review) || 0,
        favorites: Number(v.favorites) || 0,
      },
      sourceNote: '',
      mergedPlatforms: [],
      tags: [...new Set([...extractTags(full), 'B站'])].slice(0, 4),
      clipHighlight: '',
    });
    keys.add(key);
    keys.add(videoUrl);
    if (items.length >= maxItems) break;
  }
  return { items, stats: { ok: true, scanned, added: items.length } };
}

// ---------------------------------------------------------------------------
// 总入口：一次性采集所有扩展渠道（微博 + 豆瓣 + B站），任何一路失败都不影响其它渠道
// ---------------------------------------------------------------------------

export async function collectExtraChannelItems({
  state,
  nowMs = Date.now(),
  existingKeys,
  options = {},
} = {}) {
  const keys = existingKeys || buildExistingKeysFromState(state);
  const items = [];
  const stats = {};

  try {
    const weibo = await collectWeiboItems({ nowMs, existingKeys: keys, ...(options.weibo || {}) });
    items.push(...weibo.items);
    stats.weibo = weibo.stats;
  } catch (err) {
    stats.weibo = { ok: false, error: err?.message || String(err) };
  }

  try {
    const douban = await collectDoubanItems({ nowMs, existingKeys: keys, ...(options.douban || {}) });
    items.push(...douban.items);
    stats.douban = douban.stats;
  } catch (err) {
    stats.douban = { ok: false, error: err?.message || String(err) };
  }

  try {
    const bilibili = await collectBilibiliItems({ nowMs, existingKeys: keys, ...(options.bilibili || {}) });
    items.push(...bilibili.items);
    stats.bilibili = bilibili.stats;
  } catch (err) {
    stats.bilibili = { ok: false, error: err?.message || String(err) };
  }

  return { items, stats };
}
