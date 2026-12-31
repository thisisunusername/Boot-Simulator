/* =========================================================
   drag.js — 全局面板 / 可拖控件拖动
   目标：所有按钮 / 可关闭面板都能拖着走（需求）。
   做法：
     · 给面板元素挂 pointerdown；按下后先不进入拖动态。
     · 移动到超过 6px 且方向允许，才真开始拖（改 left/top）。
     · 如果只是短按（没移动）→ 保持原行为（按钮 click / 内部点击）。
     · 一旦进入拖动，立即挂一个 capture 的 click 监听，吞掉这次 click
       （免得拖完又触发按钮）。
     · 按钮也作为可拖把手：按钮上按住拖也走同一套逻辑（阈值判定后可拖）。
     · input/select/textarea 内部仍保留原生行为（选字 / 滑块）。
   ========================================================= */
export function enablePanelDrag(el, opts){
  if (!el || el.__dragBound) return;
  el.__dragBound = true;
  opts = opts || {};
  let pending = false, active = false;
  let sx = 0, sy = 0, ox = 0, oy = 0;
  let moved = false;
  const TH = 6;                      /* 拖动阈值 px */

  function onDown(e){
    /* 仅左键 / 触摸 */
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    /* 输入类控件不拖（选字 / 光标） */
    const tn = (e.target && e.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT|OPTION/.test(tn)) return;
    pending = true; active = false; moved = false;
    sx = e.clientX; sy = e.clientY;
    const r = el.getBoundingClientRect();
    ox = r.left; oy = r.top;
    /* 固定定位 */
    el.style.left = r.left + 'px';
    el.style.top  = r.top  + 'px';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    if (el.style.transform) el.style.transform = 'none';
    el.style.position = 'fixed';
    el.classList.add('drag-ready');
    if (e.pointerId !== undefined && el.setPointerCapture){
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    }
  }
  function onMove(e){
    if (!pending) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!active){
      if (Math.abs(dx) < TH && Math.abs(dy) < TH) return;   /* 未超阈值：不拖 */
      active = true; moved = true;
      el.classList.add('dragging');
      el.style.zIndex = (parseInt(el.style.zIndex, 10) || 0) + 20 || 96;
    }
    let nx = ox + dx, ny = oy + dy;
    const vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    nx = Math.max(-el.offsetWidth + 60, Math.min(vw - 60, nx));
    ny = Math.max(0, Math.min(vh - 40, ny));
    el.style.left = nx + 'px';
    el.style.top  = ny + 'px';
  }
  function onUp(e){
    if (!pending && !active) return;
    pending = false;
    el.classList.remove('drag-ready');
    if (active){
      active = false;
      el.classList.remove('dragging');
      /* 吞掉这一次 click（避免拖完误触按钮） */
      const swallow = ev => { ev.stopPropagation(); ev.preventDefault(); };
      el.addEventListener('click', swallow, true);
      setTimeout(() => el.removeEventListener('click', swallow, true), 160);
    }
  }
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
}

/* 在 body 上做事件委托：以后新增的面板只要带 data-drag 即可拖 */
let _delegated = false;
export function enableDelegatedDrag(){
  if (_delegated) return;
  _delegated = true;
  const SEL = '#themePanel, #hintPanel, #pmicPanel, #winBox, #modalBox,\n               #faultBar, #gmPanel, #gmBall, #completion';
  document.addEventListener('pointerdown', e => {
    const t = e.target && e.target.closest ? e.target.closest(SEL) : null;
    if (!t) return;
    enablePanelDrag(t);
  }, true);
}

export function enableAllPanelDrags(){
  const sel = ['#themePanel', '#hintPanel', '#pmicPanel', '#winBox', '#modalBox',
               '#faultBar', '#gmPanel'];
  for (const s of sel){
    const el = document.querySelector(s);
    if (el) enablePanelDrag(el);
  }
  /* 以后新增的面板也能用 */
  enableDelegatedDrag();
}
