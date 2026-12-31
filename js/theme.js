/* 下一步：在 main.js 中绑定 window.themeAppTheme 与积分读数，在 theme.js 外部将高度与 ext 变量同步写入 doc */
/* =========================================================
   theme.js — Material You / Material Design 3 主题系统
   参考 /root/efsrepo/full/f_theme.js（2D 版）与 FPS/index.html 的 M3 CSS

   设计要点（对齐 Material 3 深色方案）：
     · 整套颜色由「一个种子色」派生：主色 / 容器 / 中性表面 / 描边 …
     · M3 深色表面（surface 系列），不是白底
     · 大圆角 28px / 20px / 16px / 12px / 8px
     · Filled Button（主要）、Tonal Button（次要）、Outlined Button（弱）
     · 状态层用透明度叠加，而不是换颜色
     · 字重 / 字号遵循 M3 type scale（Title / Label / Body）

   主题：
     'material' —— Material Design 3（默认）
     'classic'  —— 原版深蓝（保留）
   ========================================================= */

const THEME_KEY = 'androidboot_theme_v1';

/* 默认：material（用户要求「material3 设计加进去，并且为默认主题，原版保留」） */
export const THEME = { style: 'material', color: 108 };

let _palette = null;

/* ---------- 颜色工具 ---------- */
export function themeHexToRgb(hex){
  let s = String(hex).replace('#', '');
  if (s.length === 3) s = s[0]+s[0]+s[1]+s[1]+s[2]+s[2];
  return [parseInt(s.substr(0,2),16), parseInt(s.substr(2,2),16), parseInt(s.substr(4,2),16)];
}
export function themeRgbToHex(r, g, b){
  const h = v => { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); };
  return '#' + h(r) + h(g) + h(b);
}
export function themeHue(hex){
  const c = themeHexToRgb(hex);
  const r = c[0]/255, g = c[1]/255, b = c[2]/255;
  const mx = Math.max(r,g,b), mn = Math.min(r,g,b), d = mx - mn;
  if (d === 0) return 0;
  let h;
  if (mx === r) h = ((g - b) / d) % 6;
  else if (mx === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return h;
}
export function themeSat(hex){
  const c = themeHexToRgb(hex);
  const r = c[0]/255, g = c[1]/255, b = c[2]/255;
  const mx = Math.max(r,g,b), mn = Math.min(r,g,b);
  const l = (mx + mn) / 2;
  if (mx === mn) return 0;
  return (mx - mn) / (1 - Math.abs(2*l - 1));
}
/* HSL → HEX */
export function themeHsl(h, s, l){
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2*l - 1)) * s;
  const x = c * (1 - Math.abs((h/60) % 2 - 1));
  const m = l - c/2;
  let r, g, b;
  if (h < 60)       { r = c; g = x; b = 0; }
  else if (h < 120) { r = x; g = c; b = 0; }
  else if (h < 180) { r = 0; g = c; b = x; }
  else if (h < 240) { r = 0; g = x; b = c; }
  else if (h < 300) { r = x; g = 0; b = c; }
  else              { r = c; g = 0; b = x; }
  return themeRgbToHex((r+m)*255, (g+m)*255, (b+m)*255);
}
/* tone（0..100）→ 颜色，暗端收得比线性更快，接近 M3 实际观感 */
export function themeTone(hue, sat, tone, chromaScale){
  let s = sat * (chromaScale == null ? 1 : chromaScale);
  if (s < 0.06) s = 0.06;
  let l = tone / 100;
  if (l < 0.5) l = l * 0.86;
  return themeHsl(hue, s, l);
}

/* ---------- 用种子色生成整套 M3 深色 tokens ---------- */
export function themeBuildTokens(hex){
  const h = themeHue(hex);
  const s = themeSat(hex);
  const ns = Math.min(s, 0.16);          /* 表面色用极低饱和的同色相 */
  const t = {};
  t['--m3-primary']              = themeTone(h, s, 80, 1);
  t['--m3-on-primary']           = themeTone(h, s, 20, 1.2);
  t['--m3-primary-container']    = themeTone(h, s, 30, 1);
  t['--m3-on-primary-container'] = themeTone(h, s, 90, 0.7);
  t['--m3-secondary']            = themeTone(h, s*0.55, 80, 1);
  t['--m3-on-secondary']         = themeTone(h, s*0.55, 20, 1);
  t['--m3-secondary-container']  = themeTone(h, s*0.55, 30, 1);
  t['--m3-on-secondary-container'] = themeTone(h, s*0.55, 90, 0.7);
  t['--m3-tertiary']             = themeTone(h+60, s*0.8, 80, 1);
  t['--m3-on-tertiary']          = themeTone(h+60, s*0.8, 20, 1);
  t['--m3-surface']              = themeTone(h, ns, 6, 1);
  t['--m3-surface-1']            = themeTone(h, ns, 10, 1);
  t['--m3-surface-2']            = themeTone(h, ns, 14, 1);
  t['--m3-surface-3']            = themeTone(h, ns, 18, 1);
  t['--m3-surface-4']            = themeTone(h, ns, 22, 1);
  t['--m3-on-surface']           = themeTone(h, ns, 92, 0.5);
  t['--m3-on-surface-var']       = themeTone(h, ns, 70, 0.5);
  t['--m3-outline']              = themeTone(h, ns, 45, 0.8);
  t['--m3-outline-var']          = themeTone(h, ns, 28, 0.8);
  t['--m3-error']                = '#f2b8b5';
  t['--m3-on-error']             = '#601410';
  t['--m3-error-container']      = '#8c1d18';
  t['--m3-on-error-container']   = '#ffdad6';
  t['--m3-success']              = themeTone(h+120, 0.45, 78, 1);
  t['--m3-on-success']           = themeTone(h+120, 0.45, 18, 1);
  t['--m3-seed']                 = hex;
  return t;
}

/* ---------- 256 色板：16×16（色相绕一圈 × 明度分档） ---------- */
export function themePalette(){
  if (_palette) return _palette;
  const arr = [];
  for (let row = 0; row < 16; row++){
    for (let col = 0; col < 16; col++){
      const hue = col * 22.5;
      let sat, lig;
      if (row === 0){ sat = 0; lig = col / 15; }                 /* 纯灰阶 黑→白 */
      else if (row === 1){ sat = 0; lig = 0.10 + (col/15) * 0.55; } /* 暗部灰阶 */
      else {
        sat = Math.min(1, 0.30 + (row - 2) / 13 * 0.65);
        lig = 0.78 - (row - 2) / 13 * 0.52;
      }
      arr.push({ hex: themeHsl(hue, sat, lig), hue, row, col });
    }
  }
  _palette = arr;
  return arr;
}
/* 当前选中色的十六进制 */
export function themeColorHex(){
  if (THEME.customHex) return THEME.customHex;
  const p = themePalette();
  let i = THEME.color;
  if (isNaN(i) || i < 0 || i >= p.length) i = 108;
  return p[i].hex;
}

/* ---------- 读写 ---------- */
export function themeLoad(){
  let raw = null;
  try { raw = localStorage.getItem(THEME_KEY); } catch (e) {}
  if (!raw) raw = readCookie(THEME_KEY);
  if (raw){
    try {
      const o = JSON.parse(raw);
      if (o){
        if (o.style === 'material' || o.style === 'classic') THEME.style = o.style;
        const c = parseInt(o.color, 10);
        if (!isNaN(c) && c >= 0 && c < 256) THEME.color = c;
        if (o.customHex && /^#[0-9a-fA-F]{6}$/.test(o.customHex)) THEME.customHex = o.customHex;
      }
    } catch (e) {}
  }
  return THEME;
}
export function themeSave(){
  const raw = JSON.stringify({ style: THEME.style, color: THEME.color, customHex: THEME.customHex || null });
  try { localStorage.setItem(THEME_KEY, raw); } catch (e) {}
  writeCookie(THEME_KEY, raw, 3650);
}
/* cookie 兜底：localStorage 在 file:// 或隐私模式下可能不可用 */
function readCookie(name){
  try {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  } catch (e) { return null; }
}
function writeCookie(name, val, days){
  try {
    const d = new Date(Date.now() + (days || 365) * 86400000).toUTCString();
    document.cookie = name + '=' + encodeURIComponent(val) + '; expires=' + d + '; path=/';
  } catch (e) {}
}

/* ---------- 作用到 DOM ---------- */
export function themeApply(){
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const body = document.body;
  const mat = (THEME.style === 'material');

  /* data-theme 挂在 <html> 上：CSS 里用 html[data-theme="material"] 选择器 */
  if (root && root.setAttribute){
    root.setAttribute('data-theme', THEME.style);
  }
  if (body && body.classList){
    body.classList.toggle('theme-material', mat);
    body.classList.toggle('theme-classic', !mat);
  }

  /* 注入 M3 变量 */
  const hex = themeColorHex();
  const tok = themeBuildTokens(hex);
  const target = (root && root.style) ? root.style : null;
  if (target && target.setProperty){
    for (const k in tok) target.setProperty(k, tok[k]);
  }
  /* 地址栏 / 系统 UI 配色跟着走（仅 material 有意义） */
  try {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', mat ? tok['--m3-surface'] : '#070b10');
  } catch (e) {}
  /* 3D 背景也跟着主题换（stage 容器是 CSS 渐变，这里交给 CSS 变量） */
  try { themeSyncUI(); } catch (e) {}
}

/* ---------- 面板 / 网格 ---------- */
export function themeStyleName(){
  return THEME.style === 'material' ? 'Material 3' : '原版';
}
export function themeSetStyle(s){
  THEME.style = (s === 'material') ? 'material' : 'classic';
  themeSave();
  themeApply();
}
export function themeSetColor(i){
  i = parseInt(i, 10);
  if (isNaN(i) || i < 0 || i >= 256) return;
  THEME.color = i;
  THEME.customHex = null;
  themeSave();
  themeApply();
}
/* 手动 Hex 调色（不带 #）。输入 ZYN6767 为 GM 菜单暗号；其他任何非 Hex 都要校验拦住。 */
export const GM_SECRET = 'ZYN6767';
/* 返回 { ok:true, hex:'#RRGGBB' } 或 { ok:false, reason } 或 { gm:true } */
export function themeParseHexInput(raw){
  const v = String(raw == null ? '' : raw).trim().replace(/^#/, '').toUpperCase();
  if (!v) return { ok:false, reason:'请输入 3/6 位 Hex（不带 #）' };
  if (v === GM_SECRET) return { gm:true };
  if (!/^[0-9A-F]+$/.test(v)) return { ok:false, reason:'只能输入 0-9 A-F' };
  if (v.length === 3) return { ok:true, hex:'#' + v[0]+v[0]+v[1]+v[1]+v[2]+v[2] };
  if (v.length === 6) return { ok:true, hex:'#' + v };
  return { ok:false, reason:'长度必须是 3 或 6 位' };
}
export function themeSetHex(hex){
  THEME.customHex = hex;
  themeSave();
  themeApply();
  themeSyncUI();
}
export function themeReset(){

  THEME.style = 'material';
  THEME.color = 108;
  THEME.customHex = null;
  themeSave();
  themeApply();
}
export function themeOpenPanel(){
  const p = document.getElementById('themePanel');
  if (p) p.classList.remove('hidden');
  themeRenderGrid();
  themeSyncUI();
}
export function themeClosePanel(){
  const p = document.getElementById('themePanel');
  if (p) p.classList.add('hidden');
}
export function themeRenderGrid(){
  const g = document.getElementById('themeGrid');
  if (!g) return;
  const pal = themePalette();
  let html = '';
  for (let i = 0; i < pal.length; i++){
    html += '<button class="tsw' + (i === THEME.color ? ' sel' : '') +
            '" data-ti="' + i + '" style="background:' + pal[i].hex + '" title="' +
            pal[i].hex.toUpperCase() + '"></button>';
  }
  g.innerHTML = html;
}
export function themeSyncUI(){
  const st = document.getElementById('themeStyles');
  if (st){
    const bs = st.querySelectorAll('.tsty');
    for (let i = 0; i < bs.length; i++){
      bs[i].classList.toggle('on', bs[i].getAttribute('data-ts') === THEME.style);
    }
  }
  const g = document.getElementById('themeGrid');
  if (g){
    const sw = g.querySelectorAll('.tsw');
    for (let j = 0; j < sw.length; j++){
      sw[j].classList.toggle('sel', parseInt(sw[j].getAttribute('data-ti'), 10) === THEME.color);
    }
  }
  const pv = document.getElementById('themePreview');
  if (pv) pv.style.background = themeColorHex();
  const hx = document.getElementById('themeColorHex');
  if (hx) hx.textContent = themeColorHex().toUpperCase();
  const nm = document.getElementById('themeNowName');
  if (nm) nm.textContent = themeStyleName() + ' · ' + themeColorHex().toUpperCase();
}

/* ---------- 绑定面板交互 ---------- */
export function themeBind(){
  const open = document.getElementById('themeBtn');
  if (open) open.addEventListener('click', e => {
    if (e && e.stopPropagation) e.stopPropagation();
    themeOpenPanel();
  });
  const cl = document.getElementById('themeClose');
  if (cl) cl.addEventListener('click', themeClosePanel);
  const rs = document.getElementById('themeReset');
  if (rs) rs.addEventListener('click', () => { themeReset(); });
  const st = document.getElementById('themeStyles');
  if (st){
    const bs = st.querySelectorAll('.tsty');
    for (let i = 0; i < bs.length; i++){
      (b => b.addEventListener('click', () => themeSetStyle(b.getAttribute('data-ts'))))(bs[i]);
    }
  }
  const g = document.getElementById('themeGrid');
  if (g) g.addEventListener('click', e => {
    let t = e.target || e.srcElement;
    while (t && t !== g){
      if (t.getAttribute && t.getAttribute('data-ti') !== null && t.getAttribute('data-ti') !== ''){
        themeSetColor(t.getAttribute('data-ti'));
        return;
      }
      t = t.parentNode;
    }
  });
  /* 点面板外面不收，避免误触；用 ✕ / 点主题按钮切换 */
  const btn = document.getElementById('themeBtn');
  if (btn){
    btn.addEventListener('click', e => {
      if (e && e.stopPropagation) e.stopPropagation();
    });
  }
  /* 手动 Hex 调色 + GM 暗号 */
  try { themeBindHexInput(); } catch (e) {}
  themeSyncUI();
}

/* ---------- 手动 Hex 输入 与 GM 暗号 ----------
   输入 ZYN6767 → 调 gmOpen()（由 main.js 通过 themeSetGmHook 注入）
   其余非 Hex 值一律报错不应用。
 */
let _gmOpenHook = null;
export function themeSetGmHook(fn){ _gmOpenHook = fn; }
export function themeBindHexInput(){
  const inp = document.getElementById('themeHexIn');
  const btn = document.getElementById('themeHexApply');
  const msg = document.getElementById('themeHexMsg');
  if (!inp || !btn || inp.__hexBound) return;
  inp.__hexBound = true;
  const say = (txt, ok) => {
    if (!msg) return;
    msg.textContent = txt || '';
    msg.className = 'tpHexMsg' + (ok ? ' ok' : '');
  };
  const apply = () => {
    const raw = inp.value;
    const r = themeParseHexInput(raw);
    if (r.gm){
      /* 暗号：触发 GM 菜单 */
      inp.value = '';
      say('', false);
      if (typeof _gmOpenHook === 'function') _gmOpenHook();
      else if (typeof window !== 'undefined' && window.__gmOpen) window.__gmOpen();
      return;
    }
    if (!r.ok){ say(r.reason || '输入不合法', false); return; }
    themeSetHex(r.hex);
    say('已应用 ' + r.hex.toUpperCase(), true);
  };
  btn.addEventListener('click', apply);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); apply(); } });
  inp.addEventListener('input', () => { say('', false); });
}
