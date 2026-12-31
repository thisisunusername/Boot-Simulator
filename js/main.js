/* =========================================================
   main.js — 装配层：UI 绑定 / PMIC 拖拽 / 启动命令行 /
             提示灯泡 / 电源键 / 通关面板
   ========================================================= */
import * as S from './state.js';
import * as T from './terminal.js';
import * as SCR from './screen.js';
import { initThree, setViewFace, setPowerLight, pulsePowerButton, pickScreenPixel, pick3D, projectPartToCanvas, VIEW } from './model.js';
import { setCallbacks, powerRail, setPhase, allPowered, CMDS } from './commands.js';
import * as C2 from './commands2.js';
import { getHints, allHintPages } from './hints.js';
import * as TM from './theme.js';
import * as SCORE from './scores.js';
import * as FLT from './faults.js';
import * as GM  from './gm.js';
import { enableAllPanelDrags } from './drag.js';


/* =========================================================
   main.js — 装配层：UI 绑定 / PMIC 拖拽 / 启动命令行 /
             提示灯泡 / 电源键 / 通关面板
   ========================================================= */
const { execCommand, completionCandidates } = C2;
const G = S.G;
export const ThemeUI = TM;
const $ = id => document.getElementById(id);

/* =========================================================
   启动
   ========================================================= */
window.addEventListener('load', boot);
if (document.readyState === 'complete') setTimeout(boot, 0);

let _booted = false;
function boot(){
  if (_booted) return;
  _booted = true;

  // 主题：先读存档并应用（默认 Material 3）
  try { TM.themeLoad(); TM.themeApply(); TM.themeBind(); }
  catch (e) { console.error('[theme] 初始化失败', e); }

  // 先绑 UI：即使 3D 初始化失败，按钮也要能点
  bindUI();
  try { initThree($('cv')); }
  catch (e) { console.error('[initThree] 失败', e); showFatal('3D 初始化失败：' + e.message); }

  setCallbacks({
    toast, goPhase: onPhaseChange, refresh: refreshAll,
    powerPanel: openPmic, grubEditor: openGrubEditor,
    win: showWin, openModal
  });

  /* ---- 主界面：先选难度，再开局 ---- */
  try { bindStartScreen(); } catch (e) { console.error('[startScreen]', e); }

  S.resetGame();
  SCR.setScreenMode('off');
  drawScreenOff();
  refreshAll();
  /* GM 调试菜单 + 通用面板拖拽 */
  try { bindGM(); } catch (e) { console.error('[gm]', e); }
  try { enableAllPanelDrags(); } catch (e) { console.error('[drag]', e); }
  /* printIntro() 推迟到玩家选完模式后（见 startGame） */
}

/* =========================================================
   主界面：模式选择（Normal / Hard）
   ========================================================= */
let _gameStarted = false;
function bindStartScreen(){
  const rs = $('startScreen');
  if (!rs){ startGame('normal'); return; }
  rs.querySelectorAll('.ss-mode').forEach(btn => {
    btn.addEventListener('click', () => startGame(btn.dataset.mode || 'normal'));
  });
  const th = $('ssTheme');
  if (th) th.addEventListener('click', () => {
    try { TM.themeOpenPanel(); } catch (e) {}
  });
}

/* 选择模式 → 收掉主界面 → 正式开局 */
function startGame(mode){
  if (_gameStarted) return;
  _gameStarted = true;

  FLT.setMode(mode);
  FLT.resetFaults();

  const rs = $('startScreen');
  if (rs){ rs.classList.add('ss-hide'); setTimeout(() => rs.remove(), 220); }

  printIntro();
  if (FLT.isHard()){
    T.print('', 'dim');
    T.print('🔥 <b>Hard 模式</b>：设备随时可能出故障（PMIC 烧毁 / 缺轨 / AVB 校验失败 / ' +
            '/data 解密失败 / zygote 崩溃 / bootloop …）', 'err');
    T.print('   中招后按提示修复，修不好的话只能点「重新开始」。', 'dim');
    toast('🔥 Hard 模式已开始', 'bad');
  } else {
    toast('🟢 Normal 模式已开始', 'good');
  }
  refreshAll();
}

/* 3D 挂了也给用户一个明确提示（并且不影响命令行走完流程） */
function showFatal(msg){
  const t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.className = 'show bad';
  setTimeout(() => { t.className = ''; }, 4000);
}

/* 初始：屏幕关闭，手机是黑的 */
function drawScreenOff(){
  SCR.setScreenMode('off');
}

/* 主循环：渲染屏幕 + 更新计时器 */
let lastT = performance.now();
let _lastClockStr = '';
function frame(){
  const now = performance.now();
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  SCR.renderScreenFrame(dt);

  // 顶部计时器：从按下电源键开始算（只在秒数变化时改 DOM）
  const clockEl = $('clock');
  if (clockEl && G.t0){
    const s = Math.max(0, Math.floor((now - G.t0) / 1000));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    const str = s >= 3600 ? `${Math.floor(s/3600)}:${mm.slice(-2)}:${ss}` : `${mm}:${ss}`;
    if (str !== _lastClockStr){ _lastClockStr = str; clockEl.textContent = str; }
  }

  // 启动动画进度随阶段推进
  if (G.phase >= 4 && G.phase <= 7) {
    SCR.setBootProgress(Math.min(1, bootAnimProgress()));
  }
  try { GM.gmFrame(dt); } catch (e) {}
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* =========================================================
   GM 调试菜单绑定
   ========================================================= */
function bindGM(){
  const cl = $('gmClose');
  if (cl) cl.addEventListener('click', () => GM.gmClose());
  /* GM 悬浮球：点一下展开面板 */
  const ball = $('gmBall');
  if (ball) ball.addEventListener('click', e => {
    e.stopPropagation && e.stopPropagation();
    GM.gmExpand();
  });
  /* 主题 Hex 输入里的暗号 → 打开 GM */
  try { TM.themeSetGmHook(() => GM.gmOpen()); } catch (e) {}
  /* console 里也能开 */
  try { window.__gmOpen = () => GM.gmOpen(); } catch (e) {}
  try { window.__setPowerLight = setPowerLight; } catch (e) {}
  /* 拖动后再次绑定（因为 gmPanel 是动态渲染） */
  try { enableAllPanelDrags(); } catch (e) {}
}
window.ThemeUI = ThemeUI;

function bootAnimProgress(){
  // 阶段 4-7 之间，按内部子进度粗略换算
  const p = S.progressPct() / 100;
  return Math.max(0.05, Math.min(1, p));
}

function printIntro(){
  T.print('╔══════════════════════════════════════╗', 'dim');
  T.print('║   Android Boot Simulator  v1.0       ║', 'dim');
  T.print('║   手动开机 · Three.js 建模手机        ║', 'dim');
  T.print('╚══════════════════════════════════════╝', 'dim');
  T.print('');
  T.print('这是一台<b>没有后盖</b>的手机：可以拖动旋转查看屏幕面和主板面。', 'info');
  T.print('按提示一步步手动完成从 PMIC 上电到解锁进桌面的全过程。', 'info');
  T.print('');
  T.print('👉 第一步：<b>长按右下角的 ⏻ 电源键 1 秒</b>。', 'ok');
  T.print('（任何阶段都能点右上角 💡 翻开提示）', 'dim');
}

/* =========================================================
   UI 绑定
   ========================================================= */
function bindUI(){
  const on = (id, ev, fn, opts) => {
    const el = $(id);
    if (!el) { console.warn('[bindUI] 缺少元素', id); return false; }
    el.addEventListener(ev, fn, opts);
    return true;
  };
  const click = (id, fn) => on(id, 'click', fn);

  /* ---- 电源键：最重要，单独先绑，并用 click + pointerdown 双保险 ---- */
  try {
    const pwr = $('pwrKey');
    if (pwr){
      pwr.style.touchAction = 'manipulation';     // 抵消 body 的 touch-action:none
      pwr.onclick = onPowerKey;
      pwr.addEventListener('pointerdown', e => { e.preventDefault(); onPowerKey(); });
      pwr.addEventListener('touchend', e => { e.preventDefault(); onPowerKey(); }, { passive:false });
    }
  } catch (e) { console.error('[bindUI] pwrKey', e); }

  /* ---- 视角按钮 ---- */
  try {
    click('btnFront', () => { setViewFace('front'); markViewBtn('btnFront'); });
    click('btnBack',  () => { setViewFace('back');  markViewBtn('btnBack'); });
    click('btnReset', () => { setViewFace('front'); markViewBtn('btnFront'); });
  } catch (e) { console.error('[bindUI] viewbar', e); }

  /* ---- 终端输入 ---- */
  try {
    const inp = $('cmdInput');
    if (inp){
      inp.addEventListener('keydown', onInputKey);
      inp.addEventListener('input', onInputChange);
      inp.addEventListener('blur', () => setTimeout(() => T.hideCompletion && T.hideCompletion(), 120));
    }
  } catch (e) { console.error('[bindUI] input', e); }

  /* ---- 工具按钮 ---- */
  try {
    click('btnCmds', openCmdList);
    click('btnLog', openBootLog);
    click('btnScores', openScoresBoard);
    click('btnResetAll', () => location.reload());
  } catch (e) { console.error('[bindUI] tools', e); }

  /* ---- 提示灯泡 ---- */
  try {
    click('hintBulb', toggleHintPanel);
    click('hintClose', () => $('hintPanel') && $('hintPanel').classList.remove('open'));
    click('hintPrev', () => moveHint(-1));
    click('hintNext', () => moveHint(1));
  } catch (e) { console.error('[bindUI] hints', e); }

  /* ---- modal / 面板 / 通关 ---- */
  try {
    click('modalClose', closeModal);
    on('modal', 'click', e => { if (e.target.id === 'modal') closeModal(); });
    click('ppClose', () => {
      const p = $('pmicPanel'); if (p) p.classList.add('hidden');
      const k = $('pwrKey'); if (k) k.classList.remove('armed');
      closeRailPicker();
      hideDropSlots();
    });
    click('pkCancel', () => { closeRailPicker(); renderPmicRails(); });
    click('winClose', () => { const w = $('winPanel'); if (w) w.classList.add('hidden'); });
    click('winAgain', () => location.reload());
  } catch (e) { console.error('[bindUI] panels', e); }

  /* ---- 键盘 Esc ---- */
  try {
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape'){ closeModal(); T.hideCompletion(); }
    });
  } catch (e) {}

  /* ---- 3D 屏幕点击（锁屏键盘）----
     ⚠ 移动端 touchend 之后浏览器还会合成一次 click，
       如果把两个都绑上，同一个按键会被记两次（123456 变成 112233）。
     所以：有触摸设备时只走 touchend（并 preventDefault 掉合成 click），
           没有触摸设备时才用 click。 */
  try {
    const cv = $('cv');
    if (cv){
      const hasTouch = ('ontouchstart' in window) || (navigator && navigator.maxTouchPoints > 0);
      if (hasTouch){
        cv.addEventListener('touchend', e => {
          if (e.changedTouches && e.changedTouches[0]){
            e.preventDefault();             // 阻止后续合成 click
            _lastTouchEndAt = performance.now();
            onCanvasClick(e.changedTouches[0]);
          }
        }, { passive:false });
        // 某些浏览器 preventDefault 也拦不住合成的 click，用标记兜底
        cv.addEventListener('click', e => {
          if (performance.now() - _lastTouchEndAt < 80) return;  // 刚处理过 touchend，忽略
          onCanvasClick(e);
        });
      } else {
        cv.addEventListener('click', onCanvasClick);
      }
    }
  } catch (e) {}
}

/* 记录最后一次 touchend 的时间，给上面「合成 click」兜底用 */
let _lastTouchEndAt = 0;

/* 兜底去重：如果拖拽/触摸事件被某些浏览器再合成一次 click，
   同一位置 120ms 内的重复触发视为同一次，直接丢掉。
   （触摸分支已用 preventDefault + _lastTouchEndAt 挡掉合成 click，
     这里只是最后一道保险；阈值不能太大，否则小屏上按相邻键会被误判） */
let _lastPointerAt = { x:0, y:0, t:0 };
function isDuplicatePointer(px, py){
  const now = performance.now();
  if (Math.hypot(px - _lastPointerAt.x, py - _lastPointerAt.y) < 18 &&
      now - _lastPointerAt.t < 120){
    _lastPointerAt.t = now;   // 继续吞掉后面可能还有的第三次
    return true;
  }
  _lastPointerAt = { x: px, y: py, t: now };
  return false;
}

let touchUnlockDigits = '';
function onCanvasClick(ev){
  // 若刚刚发生过明显拖动，忽略这次点击
  if ((window.__dragMoved || 0) > 8) { window.__dragMoved = 0; return; }

  const px = typeof ev.clientX === 'number' ? ev.clientX : ev.pageX;
  const py = typeof ev.clientY === 'number' ? ev.clientY : ev.pageY;

  // 去重：touchend 之后浏览器会再合成一次 click，同一位置 220ms 内只算一次
  if (isDuplicatePointer(px, py)) return;

  /* ---- 先看有没有点到 3D 手机侧面的实体按键 ---- */
  const picked = pick3D(px, py);
  if (picked === 'powerBtn'){
    onPowerKey();             // 3D 侧边电源键 = 开机
    return;
  }
  if (picked === 'volBtn'){
    toast('音量键（模拟里没有功能）', '');
    return;
  }

  /* ---- 以下只在锁屏时处理屏幕键盘 ---- */
  if (G.phase < 8) return;
  if (G.unlocked) return;
  const hit = pickScreenPixel(px, py);
  if (!hit) return;
  const key = SCR.lockKeyAt(hit.x, hit.y);
  if (!key) return;
  if (key === '1' || key === '2' || key === '3' || key === '4' || key === '5' ||
      key === '6' || key === '7' || key === '8' || key === '9' || key === '0'){
    touchUnlockDigits += key;
    if (touchUnlockDigits.length > 6) touchUnlockDigits = touchUnlockDigits.slice(-6);
    SCR.setUnlockDigits(touchUnlockDigits);
    if (touchUnlockDigits.length === 6){
      if (touchUnlockDigits === '123456'){
        touchUnlockDigits = '';
        SCR.setUnlockDigits('');
        execCommand('unlock 123456');
      } else {
        toast('密码错误，重新输入', 'bad');
        touchUnlockDigits = '';
        SCR.setUnlockDigits('');
      }
    }
  }
}

let viewBtnActive = 'btnFront';
function markViewBtn(id){
  ['btnFront','btnBack'].forEach(b => $(b).classList.toggle('on', b === id));
  viewBtnActive = id;
  try { window.__viewFace = (id === 'btnBack') ? 'back' : 'front'; } catch (e) {}
}

/* =========================================================
   电源键（按住 1 秒 = 开机）
   ========================================================= */
let pwrDownAt = 0;
let pwrTimer = null;

let pwrBusy = false;
function onPowerKey(){
  if (pwrBusy) return;                      // pointerdown + click 双触发去重
  if (!_gameStarted){                        // 主界面还没选模式
    toast('先在上方选一个难度', 'bad');
    return;
  }
  if (G.phase >= 0) {
    toast('已开机，无需重复按电源键', '');
    return;
  }
  pwrBusy = true;
  setTimeout(() => { pwrBusy = false; }, 800);
  // 模拟长按
  pulsePowerButton();
  if (pwrTimer) clearTimeout(pwrTimer);
  T.print('PMIC/EC: 检测到电源键按下（信号电平变化）', 'info');
  T.print('PMIC/EC: 消抖 30ms ... 确认是一次真正的开机', 'info');
  pwrTimer = setTimeout(() => {
    G.started = true;
    G.t0 = performance.now();
    setPhase(0);
    T.print('⚡ PMIC 上电序列开始', 'ok');
    T.print('CPU 保持在 Reset（复位）状态，直到复位释放', 'dim');
    T.print('→ 打开 PMIC 供电面板：把电源轨拖到对应部件上供电', 'dim');
    $('pwrKey').disabled = true;
    $('pwrKey').classList.remove('armed');
    openPmic();
  }, 700);
}

/* =========================================================
   PMIC 供电面板 + 拖拽
   ========================================================= */
function openPmic(show=true){
  if (G.phase < 0){
    toast('先长按电源键 ⏻ 开机', 'bad');
    return;
  }
  $('pmicPanel').classList.toggle('hidden', !show);
  if (show) renderPmicRails();
}

function renderPmicRails(){
  const box = $('ppRails');
  box.innerHTML = '';
  for (const p of S.POWER_PARTS){
    const done = !!G.powered[p.id];
    const d = document.createElement('div');
    d.className = 'rail' + (done ? ' done' : '');
    d.dataset.id = p.id;
    d.innerHTML = `<span class="dot"></span>
      <span class="nm">${p.rail}</span>
      <span class="vv">${p.v}</span>
      <span class="tg">${p.label}</span>`;
    if (!done) makeRailDraggable(d, p.id);
    box.appendChild(d);
  }
}

/* 拖拽：pointer 事件 + 悬浮到 dropSlot 上
   同时也支持「点选」：pointerdown 后几乎没移动 → 视为点击 → 打开部件选择框 */
let draggingRail = null;
let dragGhost = null;
let railDownAt = null;      // {x, y}
let railMoved = 0;

function makeRailDraggable(el, partId){
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    draggingRail = partId;
    railDownAt = { x: e.clientX, y: e.clientY };
    railMoved = 0;
    el.classList.add('sel');

    // 先不创建 ghost，等真的移动了再创建（否则点击时闪一下）
    document.addEventListener('pointermove', onRailMove);
    document.addEventListener('pointerup', onRailUp);
    document.addEventListener('pointercancel', onRailUp);
  });
}

/* 判断这次 pointer 是否算「点击」（几乎没移动） */
function railIsTap(e){
  if (!railDownAt) return false;
  const d = Math.hypot(e.clientX - railDownAt.x, e.clientY - railDownAt.y);
  return d < 8 && railMoved < 8;
}

function onRailMove(e){
  if (railDownAt){
    railMoved = Math.max(railMoved,
      Math.hypot(e.clientX - railDownAt.x, e.clientY - railDownAt.y));
  }

  // 还没拖出阈值 → 当成点击处理，不建 ghost / 不显示落点
  if (railMoved < 8) return;

  if (!dragGhost && draggingRail){
    const el = document.querySelector(`.rail[data-id="${draggingRail}"]`);
    if (el){
      dragGhost = el.cloneNode(true);
      dragGhost.style.cssText = `position:fixed;z-index:200;pointer-events:none;opacity:.85;
        width:200px;left:${e.clientX-40}px;top:${e.clientY-14}px;transform:scale(.95)`;
      dragGhost.classList.remove('sel');
      document.body.appendChild(dragGhost);
    }
    showDropSlots();
  }

  if (dragGhost){
    dragGhost.style.left = (e.clientX - 60) + 'px';
    dragGhost.style.top  = (e.clientY - 14) + 'px';
  }
  // hover 检测
  const slots = document.querySelectorAll('.dropSlot');
  slots.forEach(s => {
    const r = s.getBoundingClientRect();
    const hit = e.clientX >= r.left && e.clientX <= r.right &&
                e.clientY >= r.top && e.clientY <= r.bottom;
    s.classList.toggle('hover', hit && !s.classList.contains('done'));
  });
}

function onRailUp(e){
  document.removeEventListener('pointermove', onRailMove);
  document.removeEventListener('pointerup', onRailUp);
  document.removeEventListener('pointercancel', onRailUp);

  const wasTap = railIsTap(e);
  const railId = draggingRail;

  // —— 分支 1：几乎没动 —— 当成「点击」→ 打开部件选择框 ——
  if (wasTap && railId){
    const el = document.querySelector(`.rail[data-id="${railId}"]`);
    if (el) el.classList.remove('sel');
    if (dragGhost){ dragGhost.remove(); dragGhost = null; }
    hideDropSlots();
    openRailPicker(railId);
    draggingRail = null; railDownAt = null; railMoved = 0;
    return;
  }

  // —— 分支 2：拖放 ——
  const slots = document.querySelectorAll('.dropSlot');
  let target = null;
  slots.forEach(s => {
    const r = s.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right &&
        e.clientY >= r.top && e.clientY <= r.bottom) target = s;
  });

  if (dragGhost){ dragGhost.remove(); dragGhost = null; }

  if (target && railId){
    dropPower(railId, target);
  } else if (railId){
    toast('没拖到部件上（也可以直接点一下电源轨来选）', '');
  }

  document.querySelectorAll('.dropSlot').forEach(s => s.classList.remove('hover'));
  const el = document.querySelector(`.rail[data-id="${railId}"]`);
  if (el) el.classList.remove('sel');
  draggingRail = null; railDownAt = null; railMoved = 0;
}

/* 显示 dropSlot（覆盖层，屏幕坐标来自 3D） */
function showDropSlots(){
  hideDropSlots();
  // 需要先切到主板面才能看到部件
  if (viewBtnActive !== 'btnBack'){
    setViewFace('back'); markViewBtn('btnBack');
  }
  const layer = document.createElement('div');
  layer.id = 'dropLayer';
  layer.innerHTML = '';
  for (const p of S.POWER_PARTS){
    const done = !!G.powered[p.id];
    const s = document.createElement('div');
    s.className = 'dropSlot' + (done ? ' done' : '');
    s.dataset.id = p.id;
    s.textContent = p.label;
    s.addEventListener('click', () => {
      if (s.classList.contains('done')) return;
      dropPower(p.id, s);
    });
    layer.appendChild(s);
  }
  document.getElementById('stage').appendChild(layer);
  positionDropSlots();

  // 每帧重定位（3D 可能旋转）
  if (dropPosRaf) cancelAnimationFrame(dropPosRaf);
  const loop = () => {
    if (!document.getElementById('dropLayer')) { dropPosRaf = 0; return; }
    positionDropSlots();
    dropPosRaf = requestAnimationFrame(loop);
  };
  dropPosRaf = requestAnimationFrame(loop);
}
let dropPosRaf = 0;

function hideDropSlots(){
  const l = document.getElementById('dropLayer');
  if (l) l.remove();
}

/* 把 3D 部件位置投影到 #stage 内的坐标 */
function positionDropSlots(){
  const layer = document.getElementById('dropLayer');
  if (!layer) return;
  const stage = $('stage');
  const cv = $('cv');
  if (!stage || !cv) return;
  const sRect = stage.getBoundingClientRect();
  const cRect = cv.getBoundingClientRect();
  // canvas 在 stage 里的偏移（一般 0，但保险）
  const offX = cRect.left - sRect.left;
  const offY = cRect.top - sRect.top;

  const slots = layer.querySelectorAll('.dropSlot');
  slots.forEach(s => {
    const pos = projectPartToCanvas(s.dataset.id);
    if (!pos){ s.style.display = 'none'; return; }
    s.style.display = 'flex';
    s.style.left = (offX + pos.x) + 'px';
    s.style.top  = (offY + pos.y) + 'px';
  });
}

/* 兼容旧接口：projectPart 名字保留，直接转发 */
function projectPart(partId){ return projectPartToCanvas(partId); }

/* =========================================================
   点选式供电：点一下电源轨 → 在面板下方列出 8 个部件，点一个就给那个部件供电
   每个电源轨都对应一个小部件（rail 是这条轨的名字，部件是它供给的目标）
   ========================================================= */
let pickerRailId = null;

function openRailPicker(railId){
  const rail = S.POWER_PARTS.find(p => p.id === railId);
  if (!rail) return;
  pickerRailId = railId;

  const box = $('ppPicker');
  const grid = $('pkGrid');
  const nm = $('pkRailName');
  if (!box || !grid) return;

  if (nm) nm.textContent = `${rail.rail} (${rail.v})`;
  grid.innerHTML = '';

  // 列出 8 个部件：本 rail 对应的那个是「推荐」，其余作为可选（供用户按顺序选）
  for (const p of S.POWER_PARTS){
    const done = !!G.powered[p.id];
    const it = document.createElement('button');
    it.type = 'button';
    const isTarget = p.id === railId;
    it.className = 'pkItem' + (done ? ' ok' : '') + (!done && !isTarget ? ' no' : '');
    it.innerHTML = `<span class="pkDot"></span>
      <span class="pkL">${p.label}</span>
      <span class="pkR">${p.rail}</span>`;
    // 已有供电的不可再点
    if (!done){
      it.addEventListener('click', () => {
        if (done) return;
        onPickerPick(p.id);
      });
    }
    grid.appendChild(it);
  }

  box.classList.remove('hidden');
}

function closeRailPicker(){
  pickerRailId = null;
  const box = $('ppPicker');
  if (box) box.classList.add('hidden');
}

/* 用户在选择框里点了某个部件 */
function onPickerPick(partId){
  const ok = powerRail(partId);
  if (ok){
    T.print(`✔ 已给 ${partId} 供电`, 'ok');
  }
  // 全部供上后自动收掉选择框
  if (S.POWER_PARTS.every(p => G.powered[p.id])){
    closeRailPicker();
    renderPmicRails();
    return;
  }
  // 刷新面板：rail 列表、选择框
  renderPmicRails();
  if (pickerRailId) openRailPicker(pickerRailId); else closeRailPicker();
}

function dropPower(partId, slotEl){
  const ok = powerRail(partId);
  if (ok){
    const L = document.getElementById('dropLayer');
    if (L) L.querySelectorAll(`.dropSlot[data-id="${partId}"]`).forEach(s => {
      s.classList.add('done'); s.textContent = '已供电 ✓';
    });
  }
}

/* 部件灯由 updatePowerLights() 每帧同步（使用静态 import 的 VIEW） */

/* =========================================================
   启动命令行
   ========================================================= */
const GRUB_FIELDS = [
  { key:'kernel',    label:'linux',     ph:'kernel',
    hint:'内核镜像路径' },
  { key:'dtb',       label:'dtb',       ph:'/boot/dtb/qcom/sm8650.dtb',
    hint:'设备树' },
  { key:'initramfs', label:'initrd',    ph:'/init_boot/initramfs.cpio.gz',
    hint:'initramfs / ramdisk' },
  { key:'cmdline',   label:'cmdline',   ph:'console=ttyMSM0,115200n8 androidboot.hardware=qcom init=/init',
    hint:'内核命令行' }
];

function openGrubEditor(force){
  if (G.phase < 2){
    toast('还没到 Bootloader 阶段', 'bad'); return;
  }
  if (!G.bl.avb){ toast('先 avb_verify 校验通过', 'bad'); return; }
  const body = document.createElement('div');
  body.innerHTML = `
    <div style="font-family:ui-monospace,monospace;font-size:11.5px;line-height:1.9;color:#8fd0ff">
      <div style="color:#5a7a98;margin-bottom:6px">启动命令行 — 逐行填写后点「启动」</div>
    </div>`;
  const form = document.createElement('div');
  form.style.cssText = 'font-family:ui-monospace,monospace;font-size:11.5px;margin-top:6px';

  for (const f of GRUB_FIELDS){
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:6px;align-items:center;margin:7px 0';
    const lab = document.createElement('span');
    lab.textContent = f.label + ' ';
    lab.style.cssText = 'color:#ffb86c;width:72px;flex:0 0 auto;text-align:right';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.value = GRUB_FIELDS[_grubIdx(f.key)] ? '' : '';
    inp.value = G['__grub_' + f.key] || '';
    inp.placeholder = f.ph;
    inp.style.cssText = 'flex:1;min-width:0;background:#0a1420;border:1px solid rgba(90,150,220,.4);' +
      'border-radius:6px;padding:5px 7px;color:#dff1ff;font-family:ui-monospace,monospace;font-size:11.5px;outline:none';
    inp.oninput = () => { G['__grub_' + f.key] = inp.value.trim(); };
    inp.dataset.key = f.key;
    row.appendChild(lab); row.appendChild(inp);
    form.appendChild(row);
    const tip = document.createElement('div');
    tip.textContent = '  ↳ ' + f.hint;
    tip.style.cssText = 'color:#4a6274;font-size:10px;margin:-4px 0 4px 78px';
    form.appendChild(tip);
  }

  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;gap:8px;margin-top:12px';
  const btnAuto = document.createElement('button');
  btnAuto.textContent = '自动填写';
  btnAuto.style.cssText = 'flex:1;padding:7px;border-radius:8px;border:1px solid rgba(90,150,220,.4);' +
    'background:rgba(30,50,75,.9);color:#b9d4ea;font-size:11.5px;cursor:pointer';
  const btnBoot = document.createElement('button');
  btnBoot.textContent = '▶ 启动 (linux …)';
  btnBoot.style.cssText = 'flex:1;padding:7px;border-radius:8px;border:1px solid rgba(80,220,140,.5);' +
    'background:rgba(20,60,40,.9);color:#4fe08a;font-size:11.5px;cursor:pointer;font-weight:700';

  btnAuto.onclick = () => {
    G['__grub_kernel'] = 'kernel';
    G['__grub_dtb'] = '/boot/dtb/qcom/sm8650.dtb';
    G['__grub_initramfs'] = '/init_boot/initramfs.cpio.gz';
    G['__grub_cmdline'] = 'console=ttyMSM0,115200n8 androidboot.hardware=qcom init=/init ' +
      'androidboot.verifiedbootstate=green androidboot.selinux=enforcing dm-verity=1';
    form.querySelectorAll('input').forEach(i => { i.value = G['__grub_' + i.dataset.key] || ''; });
    T.print('启动命令行: 已自动填入 kernel / dtb / initramfs / cmdline', 'info');
  };
  btnBoot.onclick = () => {
    // 校验 & 提交
    let ok = true;
    for (const f of GRUB_FIELDS){
      const v = (G['__grub_' + f.key] || '').trim();
      if (!v){ ok = false; T.print(`✗ 启动命令行: ${f.label} 还没填`, 'err'); }
    }
    if (!ok){ G.wrongCmds++; refreshAll(); return; }
    // 校验内容正确性
    const k = G['__grub_kernel'], d = G['__grub_dtb'];
    const ir = G['__grub_initramfs'], cl = G['__grub_cmdline'];
    if (!/kernel/i.test(k)) { T.print('✗ 启动命令行: kernel 路径不对（应为 kernel）', 'err'); G.wrongCmds++; refreshAll(); return; }
    if (!/\.dtb|dtbo/i.test(d)) { T.print('✗ 启动命令行: dtb 路径不对（应为 .dtb）', 'err'); G.wrongCmds++; refreshAll(); return; }
    if (!/initramfs|cpio|ramdisk/i.test(ir)) { T.print('✗ 启动命令行: initramfs 路径不对', 'err'); G.wrongCmds++; refreshAll(); return; }
    if (!/androidboot|init=/.test(cl)) { T.print('✗ 启动命令行: cmdline 缺少 androidboot.* 或 init= 参数', 'err'); G.wrongCmds++; refreshAll(); return; }

    G.bl.kernel = true; G.bl.dtb = true; G.bl.initramfs = true; G.bl.cmdline = true;
    T.print('启动命令行: linux  ' + k, 'cmd');
    T.print('启动命令行: dtb    ' + d, 'cmd');
    T.print('启动命令行: initrd ' + ir, 'cmd');
    T.print('启动命令行: cmdline ' + cl, 'cmd');
    closeModal();
    refreshAll();
    // 填好就直接启动 —— 不再需要用户手动再敲一次 boot
    execCommand('boot');
    refreshAll();
  };

  bar.appendChild(btnAuto); bar.appendChild(btnBoot);
  form.appendChild(bar);

  openModal('启动命令行', form, true);
}

function _grubIdx(key){ return GRUB_FIELDS.findIndex(f => f.key === key); }

/* =========================================================
   弹层 / toast
   ========================================================= */
function openModal(title, content, isNode){
  $('modalTitle').textContent = title;
  const b = $('modalBody');
  b.innerHTML = '';
  if (typeof content === 'string') b.innerHTML = content;
  else if (isNode && content) b.appendChild(content);
  $('modal').classList.remove('hidden');
}
function closeModal(){ $('modal').classList.add('hidden'); }

let toastTimer = null;
function toast(msg, kind){
  const t = $('toast');
  t.textContent = msg;
  t.className = 'show ' + (kind || '');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, 1900);
}

/* =========================================================
   命令输入处理 / 补全
   ========================================================= */
function onInputChange(){
  const v = T.getInput();
  if (!v){
    T.hideCompletion();
    return;
  }
  const cand = completionCandidates(v);
  if (cand.length && v.length >= 1){
    T.showCompletion(cand, pickCandidate);
    T.positionCompletionAtInput();
  } else {
    T.hideCompletion();
  }
}

function pickCandidate(item){
  T.setInput(item.cmd);
  T.hideCompletion();
  $('cmdInput').focus();
}

function onInputKey(e){
  if (e.key === 'Tab'){
    e.preventDefault();
    if (!T.completionOpen()){
      onInputChange();
    }
    T.navCompletion(1);
    return;
  }
  if (e.key === 'ArrowDown' && T.completionOpen()){
    e.preventDefault(); T.navCompletion(1); return;
  }
  if (e.key === 'ArrowUp' && T.completionOpen()){
    e.preventDefault(); T.navCompletion(-1); return;
  }
  if (e.key === 'Enter'){
    e.preventDefault();
    if (T.completionOpen() && T.navCompletion(0)){
      // 有选中项则采用
      const v = T.getInput();
      const cand = completionCandidates(v);
      // 若选中则直接替换
      const picked = T.pickCompletion(pickCandidate);
      if (picked) return;
    }
    const v = T.getInput().trim();
    if (!v) return;
    T.setInput('');
    T.hideCompletion();
    if (!_gameStarted){ toast('先选一个难度模式', 'bad'); return; }
    execCommand(v);
    return;
  }
  if (e.key === 'Escape'){ T.hideCompletion(); }
}

/* =========================================================
   refresh：同步 UI 状态
   ========================================================= */
function refreshAll(){
  // 阶段标签
  const ph = S.PHASES[Math.max(0, G.phase)] || S.PHASES[0];
  $('phaseLabel').textContent = G.phase < 0 ? '阶段 0 / PMIC 待机' : `阶段 ${ph.num} / ${ph.name}`;
  // 进度条
  $('progFill').style.width = Math.max(0, S.progressPct()) + '%';
  // 提示灯泡 badge
  const hints = getHints(Math.max(0, G.phase));
  $('hintBadge').textContent = String(hints.length);
  // 电源键
  const pwr = $('pwrKey');
  if (G.phase < 0) {
    pwr.classList.add('armed');
    pwr.disabled = false;
  } else {
    pwr.classList.remove('armed');
    pwr.disabled = true;
  }
  // PMIC 面板自动刷新
  if (!$('pmicPanel').classList.contains('hidden')) renderPmicRails();
  // 提示面板内容
  if ($('hintPanel').classList.contains('open')) renderHintPanel();
  // 屏幕进度
  // 部件灯亮
  updatePowerLights();
  // 阶段变化时自动弹出提示
  checkHintAutoPop();
  // 故障提示条
  renderFaultBar();
}

/* =========================================================
   故障提示条（#faultBar）
   ========================================================= */
let _fbBound = false;
function renderFaultBar(){
  const bar = $('faultBar');
  if (!bar) return;
  // 绑定「重来」按钮（只绑一次）
  if (!_fbBound){
    _fbBound = true;
    const again = $('fbAgain');
    if (again) again.addEventListener('click', () => { location.reload(); });
  }
  const f = FLT.activeFault();
  if (!f){
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  const t = $('fbTitle'), d = $('fbDetail'), fx = $('fbFix');
  if (t) t.textContent = '⚠ 故障：' + f.title;
  if (d) d.textContent = f.detail || '';
  if (fx){
    if (f.fix){
      fx.innerHTML = '修复：<code>' + f.fix + '</code> • ' + (f.fixTip || '');
    } else {
      fx.innerHTML = '<b style="color:var(--m3-error)">无法修复</b> • ' + (f.fixTip || '只能点「重来」重新开机');
    }
  }
}
function updatePowerLights(){
  try {
    for (const p of S.POWER_PARTS){
      setPowerLight(p.id, !!G.powered[p.id]);
    }
  } catch(e){}
}

/* 每帧：把 3D 屏幕内容刷新到 canvas（由 SCR.renderScreenFrame 完成） */

function onPhaseChange(n){
  markViewBtn(viewBtnActive);
  // 阶段进入时，自动切换提示
  hintPageIndex = 0;
  renderHintPanel();
  // 自动弹一次灯泡脉冲
  $('hintBulb').classList.add('pulse');
  setTimeout(() => $('hintBulb').classList.remove('pulse'), 2600);
}

/* =========================================================
   提示灯泡
   ========================================================= */
let hintPageIndex = 0;
let hintPanelOpen = false;

function toggleHintPanel(){
  const p = $('hintPanel');
  const open = !p.classList.contains('open');
  p.classList.toggle('open', open);
  hintPanelOpen = open;
  if (open){
    G.hintsUsed++;
    renderHintPanel();
    cb_refresh();
  }
}
function cb_refresh(){ refreshAll(); }

function renderHintPanel(){
  const phase = Math.max(0, G.phase);
  const hints = getHints(phase);
  if (hintPageIndex >= hints.length) hintPageIndex = 0;
  if (hintPageIndex < 0) hintPageIndex = hints.length - 1;
  $('hintPhase').textContent = `阶段 ${S.PHASES[phase].num} / ${S.PHASES[phase].name}`;
  $('hintBody').innerHTML = hints[hintPageIndex];
  $('hintIdx').textContent = `${hintPageIndex+1}/${hints.length}`;
  renderHintProgress(phase);
}

/* =========================================================
   提示面板底部：本阶段还剩哪些事没做（越详细越好）
   ========================================================= */
function renderHintProgress(phase){
  const el = $('hintProgress');
  if (!el) return;

  /* 每个阶段的「待做清单」：按当前 G 状态实时计算 */
  const items = [];
  const add = (ok, label) => items.push({ ok: !!ok, label });

  if (phase === 0){
    for (const p of S.POWER_PARTS) add(G.powered[p.id], p.label);
  } else if (phase === 1){
    add(G.bootrom.init, 'bootrom_init');
    add(G.bootrom.loaded, 'bootrom_load bl1');
    add(G.bootrom.verified, 'bootrom_verify');
    add(G.bootrom.tee, 'tee_init（可选）');
    add(G.bootrom.ok, 'bootrom_jump');
  } else if (phase === 2){
    add(G.bl.bl1, 'bl1_init');
    add(G.bl.bl2, 'bl2_dram');
    add(G.bl.bl3, 'bl3_display（出 logo）');
    add(G.bl.slot, 'slot_select _a');
    add(G.bl.avb, 'avb_verify');
    add(G.bl.kernel && G.bl.dtb && G.bl.initramfs && G.bl.cmdline, '填写 kernel/dtb/initramfs/cmdline');
    add(G.bl.cmdline, '点「启动」完成 boot');
  } else if (phase === 3){
    add(G.kernel.ok, 'kernel_boot');
    add(G.kernel.dtb, 'kernel_parse_dtb');
    add(G.kernel.proc, 'kernel_mount_pseudo');
    add(G.kernel.selinux, 'kernel_selinux_init');
    add(G.kernel.initramfs, 'kernel_mount_initramfs');
    add(G.kernel.execInit, 'exec_init');
  } else if (phase === 4){
    add(G.fs.super, 'super_setup');
    for (const m of ['/system','/vendor','/product','/system_ext','/odm','/metadata','/mnt/vendor/persist','/mnt/cache'])
      add(G.fs.mounted[m], 'mount ' + m);
    add(G.fs.deKey, 'fbe_de_key');
    add(G.fs.deUnlocked, 'fbe_mount_de');
    add(G.fs.mounted['/data'], 'mount userdata /data');
    for (const s of S.SYMLINKS) add(G.fs.symlinks[s.at], 'ln -s → ' + s.at);
    add(G.fs.apex, 'apex_activate');
    add(G._switchedRoot, 'switch_root');
  } else if (phase === 5){
    add(G.init.selinux, 'selinux_setup');
    add(G.init.secondStage, 'second_stage');
    for (const r of S.RC_FILES) add(G.init.rcLoaded[r.f], 'rc_load ' + r.f.replace(/^.*\/init\//,'init/'));
    for (const sv of S.NATIVE_SERVICES) add(G.init.services[sv.s], 'start ' + sv.s);
  } else if (phase === 6){
    add(G.zygote.ok, 'zygote_start');
    add(G.zygote.art, 'zygote_init_art');
    add(G.zygote.preload, 'zygote_preload');
    add(G.zygote.forked, 'zygote_fork_systemserver');
  } else if (phase === 7){
    add(G.systemserver.ok, 'systemserver_main');
    for (const b of S.BOOTSTRAP_SERVICES) add(G.systemserver.bootstrap[b.s], 'start-service ' + b.a);
    for (const c of S.CORE_SERVICES) add(G.systemserver.core[c.s], 'start-service ' + c.a);
    add(G.bootCompleted, 'boot_completed');
  } else if (phase === 8){
    add(G.sysui.ok, 'systemui_start');
    for (const p of S.SYSTEM_UI_PARTS) add(G.sysui.parts[p], 'systemui_part ' + p);
    add(G.sysui.launcher, 'launcher_start');
    for (const a of S.SYSTEM_APPS) add(G.sysui.apps[a], 'app_start ' + a);
  } else if (phase === 9){
    add(G.unlocked, 'unlock 123456');
  }

  if (!items.length){ el.innerHTML = ''; return; }

  const done = items.filter(i => i.ok).length;
  const total = items.length;
  const left = items.filter(i => !i.ok);

  let html = `<b>本阶段进度</b> <span class="pcnt">${done}/${total}</span>`;
  if (left.length === 0){
    html += ` <span class="pgood">✔ 本阶段已全部完成</span>`;
  } else {
    // 最多列出 12 条未完成项，避免提示面板太长
    const show = left.slice(0, 12).map(i => `<span class="plist">○ ${i.label}</span>`).join('　');
    html += `<br>${show}`;
    if (left.length > 12) html += `　<span class="plist">…还有 ${left.length - 12} 项</span>`;
  }
  el.innerHTML = html;
}

function moveHint(dir){
  const phase = Math.max(0, G.phase);
  const hints = getHints(phase);
  hintPageIndex += dir;
  if (hintPageIndex < 0) hintPageIndex = hints.length - 1;
  if (hintPageIndex >= hints.length) hintPageIndex = 0;
  renderHintPanel();
}

function checkHintAutoPop(){
  // 如果用户还没打开过提示面板，进入新阶段时自动给它脉冲提示
  if (!hintPanelOpen){
    $('hintBulb').classList.add('pulse');
  }
}

/* =========================================================
   命令列表 / 启动日志弹窗
   ========================================================= */
function openCmdList(){
  const ph = Math.max(0, G.phase);
  const rows = Object.entries(CMDS)
    .filter(([k,v]) => v.phase < 0 || v.phase <= ph)
    .map(([k,v]) => `<div class="row"><span><code>${k}</code></span><span style="color:#5a7a98;font-size:10.5px">${v.desc}</span></div>`)
    .join('');
  openModal('当前阶段可用命令', `<div>${rows || '无'}</div>`);
}

function openBootLog(){
  const el = $('termOut');
  openModal('启动日志', `<div style="white-space:pre-wrap;font-size:11px">${el.innerHTML}</div>`);
}

/* 成绩榜弹窗：读本地 Cookie 里的历史成绩 */
function openScoresBoard(){
  const list = SCORE.loadScores();
  const best = SCORE.bestScore();
  let html = '';
  if (!list.length){
    html = '<div class="sbEmpty">还没有通关记录 —— 走完整个开机流程就会存下第一条成绩。</div>';
  } else {
    html += `<div class="sbBest">最高分 <b>${best.score}</b> · 评级 <b>${best.grade}</b>` +
            ` · ${SCORE.fmtDur(best.durMs)}</div>`;
    html += '<table class="sbTable"><thead><tr>' +
            '<th>#</th><th>分数</th><th>评级</th><th>模式</th><th>耗时</th><th>错命令</th><th>看提示</th><th>时间</th>' +
            '</tr></thead><tbody>';
    list.forEach((r, i) => {
      const isBest = best && r.ts === best.ts;
      html += `<tr class="${isBest ? 'sbGold' : ''}">` +
        `<td>${i+1}</td><td class="sbSc">${r.score}</td><td>${r.grade}</td>` +
        `<td>${r.mode === 'hard' ? '\u{1F525}' : '\u{1F7E2}'}</td>` +
        `<td>${SCORE.fmtDur(r.durMs)}</td><td>${r.wrongCmds}</td><td>${r.hintsUsed}</td>` +
        `<td class="sbDt">${SCORE.fmtDate(r.ts)}</td></tr>`;
    });
    html += '</tbody></table>';
    html += '<div class="sbNote">成绩来自本机 Cookie（androidboot_scores_v1），清掉浏览器数据就没了。</div>';
  }
  html += '<div class="sbFoot"><button id="sbClear">清空成绩</button></div>';
  openModal('🏆 历史成绩', html);
  const clr = document.getElementById('sbClear');
  if (clr) clr.onclick = () => {
    try { SCORE.clearScores(); } catch (e) {}
    openScoresBoard();
    toast && toast('已清空成绩', '');
  };
}

/* CMDS 来自 commands.js（静态导入）；C2 的 import 负责把阶段 5~9 的命令注册进同一张表 */

/* =========================================================
   通关面板
   ========================================================= */
function showWin(){
  const elapsed = performance.now() - G.t0;
  const md = FLT.modeDef();
  const res = S.computeScore(elapsed, {
    modeMul: md.scoreMul,
    faultCount: FLT.faultCount()
  });
  const dur = S.fmtDuration(elapsed);

  $('winTime').innerHTML = `耗时 <b>${dur}</b>`;
  $('winScore').innerHTML = `
    <div class="big">${res.score}</div>
    <div class="grade">评级 ${res.grade} · ${res.rankWord}</div>
    <div class="det">
      错命令 ${G.wrongCmds} 次 · 顺序错误 ${G.orderSkips} 次 · 看提示 ${G.hintsUsed} 次
      · 完成度 ${S.progressPct()}%<br>
      难度 <b>${md.name}</b>${FLT.faultCount() ? ` · 故障 ${FLT.faultCount()} 次` : ''}
      ${FLT.isHard() ? ` · Hard 系数 ×${md.scoreMul}` : ''}
    </div>`;

  // 未成功开启的部分
  const missing = [];
  const chk = (ok, label) => { if (!ok) missing.push(label); };
  chk(Object.keys(G.powered).length === S.POWER_PARTS.length, 'PMIC 电源轨未全部供电');
  chk(G.bootrom.verified, 'BootROM 签名校验未做');
  chk(G.bootrom.tee, 'TEE / TrustZone 安全世界未验证（可选）');
  chk(G.bl.avb, 'AVB 2.0 校验未做');
  chk(G.kernel.selinux, '内核 SELinux LSM 未初始化');
  const needMount = ['/system','/vendor','/product','/system_ext','/odm','/metadata','/data'];
  needMount.forEach(m => chk(G.fs.mounted[m], `分区 ${m} 未挂载`));
  chk(G.fs.deUnlocked, '/data DE 未解锁');
  chk(S.SYMLINKS.every(s => G.fs.symlinks[s.at]), '软链接未全部创建');
  chk(G.fs.apex, 'APEX 未激活');
  chk(G.init.selinux, 'SELinux 策略未加载');
  chk(Object.keys(G.init.rcLoaded).length === S.RC_FILES.length, 'rc 文件未全部加载');
  chk(Object.keys(G.init.services).length === S.NATIVE_SERVICES.length, 'native 服务未全部启动');
  chk(G.zygote.art, 'ART 运行时未初始化');
  chk(Object.keys(G.systemserver.bootstrap).length === S.BOOTSTRAP_SERVICES.length, '引导服务未全部启动');
  chk(Object.keys(G.systemserver.core).length === S.CORE_SERVICES.length, '核心服务未全部启动');
  chk(Object.keys(G.sysui.parts).length === S.SYSTEM_UI_PARTS.length, 'SystemUI 部件未全部启动');
  chk(Object.keys(G.sysui.apps).length === S.SYSTEM_APPS.length, '系统应用未全部启动');

  const items = missing.length
    ? '<div class="hd">未成功开启 / 遗漏项：</div>' +
      missing.map(m => `<div class="it">✗ ${m}</div>`).join('')
    : '<div class="it ok">✔ 所有阶段全部成功开启！</div>';

  $('winIssues').innerHTML = items;

  // 成绩存进本地 Cookie（失败不影响通关面板显示）
  try {
    SCORE.addScore({
      score: res.score, grade: res.grade, rankWord: res.rankWord,
      durMs: elapsed, wrongCmds: G.wrongCmds, orderSkips: G.orderSkips,
      hintsUsed: G.hintsUsed, pct: S.progressPct(),
      mode: md.id, faultCount: FLT.faultCount()
    });
    renderWinHistory();
  } catch (e) { console.error('[scores] 保存失败', e); }

  $('winPanel').classList.remove('hidden');
  T.print('🎉 恭喜通关！耗时 ' + dur + '，评分 ' + res.score + ' (' + res.grade + ')', 'ok');
}

/* 通关面板里的历史成绩列表（读 Cookie） */
function renderWinHistory(){
  const box = $('winHistory');
  if (!box) return;
  const list = SCORE.loadScores();
  if (!list.length){ box.innerHTML = '<div class="hd">历史成绩</div><div class="empty">还没有记录</div>'; return; }
  const best = SCORE.bestScore();
  const rows = list.map((r, i) => {
    const cls = (best && r.ts === best.ts) ? ' class="best"' : '';
    return `<div class="row${(best && r.ts === best.ts) ? ' best' : ''}">
      <span class="idx">${i+1}</span>
      <span class="sc">${r.score}</span>
      <span class="gd">${r.grade}</span>
      <span class="tm">${SCORE.fmtDur(r.durMs)}</span>
      <span class="dt">${SCORE.fmtDate(r.ts)}</span>
    </div>`;
  }).join('');
  box.innerHTML =
    `<div class="hd">历史成绩（本地 Cookie，共 ${list.length} 条）</div>` +
    `<div class="thead"><span class="idx">#</span><span class="sc">分</span><span class="gd">级</span>` +
    `<span class="tm">耗时</span><span class="dt">时间</span></div>` + rows;
}
