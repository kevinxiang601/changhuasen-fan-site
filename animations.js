// 飞雪小筑 · 高级动效与 12 枚体验式隐藏彩蛋引擎
// 包含：液态融合、粒子消散、丝滑动态岛变形、空间折叠、流光边框、弹性果冻、层叠卡片、快速径向主题切换 + 12 个沉浸式体验彩蛋

const EGG_META = {
  sword:     { id: 'sword',     name: '剑鸣寒雪', clue: '反复轻触执剑之人' },
  birthday:  { id: 'birthday',  name: '秋日之期', clue: '默念那串九月数字' },
  fox:       { id: 'fox',       name: '屋檐灵狐', clue: '轻叩匾额两声' },
  ticket:    { id: 'ticket',    name: '锦囊秘印', clue: '页尾深处藏红印' },
  talisman:  { id: 'talisman',  name: '敕令护体', clue: '三问此刻光阴' },
  stardust:  { id: 'stardust',  name: '踏雪留痕', clue: '空白处轻点三下' },
  lanterns:  { id: 'lanterns',  name: '灯火长明', clue: '静静凝望小夏片刻' },
  heartbeat: { id: 'heartbeat', name: '一念心动', clue: '对同一角色偏爱三次' },
  deckspin:  { id: 'deckspin',  name: '画卷连翻', clue: '连翻三张层叠画卷' },
  search森:  { id: 'search森',  name: '墨海寻森', clue: '搜寻那个熟悉名字' },
  meteor:    { id: 'meteor',    name: '夜巡星坠', clue: '步入暗夜星光之中' },
  cranes:    { id: 'cranes',    name: '纸鹤传书', clue: '寻至页底轻触落款' },
};
const TOTAL_EGGS = Object.keys(EGG_META).length;

// 重置彩蛋进度（清除旧版记录，从 0/12 全新开始探索）
const EGG_STORAGE_KEY = 'fx_eggs_v3';
try {
  localStorage.removeItem('fx_eggs_v1');
  localStorage.removeItem('fx_eggs_v2');
} catch {}
let unlockedEggs = new Set(JSON.parse(localStorage.getItem(EGG_STORAGE_KEY) || '[]'));

// ==================== 1. 弹性果冻 (Elastic Jelly Physics) ====================
export function jellyBounce(el, intensity = 1) {
  if (!el) return;
  if (window.gsap) {
    window.gsap.killTweensOf(el, 'scaleX,scaleY');
    window.gsap.fromTo(
      el,
      { scaleX: 1 + 0.13 * intensity, scaleY: 1 - 0.12 * intensity },
      { scaleX: 1, scaleY: 1, duration: 0.56, ease: 'elastic.out(1.12, 0.38)', overwrite: 'auto' }
    );
  } else {
    el.animate(
      [
        { transform: `scale(${1 + 0.12 * intensity}, ${1 - 0.11 * intensity})` },
        { transform: `scale(${1 - 0.05 * intensity}, ${1 + 0.06 * intensity})` },
        { transform: 'scale(1, 1)' },
      ],
      { duration: 450, easing: 'cubic-bezier(0.22, 1.4, 0.36, 1)' }
    );
  }
}

// ==================== 2. 粒子消散引擎 (Canvas Particle Dispersion) ====================
let canvas, ctx, particles = [], rafId = null;

function ensureCanvas() {
  if (canvas) return;
  canvas = document.getElementById('fx-canvas');
  if (!canvas) return;
  ctx = canvas.getContext('2d');
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);
}

function startLoop() {
  if (rafId) return;
  const tick = () => {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.life -= p.decay;
      p.rot += p.vrot;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'star') {
        drawFourPointStar(ctx, p.size);
      } else if (p.shape === 'heart') {
        drawHeart(ctx, p.size * 1.15);
      } else if (p.shape === 'petal') {
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    if (particles.length > 0) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = null;
    }
  };
  rafId = requestAnimationFrame(tick);
}

function drawFourPointStar(c, r) {
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.34;
    const angle = (i * Math.PI) / 4;
    const x = Math.cos(angle) * rad;
    const y = Math.sin(angle) * rad;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();
  c.fill();
}

function drawHeart(c, s) {
  c.beginPath();
  c.moveTo(0, s * 0.35);
  c.bezierCurveTo(-s, -s * 0.45, -s * 0.5, -s * 1.1, 0, -s * 0.35);
  c.bezierCurveTo(s * 0.5, -s * 1.1, s, -s * 0.45, 0, s * 0.35);
  c.closePath();
  c.fill();
}

export function burstParticles(x, y, options = {}) {
  ensureCanvas();
  if (!ctx) return;
  const count = options.count || 20;
  const colors = options.colors || ['#f5c96b', '#e0505b', '#5c8df0', '#ffffff', '#ffd4e5'];
  const speed = options.speed || 5.0;
  const shape = options.shape || 'mixed';
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
    const v = speed * (0.45 + Math.random() * 0.9);
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v - (options.upward || 1.1),
      drag: 0.94,
      gravity: options.gravity ?? 0.14,
      size: 2.5 + Math.random() * 4.2,
      color: colors[i % colors.length],
      life: 1,
      decay: 0.018 + Math.random() * 0.015,
      rot: Math.random() * Math.PI,
      vrot: (Math.random() - 0.5) * 0.18,
      shape: shape === 'mixed' ? (i % 3 === 0 ? 'star' : i % 3 === 1 ? 'petal' : 'dot') : shape,
    });
  }
  startLoop();
}

export function disperseFromElement(el, colors) {
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const cols = colors || ['#f5c96b', '#6393f2', '#e0505b', '#ffffff'];
  ensureCanvas();
  if (!ctx) return;
  for (let i = 0; i < 34; i++) {
    particles.push({
      x: rect.left + Math.random() * rect.width,
      y: rect.top + Math.random() * rect.height,
      vx: (Math.random() - 0.5) * 4.5,
      vy: -1.5 - Math.random() * 3.8,
      drag: 0.96,
      gravity: 0.04,
      size: 2.5 + Math.random() * 4.5,
      color: cols[i % cols.length],
      life: 1,
      decay: 0.014 + Math.random() * 0.014,
      rot: Math.random() * Math.PI,
      vrot: (Math.random() - 0.5) * 0.15,
      shape: i % 2 === 0 ? 'star' : 'dot',
    });
  }
  startLoop();
}

export function starRainCelebration(shape = 'mixed') {
  ensureCanvas();
  if (!ctx) return;
  const colors = shape === 'heart'
    ? ['#e0505b', '#ff6b8b', '#fda4af', '#f5c96b']
    : ['#f5c96b', '#ff8aa8', '#60a5fa', '#a7f3d0', '#fef08a'];
  for (let wave = 0; wave < 4; wave++) {
    setTimeout(() => {
      for (let i = 0; i < 24; i++) {
        particles.push({
          x: Math.random() * window.innerWidth,
          y: -10 - Math.random() * 60,
          vx: (Math.random() - 0.5) * 2.6,
          vy: 2.4 + Math.random() * 3.2,
          drag: 0.99,
          gravity: 0.05,
          size: 3.8 + Math.random() * 4.8,
          color: colors[i % colors.length],
          life: 1.2,
          decay: 0.008 + Math.random() * 0.007,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 0.14,
          shape: shape === 'mixed' ? (i % 2 === 0 ? 'star' : 'petal') : shape,
        });
      }
      startLoop();
    }, wave * 180);
  }
}

// ==================== 3. 液态融合导航胶囊 ====================
export function updateLiquidNav(activeBtn, immediate = false) {
  const nav = document.querySelector('.main-nav');
  const lead = document.getElementById('liquid-blob-lead');
  const trail = document.getElementById('liquid-blob-trail');
  if (!nav || !lead || !trail || !activeBtn) return;

  const navRect = nav.getBoundingClientRect();
  const btnRect = activeBtn.getBoundingClientRect();
  const left = btnRect.left - navRect.left + nav.scrollLeft;
  const top = btnRect.top - navRect.top;
  const width = btnRect.width;
  const height = btnRect.height;

  if (immediate || !window.gsap) {
    if (window.gsap) {
      window.gsap.set([lead, trail], { x: left, y: top, width, height, scaleY: 1 });
    } else {
      lead.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      lead.style.width = `${width}px`;
      lead.style.height = `${height}px`;
      trail.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      trail.style.width = `${width}px`;
      trail.style.height = `${height}px`;
    }
    return;
  }

  window.gsap.killTweensOf([lead, trail]);
  window.gsap.to(lead, { x: left, y: top, width, height, duration: 0.28, ease: 'power3.out', overwrite: 'auto' });
  window.gsap.fromTo(lead, { scaleY: 0.9 }, { scaleY: 1, duration: 0.32, ease: 'elastic.out(1, 0.55)' });
  window.gsap.to(trail, { x: left, y: top, width, height, duration: 0.36, ease: 'power2.out', overwrite: 'auto' });
}

// ==================== 4. 空间折叠切换 ====================
export function animateSpatialFoldIn(panelEl) {
  if (!panelEl) return;
  if (window.gsap) {
    window.gsap.killTweensOf(panelEl);
    window.gsap.fromTo(
      panelEl,
      { opacity: 0, rotateX: -7, y: 12, scale: 0.99, transformOrigin: '50% 0%' },
      { opacity: 1, rotateX: 0, y: 0, scale: 1, duration: 0.28, ease: 'power3.out', clearProps: 'transform,opacity' }
    );
  }
}

export function attach3DTilt(selector) {
  document.querySelectorAll(selector).forEach((el) => {
    if (el.dataset.tiltBound) return;
    el.dataset.tiltBound = '1';
    el.addEventListener('mousemove', (e) => {
      const rect = el.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      el.style.transform = `perspective(900px) rotateX(${(-py * 10).toFixed(2)}deg) rotateY(${(px * 11).toFixed(2)}deg) translateY(-3px)`;
    });
    el.addEventListener('mouseleave', () => {
      el.style.transform = '';
    });
  });
}

// ==================== 5. 60fps 零卡顿径向流光切换 (GPU Compositor Only!) ====================
let switchPauseTimer = null;
let rippleAnim = null;

export function radialThemeTransition(clickEvent, applyFn, rippleColor = 'rgba(96, 165, 250, 0.24)') {
  const x = clickEvent?.clientX ?? window.innerWidth * 0.65;
  const y = clickEvent?.clientY ?? 68;
  const maxR = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  // 短暂冻结连续旋转流光边框与高开销模糊，把全部 GPU 算力让给 60fps 切肤过渡
  document.documentElement.classList.add('is-theme-switching');
  clearTimeout(switchPauseTimer);
  switchPauseTimer = setTimeout(() => {
    document.documentElement.classList.remove('is-theme-switching');
  }, 360);

  // 启动纯 GPU transform+opacity 径向柔光涟漪（不截屏、不阻塞主线程、连点零延迟！）
  const wave = document.getElementById('theme-ripple-wave');
  if (wave) {
    if (rippleAnim) {
      try { rippleAnim.cancel(); } catch {}
    }
    const size = Math.ceil(maxR * 2.15);
    wave.style.width = `${size}px`;
    wave.style.height = `${size}px`;
    wave.style.left = `${x}px`;
    wave.style.top = `${y}px`;
    wave.style.background = `radial-gradient(circle, ${rippleColor} 0%, rgba(255,255,255,0.22) 48%, transparent 74%)`;
    rippleAnim = wave.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.02)', opacity: 0.92 },
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 0 },
      ],
      { duration: 480, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' }
    );
  }

  // 下一帧立即应用新主题，配合 CSS 变量平滑过渡，丝滑度拉满！
  requestAnimationFrame(() => {
    applyFn();
  });
}

// ==================== 5B. 四大剧集专属动态背景画布引擎 (60fps Canvas Physics) ====================
let livingCanvas = null;
let livingCtx = null;
let livingMotif = 'liaozhai';
let livingParticles = [];
let livingShootingStars = [];
let livingRaf = null;
let livingPaused = false;
let livingW = 0;
let livingH = 0;
let livingLastTs = 0;
let livingStarCooldown = 2600;

function spawnLivingParticle(motif, randomY = false) {
  const w = livingW || window.innerWidth;
  const h = livingH || window.innerHeight;
  if (motif === 'liaozhai') {
    const isFirefly = Math.random() < 0.28;
    return {
      motif,
      kind: isFirefly ? 'firefly' : 'snow',
      x: Math.random() * w,
      y: randomY ? Math.random() * h : isFirefly ? h + 20 : -20,
      vx: (Math.random() - 0.5) * (isFirefly ? 0.45 : 0.65),
      vy: isFirefly ? -(0.35 + Math.random() * 0.5) : 0.55 + Math.random() * 0.85,
      size: isFirefly ? 3.5 + Math.random() * 4 : 5 + Math.random() * 6.5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.022,
      phase: Math.random() * Math.PI * 2,
      alpha: 0,
      maxAlpha: isFirefly ? 0.62 : 0.48,
      color: isFirefly ? (Math.random() < 0.6 ? '#f59e0b' : '#ef4444') : (Math.random() < 0.5 ? '#7cb4fc' : '#ffffff'),
      fadingOut: false,
    };
  }
  if (motif === 'maple') {
    const isEmber = Math.random() < 0.3;
    const leafColors = ['#d9383a', '#e85d3c', '#f28243', '#c82834'];
    return {
      motif,
      kind: isEmber ? 'ember' : 'maple',
      x: Math.random() * w,
      y: randomY ? Math.random() * h : isEmber ? h + 16 : -24,
      vx: isEmber ? (Math.random() - 0.5) * 0.55 : 0.6 + Math.random() * 0.9,
      vy: isEmber ? -(0.55 + Math.random() * 0.8) : 0.65 + Math.random() * 0.95,
      size: isEmber ? 2.4 + Math.random() * 3 : 8 + Math.random() * 7.5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.035,
      phase: Math.random() * Math.PI * 2,
      alpha: 0,
      maxAlpha: isEmber ? 0.68 : 0.52,
      color: isEmber ? '#fbbf24' : leafColors[Math.floor(Math.random() * leafColors.length)],
      fadingOut: false,
    };
  }
  if (motif === 'starlight') {
    const isMoon = Math.random() < 0.22;
    const cols = ['#8b5cf6', '#a78bfa', '#f5c96b', '#60a5fa'];
    return {
      motif,
      kind: isMoon ? 'moon' : 'twinkle',
      x: Math.random() * w,
      y: randomY ? Math.random() * h : Math.random() * h,
      vx: (Math.random() - 0.5) * 0.18,
      vy: -(0.12 + Math.random() * 0.24),
      size: isMoon ? 8 + Math.random() * 5 : 4.5 + Math.random() * 6,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.012,
      phase: Math.random() * Math.PI * 2,
      alpha: 0,
      maxAlpha: isMoon ? 0.44 : 0.56,
      color: isMoon ? '#f5d47a' : cols[Math.floor(Math.random() * cols.length)],
      fadingOut: false,
    };
  }
  // music (古乐风华录 · 青竹叶 + 金色音符 + 白鹤羽)
  const r = Math.random();
  const kind = r < 0.45 ? 'bamboo' : r < 0.8 ? 'note' : 'feather';
  return {
    motif,
    kind,
    x: Math.random() * w,
    y: randomY ? Math.random() * h : kind === 'note' ? h + 20 : -24,
    vx: kind === 'bamboo' ? 0.55 + Math.random() * 0.7 : (Math.random() - 0.5) * 0.45,
    vy: kind === 'note' ? -(0.42 + Math.random() * 0.55) : 0.45 + Math.random() * 0.65,
    size: kind === 'note' ? 14 + Math.random() * 8 : 8 + Math.random() * 7,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.02,
    phase: Math.random() * Math.PI * 2,
    glyph: Math.random() < 0.55 ? '♪' : '♫',
    alpha: 0,
    maxAlpha: kind === 'feather' ? 0.6 : 0.48,
    color: kind === 'bamboo' ? '#10b981' : kind === 'note' ? '#d99b1e' : '#ffffff',
    fadingOut: false,
  };
}

function drawSnowflake(c, r) {
  c.strokeStyle = c.fillStyle;
  c.lineWidth = Math.max(1.2, r * 0.16);
  c.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    c.save();
    c.rotate((Math.PI * i) / 3);
    c.beginPath();
    c.moveTo(-r, 0);
    c.lineTo(r, 0);
    c.stroke();
    c.restore();
  }
  c.beginPath();
  c.arc(0, 0, r * 0.22, 0, Math.PI * 2);
  c.fill();
}

function drawMapleLeaf(c, r) {
  c.beginPath();
  c.moveTo(0, -r);
  c.lineTo(r * 0.28, -r * 0.35);
  c.lineTo(r * 0.92, -r * 0.42);
  c.lineTo(r * 0.42, r * 0.08);
  c.lineTo(r * 0.72, r * 0.55);
  c.lineTo(0, r * 0.32);
  c.lineTo(-r * 0.72, r * 0.55);
  c.lineTo(-r * 0.42, r * 0.08);
  c.lineTo(-r * 0.92, -r * 0.42);
  c.lineTo(-r * 0.28, -r * 0.35);
  c.closePath();
  c.fill();
}

function drawCrescent(c, r) {
  c.beginPath();
  c.arc(0, 0, r, 0.25 * Math.PI, 1.75 * Math.PI, false);
  c.arc(r * 0.38, -r * 0.12, r * 0.78, 1.65 * Math.PI, 0.35 * Math.PI, true);
  c.closePath();
  c.fill();
}

function drawBambooLeaf(c, r) {
  c.beginPath();
  c.moveTo(-r * 1.1, 0);
  c.quadraticCurveTo(0, -r * 0.55, r * 1.1, 0);
  c.quadraticCurveTo(0, r * 0.42, -r * 1.1, 0);
  c.closePath();
  c.fill();
}

function livingLoop(ts) {
  if (livingPaused || document.hidden || !livingCtx) {
    livingRaf = null;
    return;
  }
  const dt = Math.min(48, ts - (livingLastTs || ts)) / 16.67;
  livingLastTs = ts;

  livingCtx.clearRect(0, 0, livingW, livingH);

  // Starlight 模式偶尔划过一道优雅银紫流星
  if (livingMotif === 'starlight') {
    livingStarCooldown -= dt * 16.67;
    if (livingStarCooldown <= 0 && livingShootingStars.length < 2) {
      livingStarCooldown = 3600 + Math.random() * 4200;
      livingShootingStars.push({
        x: livingW * (0.45 + Math.random() * 0.5),
        y: livingH * (0.04 + Math.random() * 0.22),
        vx: -(7.5 + Math.random() * 4),
        vy: 3.1 + Math.random() * 2,
        life: 1,
      });
    }
  }
  for (let i = livingShootingStars.length - 1; i >= 0; i--) {
    const s = livingShootingStars[i];
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.life -= 0.022 * dt;
    if (s.life <= 0) {
      livingShootingStars.splice(i, 1);
      continue;
    }
    const grad = livingCtx.createLinearGradient(s.x, s.y, s.x - s.vx * 11, s.y - s.vy * 11);
    grad.addColorStop(0, `rgba(255, 248, 214, ${s.life * 0.85})`);
    grad.addColorStop(0.45, `rgba(167, 139, 250, ${s.life * 0.45})`);
    grad.addColorStop(1, 'rgba(167, 139, 250, 0)');
    livingCtx.strokeStyle = grad;
    livingCtx.lineWidth = 2.2;
    livingCtx.lineCap = 'round';
    livingCtx.beginPath();
    livingCtx.moveTo(s.x, s.y);
    livingCtx.lineTo(s.x - s.vx * 11, s.y - s.vy * 11);
    livingCtx.stroke();
  }

  for (let i = livingParticles.length - 1; i >= 0; i--) {
    const p = livingParticles[i];
    p.phase += 0.028 * dt;
    p.x += (p.vx + Math.sin(p.phase) * 0.38) * dt;
    p.y += p.vy * dt;
    p.rot += p.vrot * dt;

    if (p.fadingOut) {
      p.alpha -= 0.036 * dt;
      if (p.alpha <= 0) {
        livingParticles.splice(i, 1);
        continue;
      }
    } else if (p.alpha < p.maxAlpha) {
      p.alpha = Math.min(p.maxAlpha, p.alpha + 0.02 * dt);
    }

    // 边界循环回收
    if (!p.fadingOut) {
      if (p.y > livingH + 34) {
        p.y = -24;
        p.x = Math.random() * livingW;
      } else if (p.y < -34) {
        p.y = livingH + 24;
        p.x = Math.random() * livingW;
      }
      if (p.x > livingW + 34) p.x = -24;
      if (p.x < -34) p.x = livingW + 24;
    }

    const pulse = p.kind === 'twinkle' || p.kind === 'firefly' ? 0.65 + 0.35 * Math.sin(p.phase * 1.8) : 1;
    livingCtx.save();
    livingCtx.globalAlpha = Math.max(0, p.alpha * pulse);
    livingCtx.translate(p.x, p.y);
    livingCtx.rotate(p.rot);
    livingCtx.fillStyle = p.color;

    if (p.kind === 'snow') {
      drawSnowflake(livingCtx, p.size);
    } else if (p.kind === 'firefly' || p.kind === 'ember') {
      livingCtx.shadowColor = p.color;
      livingCtx.shadowBlur = 10;
      livingCtx.beginPath();
      livingCtx.arc(0, 0, p.size, 0, Math.PI * 2);
      livingCtx.fill();
    } else if (p.kind === 'maple') {
      livingCtx.scale(1, 0.55 + 0.45 * Math.abs(Math.cos(p.phase)));
      drawMapleLeaf(livingCtx, p.size);
    } else if (p.kind === 'moon') {
      drawCrescent(livingCtx, p.size);
    } else if (p.kind === 'twinkle') {
      drawFourPointStar(livingCtx, p.size);
    } else if (p.kind === 'bamboo') {
      drawBambooLeaf(livingCtx, p.size);
    } else if (p.kind === 'feather') {
      livingCtx.strokeStyle = 'rgba(130, 170, 200, 0.45)';
      livingCtx.lineWidth = 1;
      drawBambooLeaf(livingCtx, p.size * 1.15);
      livingCtx.stroke();
    } else if (p.kind === 'note') {
      livingCtx.rotate(-p.rot * 0.7);
      livingCtx.font = `700 ${Math.round(p.size)}px sans-serif`;
      livingCtx.fillText(p.glyph || '♪', -p.size * 0.3, p.size * 0.3);
    }
    livingCtx.restore();
  }

  livingRaf = requestAnimationFrame(livingLoop);
}

export function initLivingCanvas(initialMotif = 'liaozhai') {
  livingCanvas = document.getElementById('living-bg-canvas');
  if (!livingCanvas) return;
  livingCtx = livingCanvas.getContext('2d');
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    livingW = window.innerWidth;
    livingH = window.innerHeight;
    livingCanvas.width = livingW * dpr;
    livingCanvas.height = livingH * dpr;
    livingCanvas.style.width = `${livingW}px`;
    livingCanvas.style.height = `${livingH}px`;
    livingCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !livingPaused && !livingRaf) {
      livingLastTs = performance.now();
      livingRaf = requestAnimationFrame(livingLoop);
    }
  });
  setLivingMotif(initialMotif, true);
}

export function setLivingMotif(motifKey = 'liaozhai', immediate = false) {
  livingMotif = motifKey;
  if (!livingCanvas) return;
  const count = window.innerWidth < 680 ? 15 : 22;
  if (immediate || !livingParticles.length) {
    livingParticles = Array.from({ length: count }, () => spawnLivingParticle(motifKey, true));
  } else {
    // 旧主题粒子柔和淡出，新主题粒子丝滑浮现，彻底告别生硬闪切！
    for (const p of livingParticles) p.fadingOut = true;
    for (let i = 0; i < count; i++) {
      livingParticles.push(spawnLivingParticle(motifKey, true));
    }
  }
  if (!livingPaused && !livingRaf) {
    livingLastTs = performance.now();
    livingRaf = requestAnimationFrame(livingLoop);
  }
}

export function setLivingPaused(paused) {
  livingPaused = Boolean(paused);
  if (!livingPaused && !livingRaf && livingCanvas) {
    livingLastTs = performance.now();
    livingRaf = requestAnimationFrame(livingLoop);
  }
}

// ==================== 5C. 四大剧集专属卡通贴纸系统 ====================
const STICKER_PACKS = {
  liaozhai: {
    burstColors: ['#60a5fa', '#e0505b', '#f5c96b', '#ffffff'],
    heroStickers: [
      {
        pos: 'st-tl',
        title: '聊斋红灯笼 · 点亮灯火',
        svg: `<svg viewBox="0 0 64 64" width="44" height="44"><line x1="32" y1="4" x2="32" y2="14" stroke="#8a3b2c" stroke-width="3"/><rect x="24" y="13" width="16" height="5" rx="2" fill="#f5c96b" stroke="#3d2220" stroke-width="2"/><ellipse cx="32" cy="34" rx="18" ry="16" fill="#e0464f" stroke="#3d2220" stroke-width="2.5"/><path d="M24,19 Q21,34 24,49 M40,19 Q43,34 40,49" fill="none" stroke="#ff9aa2" stroke-width="1.6" opacity="0.7"/><rect x="25" y="49" width="14" height="4" rx="2" fill="#f5c96b" stroke="#3d2220" stroke-width="2"/><line x1="32" y1="53" x2="32" y2="61" stroke="#e0464f" stroke-width="3" stroke-linecap="round"/></svg>`,
      },
      {
        pos: 'st-br',
        title: '捉妖司灵符 · 点击撒雪',
        svg: `<svg viewBox="0 0 64 64" width="44" height="44"><g transform="rotate(8 32 32)"><rect x="16" y="8" width="32" height="48" rx="6" fill="#ffe48f" stroke="#b91c1c" stroke-width="2.8"/><line x1="22" y1="18" x2="42" y2="18" stroke="#b91c1c" stroke-width="2"/><text x="32" y="39" text-anchor="middle" font-size="18" font-weight="900" fill="#b91c1c">雪</text><circle cx="32" cy="48" r="3" fill="#b91c1c"/></g></svg>`,
      },
    ],
    briefSticker: `<svg viewBox="0 0 64 46" width="52" height="38"><path d="M12,40 L17,12 L30,24 Z" fill="#fffaf2" stroke="#3b2620" stroke-width="2.5" stroke-linejoin="round"/><path d="M52,40 L47,12 L34,24 Z" fill="#fffaf2" stroke="#3b2620" stroke-width="2.5" stroke-linejoin="round"/><ellipse cx="32" cy="34" rx="22" ry="14" fill="#fffaf2" stroke="#3b2620" stroke-width="2.5"/><circle cx="24" cy="31" r="2.6" fill="#3b2620"/><circle cx="40" cy="31" r="2.6" fill="#3b2620"/><circle cx="19" cy="35" r="3.5" fill="#ffb3c1" opacity="0.8"/><circle cx="45" cy="35" r="3.5" fill="#ffb3c1" opacity="0.8"/><polygon points="30,34 34,34 32,37" fill="#e0505b"/></svg>`,
  },
  maple: {
    burstColors: ['#d9383a', '#f97316', '#f5c96b', '#fb7185'],
    heroStickers: [
      {
        pos: 'st-tl',
        title: '关山赤枫 · 点击飘枫',
        svg: `<svg viewBox="0 0 64 64" width="46" height="46"><g transform="rotate(-14 32 32)"><path d="M32,8 L38,23 L54,20 L42,32 L50,45 L34,39 L32,54 L29,39 L14,45 L22,32 L10,20 L26,23 Z" fill="#df3b3e" stroke="#471819" stroke-width="2.5" stroke-linejoin="round"/><path d="M32,16 L32,46 M32,31 L20,24 M32,31 L44,24" stroke="#ffd59e" stroke-width="1.6" stroke-linecap="round" opacity="0.8"/></g></svg>`,
      },
      {
        pos: 'st-br',
        title: '长庆侯红缨剑 · 点击出鞘',
        svg: `<svg viewBox="0 0 64 64" width="46" height="46"><g transform="rotate(35 32 32)"><rect x="29" y="8" width="6" height="30" rx="2" fill="#e8eff8" stroke="#2c2429" stroke-width="2.4"/><path d="M20,38 L44,38 L39,44 L25,44 Z" fill="#e8b44c" stroke="#331c18" stroke-width="2.2"/><rect x="29" y="44" width="6" height="11" rx="2" fill="#521d24" stroke="#331c18" stroke-width="2.2"/><path d="M32,55 Q39,62 31,64 Q25,60 28,55 Z" fill="#e0323c"/></g></svg>`,
      },
    ],
    briefSticker: `<svg viewBox="0 0 64 46" width="52" height="38"><circle cx="38" cy="22" r="14" fill="#ffe19c" opacity="0.85"/><path d="M22,22 L27,13 L30,20 L38,17 L32,25 L37,31 L28,29 L25,36 L23,29 L14,31 L20,25 L14,17 L21,20 Z" fill="#d9383a" stroke="#471819" stroke-width="2" stroke-linejoin="round"/></svg>`,
  },
  starlight: {
    burstColors: ['#8b5cf6', '#c4b5fd', '#f5c96b', '#60a5fa'],
    heroStickers: [
      {
        pos: 'st-tl',
        title: '白月银轮 · 点击洒月华',
        svg: `<svg viewBox="0 0 64 64" width="44" height="44"><path d="M36,10 A20,20 0 1,0 52,40 A15,15 0 1,1 36,10 Z" fill="#fff3b8" stroke="#4f378b" stroke-width="2.6" stroke-linejoin="round"/><path d="M46,14 L48,9 L50,14 L55,16 L50,18 L48,23 L46,18 L41,16 Z" fill="#a78bfa"/></svg>`,
      },
      {
        pos: 'st-br',
        title: '梵星星轨罗盘 · 点击星爆',
        svg: `<svg viewBox="0 0 64 64" width="44" height="44"><circle cx="32" cy="32" r="20" fill="#efe9ff" stroke="#6d47c7" stroke-width="2.6"/><circle cx="32" cy="32" r="12" fill="none" stroke="#a78bfa" stroke-width="1.8" stroke-dasharray="3 3"/><path d="M32,14 L35,28 L49,32 L35,36 L32,50 L29,36 L15,32 L29,28 Z" fill="#7c3aed" stroke="#3b2075" stroke-width="1.8"/></svg>`,
      },
    ],
    briefSticker: `<svg viewBox="0 0 64 46" width="52" height="38"><path d="M22,10 A14,14 0 1,0 34,32 A11,11 0 1,1 22,10 Z" fill="#f5d47a" stroke="#5b3ea8" stroke-width="2"/><path d="M44,14 L46,8 L48,14 L54,16 L48,18 L46,24 L44,18 L38,16 Z" fill="#8b5cf6"/></svg>`,
  },
  music: {
    burstColors: ['#10b981', '#f5c96b', '#38bdf8', '#ffffff'],
    heroStickers: [
      {
        pos: 'st-tl',
        title: '翡翠青竹 · 点击清风',
        svg: `<svg viewBox="0 0 64 64" width="44" height="44"><line x1="20" y1="54" x2="28" y2="10" stroke="#2d8a6b" stroke-width="4.5" stroke-linecap="round"/><path d="M25,22 Q44,10 52,24 Q36,30 25,22 Z" fill="#34d399" stroke="#1e5e49" stroke-width="2.2"/><path d="M23,36 Q42,30 48,44 Q32,46 23,36 Z" fill="#10b981" stroke="#1e5e49" stroke-width="2.2"/></svg>`,
      },
      {
        pos: 'st-br',
        title: '千晓古琵琶 · 点击拨弦',
        svg: `<svg viewBox="0 0 64 64" width="46" height="46"><g transform="rotate(22 32 32)"><rect x="29.5" y="8" width="5" height="20" rx="2" fill="#7a4720" stroke="#3d2415" stroke-width="2"/><ellipse cx="32" cy="40" rx="13" ry="17" fill="#eab36c" stroke="#3d2415" stroke-width="2.4"/><line x1="29" y1="14" x2="29" y2="50" stroke="#fff6d6" stroke-width="1.2"/><line x1="35" y1="14" x2="35" y2="50" stroke="#fff6d6" stroke-width="1.2"/><text x="43" y="24" font-size="16" font-weight="900" fill="#d99b1e">♪</text></g></svg>`,
      },
    ],
    briefSticker: `<svg viewBox="0 0 64 46" width="52" height="38"><path d="M12,28 Q28,12 48,22 Q32,36 12,28 Z" fill="#ffffff" stroke="#5b7aa6" stroke-width="2"/><text x="38" y="34" font-size="22" font-weight="900" fill="#d99b1e">♫</text></svg>`,
  },
};

export function renderThemeStickers(stickerSet = 'liaozhai') {
  const pack = STICKER_PACKS[stickerSet] || STICKER_PACKS.liaozhai;
  const heroLayer = document.getElementById('hero-stickers-layer');
  if (heroLayer) {
    heroLayer.innerHTML = pack.heroStickers
      .map(
        (st, idx) => `
        <button type="button" class="theme-sticker ${st.pos}" title="${st.title}" style="--st-delay:${idx * 0.08}s">
          ${st.svg}
        </button>`
      )
      .join('');
    heroLayer.querySelectorAll('.theme-sticker').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        jellyBounce(btn, 1.35);
        const r = btn.getBoundingClientRect();
        burstParticles(r.left + r.width / 2, r.top + r.height / 2, {
          colors: pack.burstColors,
          count: 18,
          speed: 4.8,
        });
      });
    });
  }
  const briefCorner = document.getElementById('brief-corner-sticker');
  if (briefCorner) {
    briefCorner.innerHTML = pack.briefSticker;
  }
}

// ==================== 6. 动态岛变形（随时可点 + 零卡顿极速响应） ====================
let islandTimer = null;
let islandExpanded = false;

function clearIslandInlineStyles(island) {
  island.style.width = '';
  island.style.height = '';
  island.style.borderRadius = '';
  island.style.overflow = '';
}

function morphIsland(island, mutateClassesFn) {
  if (!window.gsap) {
    clearIslandInlineStyles(island);
    mutateClassesFn();
    return;
  }
  window.gsap.killTweensOf(island);
  const first = island.getBoundingClientRect();
  const firstRadius = parseFloat(getComputedStyle(island).borderRadius) || 24;

  clearIslandInlineStyles(island);
  mutateClassesFn();
  const last = island.getBoundingClientRect();
  const lastRadius = parseFloat(getComputedStyle(island).borderRadius) || 24;

  window.gsap.fromTo(
    island,
    { width: first.width, height: first.height, borderRadius: firstRadius, overflow: 'hidden' },
    {
      width: last.width,
      height: last.height,
      borderRadius: lastRadius,
      duration: 0.28,
      ease: 'power3.out',
      onComplete: () => clearIslandInlineStyles(island),
    }
  );
}

export function initDynamicIsland({ onQuickTheme }) {
  const island = document.getElementById('dynamic-island');
  const closeBtn = document.getElementById('island-close-btn');
  const bodyEl = island?.querySelector('.island-expanded-body');
  const inlineStatus = document.getElementById('island-theme-feedback');
  if (!island) return;

  renderEggProgressInIsland();

  const toggleExpand = (force) => {
    const next = typeof force === 'boolean' ? force : !islandExpanded;
    islandExpanded = next;
    clearTimeout(islandTimer);

    morphIsland(island, () => {
      island.classList.remove('mode-toast');
      island.classList.toggle('expanded', islandExpanded);
    });

    if (islandExpanded && bodyEl && window.gsap) {
      window.gsap.fromTo(
        bodyEl,
        { opacity: 0, y: 6 },
        { opacity: 1, y: 0, duration: 0.2, delay: 0.05, ease: 'power2.out', clearProps: 'transform,opacity' }
      );
    }
  };

  // 点击紧凑胶囊 OR 通知条任意位置，随时都能直接展开（永远不会点不动！）
  island.addEventListener('click', (e) => {
    if (e.target.closest('#island-close-btn') || e.target.closest('.island-expanded-body')) return;
    e.stopPropagation();
    toggleExpand(true);
  });

  closeBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleExpand(false);
  });

  document.addEventListener('click', (e) => {
    if (islandExpanded && !e.target.closest('#dynamic-island')) {
      toggleExpand(false);
    }
  });

  // 岛内一键换肤：不关闭灵动岛、不触发二次变形，瞬间丝滑切换！
  island.querySelectorAll('[data-island-theme]').forEach((dot) => {
    dot.addEventListener('click', (e) => {
      e.stopPropagation();
      const themeId = dot.dataset.islandTheme;
      onQuickTheme?.(themeId, e);
      if (inlineStatus) {
        inlineStatus.textContent = `已切至 ${dot.title} ✓`;
        inlineStatus.classList.add('show');
        clearTimeout(window.__islandInlineTimer);
        window.__islandInlineTimer = setTimeout(() => inlineStatus.classList.remove('show'), 1400);
      }
      if (themeId === 'night') triggerMeteorEgg();
    });
  });
}

export function islandNotify(message, duration = 3200, icon = '✨') {
  const island = document.getElementById('dynamic-island');
  const msgEl = document.getElementById('island-toast-msg');
  if (!island || !msgEl) return;
  // 如果用户正在操作展开的控制舱，更新舱内提示但不强行打断折叠！
  if (islandExpanded) {
    const inlineStatus = document.getElementById('island-theme-feedback');
    if (inlineStatus) {
      inlineStatus.textContent = `${icon} ${message.slice(0, 26)}`;
      inlineStatus.classList.add('show');
    }
    return;
  }

  morphIsland(island, () => {
    msgEl.textContent = `${icon} ${message}`;
    island.classList.add('mode-toast');
  });

  clearTimeout(islandTimer);
  islandTimer = setTimeout(() => {
    if (!islandExpanded && island.classList.contains('mode-toast')) {
      morphIsland(island, () => {
        island.classList.remove('mode-toast');
      });
    }
  }, duration);
}

export function updateIslandCountdown(countdownText) {
  const el = document.getElementById('island-countdown-mini');
  if (el) el.textContent = countdownText;
}

// ==================== 7. 层叠卡片交互 ====================
let deckOrder = [];
let deckFlipStreak = 0;

export function renderStackedDeck(roles = [], onHeart) {
  const stage = document.getElementById('stacked-deck-stage');
  const counterEl = document.getElementById('deck-counter');
  if (!stage || !roles.length) return;

  if (!deckOrder.length || deckOrder.length !== roles.length) {
    deckOrder = roles.map((r) => r.id);
  }

  const orderedRoles = deckOrder
    .map((id) => roles.find((r) => r.id === id))
    .filter(Boolean);

  if (counterEl) {
    counterEl.textContent = `当前主卡：${orderedRoles[0].name} · ${orderedRoles[0].drama}（共 ${orderedRoles.length} 张可翻阅）`;
  }

  stage.innerHTML = orderedRoles
    .slice(0, 5)
    .reverse()
    .map((role, revIdx, arr) => {
      const depth = arr.length - 1 - revIdx;
      const scale = 1 - depth * 0.055;
      const y = depth * 12;
      const rot = depth === 0 ? 0 : (depth % 2 === 1 ? -3.2 : 3.2) * (depth * 0.7);
      const opacity = 1 - depth * 0.14;
      return `
        <div class="deck-card ${depth === 0 ? 'is-top' : ''}"
             data-deck-id="${role.id}"
             style="--deck-accent:${role.color}; z-index:${10 - depth}; transform: translateY(${y}px) scale(${scale}) rotate(${rot}deg); opacity:${opacity};">
          <div class="deck-card-head">
            <span class="deck-role-badge">${role.badge}</span>
            <span class="deck-year">${role.year}</span>
          </div>
          <div class="deck-role-name">${role.name}</div>
          <div class="deck-role-drama">${role.drama}</div>
          <p class="deck-role-tagline">${role.tagline}</p>
          <div class="deck-card-foot">
            <button class="heart-btn deck-heart-btn" data-deck-heart="${role.id}">❤️ 心动值 ${role.hearts || 0}</button>
            <span class="deck-hint">${depth === 0 ? '点击或拖走切下一张 →' : ''}</span>
          </div>
        </div>`;
    })
    .join('');

  const topCard = stage.querySelector('.deck-card.is-top');
  if (!topCard) return;

  const heartBtn = topCard.querySelector('.deck-heart-btn');
  heartBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const rect = heartBtn.getBoundingClientRect();
    burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, {
      colors: ['#e0505b', '#ff8aa8', '#f5c96b'],
      count: 16,
      shape: 'heart',
    });
    jellyBounce(heartBtn, 1.1);
    trackRoleHeartEgg(heartBtn.dataset.deckHeart);
    onHeart?.(heartBtn.dataset.deckHeart);
  });

  let startX = 0;
  let dragging = false;

  const flingNext = (dir = 1) => {
    if (topCard.dataset.flinging) return;
    topCard.dataset.flinging = '1';
    deckFlipStreak++;
    const rect = topCard.getBoundingClientRect();
    burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, {
      colors: ['#f5c96b', '#5c8df0', '#e0505b'],
      count: 14,
      speed: 4,
    });
    if (deckFlipStreak >= 3) {
      deckFlipStreak = 0;
      triggerDeckSpinEgg(stage);
    }
    if (window.gsap) {
      window.gsap.to(topCard, {
        x: dir * 280,
        y: -24,
        rotation: dir * 18,
        opacity: 0,
        duration: 0.3,
        ease: 'power2.in',
        onComplete: () => {
          const first = deckOrder.shift();
          deckOrder.push(first);
          renderStackedDeck(roles, onHeart);
        },
      });
    } else {
      const first = deckOrder.shift();
      deckOrder.push(first);
      renderStackedDeck(roles, onHeart);
    }
  };

  topCard.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    dragging = true;
    startX = e.clientX;
    topCard.setPointerCapture(e.pointerId);
  });

  topCard.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    topCard.style.transition = 'none';
    topCard.style.transform = `translateX(${dx}px) rotate(${dx * 0.06}deg)`;
  });

  topCard.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    const dx = e.clientX - startX;
    topCard.style.transition = '';
    if (Math.abs(dx) > 60) flingNext(dx > 0 ? 1 : -1);
    else if (Math.abs(dx) < 8) flingNext(1);
    else if (window.gsap) window.gsap.to(topCard, { x: 0, rotation: 0, duration: 0.4, ease: 'elastic.out(1, 0.45)' });
    else topCard.style.transform = '';
  });
}

export function cycleDeckNext(roles, onHeart) {
  if (!deckOrder.length) return;
  deckFlipStreak++;
  if (deckFlipStreak >= 3) {
    deckFlipStreak = 0;
    triggerDeckSpinEgg(document.getElementById('stacked-deck-stage'));
  }
  const first = deckOrder.shift();
  deckOrder.push(first);
  renderStackedDeck(roles, onHeart);
}

// ==================== 8. 12 枚沉浸式体验彩蛋（含蓄线索，惊喜触发！） ====================
function unlockEgg(eggId, experienceMsg) {
  const isNew = !unlockedEggs.has(eggId);
  unlockedEggs.add(eggId);
  localStorage.setItem(EGG_STORAGE_KEY, JSON.stringify([...unlockedEggs]));
  renderEggProgressInIsland();

  const meta = EGG_META[eggId];
  if (isNew) {
    islandNotify(`偶遇彩蛋 [${unlockedEggs.size}/${TOTAL_EGGS}]「${meta.name}」${experienceMsg ? ' · ' + experienceMsg : ''}`, 4200, '🥚');
    if (unlockedEggs.size === TOTAL_EGGS) {
      setTimeout(() => {
        starRainCelebration();
        islandNotify(`👑 集齐全部 ${TOTAL_EGGS} 枚隐藏彩蛋！解锁终极称号「聊斋奇缘大花生」✨`, 5600, '🏆');
      }, 1200);
    }
  } else if (experienceMsg) {
    islandNotify(`「${meta.name}」· ${experienceMsg}`, 3000, '✨');
  }
}

function renderEggProgressInIsland() {
  const countEl = document.getElementById('island-egg-count');
  const listEl = document.getElementById('island-egg-list');
  if (countEl) countEl.textContent = `${unlockedEggs.size}/${TOTAL_EGGS}`;
  if (listEl) {
    listEl.innerHTML = Object.values(EGG_META)
      .map((e) => {
        const got = unlockedEggs.has(e.id);
        return `
          <div class="egg-chip ${got ? 'got' : ''}" title="${got ? e.name + '（已偶遇）' : '线索：' + e.clue}">
            <span>${got ? '🌟' : '❔'} ${got ? e.name : e.clue}</span>
          </div>`;
      })
      .join('');
  }
}

// 1. 剑鸣寒雪
function triggerSwordSlash() {
  const overlay = document.getElementById('egg-sword-overlay');
  if (!overlay) return;
  overlay.classList.remove('hidden', 'slashing');
  void overlay.offsetWidth;
  overlay.classList.add('slashing');
  for (let i = 0; i < 5; i++) {
    setTimeout(() => {
      burstParticles(window.innerWidth * (0.18 + i * 0.16), window.innerHeight * (0.72 - i * 0.12), {
        colors: ['#93c5fd', '#ffffff', '#38bdf8', '#f5c96b'], count: 14, speed: 6, shape: 'star',
      });
    }, i * 50);
  }
  setTimeout(() => overlay.classList.add('hidden'), 1050);
  unlockEgg('sword', '飞雪出鞘，破妄斩妖！');
}

// 3. 屋檐灵狐
function triggerFoxPeek() {
  const fox = document.getElementById('egg-fox-peek');
  if (!fox) return;
  fox.classList.remove('hidden');
  requestAnimationFrame(() => fox.classList.add('show'));
  const rect = fox.getBoundingClientRect();
  burstParticles(rect.left + 80, rect.top + 40, { colors: ['#fb923c', '#fde047', '#f472b6', '#ffffff'], count: 22, shape: 'star' });
  unlockEgg('fox', '百年灵狐喜悦悄悄探出小脑袋');
  setTimeout(() => {
    fox.classList.remove('show');
    setTimeout(() => fox.classList.add('hidden'), 450);
  }, 4200);
}

// 4. 锦囊秘印（3D折纸票根）
function triggerTicketModal() {
  const modal = document.getElementById('modal-egg-ticket');
  if (!modal) return;
  modal.classList.remove('hidden');
  const box = modal.querySelector('.ticket-origami');
  if (box && window.gsap) {
    window.gsap.fromTo(box, { rotateX: -65, scale: 0.85, opacity: 0, transformOrigin: '50% 0%' }, { rotateX: 0, scale: 1, opacity: 1, duration: 0.6, ease: 'back.out(1.4)' });
  }
  starRainCelebration();
  unlockEgg('ticket', '展开《新聊斋》热度破26000纪念票根');
}

// 5. 敕令护体（符箓粒子消散）
function triggerTalismanStamp() {
  const tal = document.getElementById('egg-talisman');
  if (!tal) return;
  tal.classList.remove('hidden');
  if (window.gsap) {
    window.gsap.fromTo(tal, { scale: 2.1, opacity: 0, rotation: -16 }, { scale: 1, opacity: 1, rotation: 0, duration: 0.42, ease: 'back.out(1.7)' });
  }
  unlockEgg('talisman', '朱砂护体，诸邪退散');
  setTimeout(() => {
    disperseFromElement(tal, ['#f5c96b', '#d13d48', '#fde68a', '#ffffff']);
    tal.classList.add('hidden');
  }, 1700);
}

// 6. 踏雪留痕（8秒指尖星雪魔法拖尾！）
let trailActiveUntil = 0;
function activateStardustTrail() {
  trailActiveUntil = Date.now() + 8000;
  unlockEgg('stardust', '已开启 8 秒指尖踏雪星芒拖尾，移动鼠标试试！');
}

// 7. 灯火长明（满屏孔明灯缓缓升空）
function triggerRisingLanterns() {
  const layer = document.getElementById('egg-sky-effects');
  if (!layer) return;
  for (let i = 0; i < 8; i++) {
    const l = document.createElement('div');
    l.className = 'rising-lantern';
    l.textContent = '🏮';
    l.style.left = `${10 + Math.random() * 80}%`;
    l.style.animationDelay = `${i * 0.22}s`;
    l.style.fontSize = `${24 + Math.random() * 14}px`;
    layer.appendChild(l);
    setTimeout(() => l.remove(), 4600);
  }
  unlockEgg('lanterns', '为你点亮满城聊斋红灯');
}

// 8. 一念心动（同角色连点3次红心雨）
let lastHeartRole = '';
let heartStreak = 0;
export function trackRoleHeartEgg(roleId) {
  if (roleId === lastHeartRole) heartStreak++;
  else { lastHeartRole = roleId; heartStreak = 1; }
  if (heartStreak >= 3) {
    heartStreak = 0;
    starRainCelebration('heart');
    unlockEgg('heartbeat', '满屏心动花雨只为你盛放');
  }
}

// 9. 画卷连翻
function triggerDeckSpinEgg(stageEl) {
  if (stageEl && window.gsap) {
    window.gsap.fromTo(stageEl, { rotateY: -18, scale: 0.96 }, { rotateY: 0, scale: 1, duration: 0.55, ease: 'elastic.out(1, 0.5)' });
  }
  const rect = stageEl?.getBoundingClientRect();
  if (rect) burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, { count: 28, shape: 'star' });
  unlockEgg('deckspin', '六卷画卷流光齐绽');
}

// 11. 夜巡星坠（切暗夜星光划过流星）
export function triggerMeteorEgg() {
  const layer = document.getElementById('egg-sky-effects');
  if (!layer) return;
  const star = document.createElement('div');
  star.className = 'shooting-star';
  layer.appendChild(star);
  setTimeout(() => star.remove(), 1400);
  unlockEgg('meteor', '暗夜流星划过聊斋夜空');
}

// 12. 纸鹤传书（3只发光纸鹤掠过屏幕）
function triggerPaperCranes() {
  const layer = document.getElementById('egg-sky-effects');
  if (!layer) return;
  for (let i = 0; i < 3; i++) {
    const crane = document.createElement('div');
    crane.className = 'flying-crane';
    crane.textContent = '🕊️';
    crane.style.top = `${62 + i * 9}%`;
    crane.style.animationDelay = `${i * 0.25}s`;
    layer.appendChild(crane);
    setTimeout(() => crane.remove(), 3400);
  }
  unlockEgg('cranes', '三只灵鹤衔信掠空而过');
}

export function initEasterEggs() {
  // 1. 连戳小夏 5 次 -> 剑鸣寒雪
  let mascotStreak = 0;
  let mascotTimer = null;
  const mascotBtn = document.getElementById('mascot-btn');
  mascotBtn?.addEventListener('click', (e) => {
    mascotStreak++;
    clearTimeout(mascotTimer);
    const rect = e.currentTarget.getBoundingClientRect();
    burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, { colors: ['#93c5fd', '#f5c96b', '#ffffff'], count: 10, speed: 3.6 });
    if (mascotStreak >= 5) {
      mascotStreak = 0;
      triggerSwordSlash();
    } else {
      mascotTimer = setTimeout(() => { mascotStreak = 0; }, 2200);
    }
  });

  // 7. 鼠标静静停留在小夏身上 2.8 秒 -> 灯火长明
  let hoverTimer = null;
  mascotBtn?.addEventListener('mouseenter', () => {
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => triggerRisingLanterns(), 2800);
  });
  mascotBtn?.addEventListener('mouseleave', () => clearTimeout(hoverTimer));

  // 2. 键盘悄悄输入 906 -> 秋日之期
  let keyBuf = '';
  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (/^[0-9]$/.test(e.key)) {
      keyBuf = (keyBuf + e.key).slice(-4);
      if (keyBuf.endsWith('906')) {
        keyBuf = '';
        starRainCelebration();
        unlockEgg('birthday', '九月六日，常来皆为森！');
      }
    }
  });

  // 2 & 10. 搜索框输入 906 或 常华森/夏飞雪/花生
  let searchEggFired = false;
  document.getElementById('digest-search')?.addEventListener('input', (e) => {
    const val = e.target.value.trim();
    if (val === '906' || val === '0906') {
      starRainCelebration();
      unlockEgg('birthday', '九月六日，常来皆为森！');
    } else if (/^(常华森|夏飞雪|花生)$/.test(val) && !searchEggFired) {
      searchEggFired = true;
      const rect = e.target.getBoundingClientRect();
      burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, { colors: ['#f5c96b', '#ff8aa8', '#60a5fa'], count: 22, shape: 'petal' });
      unlockEgg('search森', '墨海繁星，寻见所爱');
      setTimeout(() => { searchEggFired = false; }, 4000);
    }
  });

  // 3. 双击标题 -> 屋檐灵狐
  document.getElementById('brand-title-text')?.addEventListener('dblclick', () => triggerFoxPeek());

  // 4. 页脚红印 -> 锦囊秘印
  document.getElementById('egg-footer-seal')?.addEventListener('click', () => triggerTicketModal());

  // 5. 连点时间 3 次 -> 敕令护体
  let clockClicks = 0;
  let clockTimer = null;
  document.getElementById('bjt-clock')?.addEventListener('click', () => {
    clockClicks++;
    clearTimeout(clockTimer);
    if (clockClicks >= 3) {
      clockClicks = 0;
      triggerTalismanStamp();
    } else {
      clockTimer = setTimeout(() => { clockClicks = 0; }, 1400);
    }
  });

  // 6. 在空白背景快速连点 3 次 -> 踏雪留痕指尖星芒拖尾
  let bgClicks = 0;
  let bgTimer = null;
  document.addEventListener('click', (e) => {
    if (e.target.closest('button, a, input, select, textarea, .card, .news-card, .hero-card, .dynamic-island')) return;
    bgClicks++;
    clearTimeout(bgTimer);
    if (bgClicks >= 3) {
      bgClicks = 0;
      burstParticles(e.clientX, e.clientY, { count: 18, shape: 'star' });
      activateStardustTrail();
    } else {
      bgTimer = setTimeout(() => { bgClicks = 0; }, 900);
    }
  });

  let lastTrailEmit = 0;
  window.addEventListener('mousemove', (e) => {
    if (Date.now() > trailActiveUntil) return;
    if (Date.now() - lastTrailEmit < 45) return;
    lastTrailEmit = Date.now();
    burstParticles(e.clientX, e.clientY, {
      count: 3,
      speed: 1.5,
      gravity: 0.03,
      upward: 0.2,
      colors: ['#f5c96b', '#93c5fd', '#ff9eb1', '#ffffff'],
      shape: 'star',
    });
  });

  // 12. 点击页脚落款文字 -> 纸鹤传书
  document.getElementById('footer-brand-sign')?.addEventListener('click', () => triggerPaperCranes());
}
