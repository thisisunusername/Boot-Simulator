/* =========================================================
   gm.js — GM 调试菜单（仿 /root/efsrepo 的 cheatPanel）
   功能：
     · 阶段跳转：直接跳 Stage 0–9，自动补齐该阶段之前的 state 与 3D 节点
     · 自动模式：自动执行当前阶段正确命令（可停 / 单步）
     · 故障注入：PMIC 缺轨 / AVB 校验失败 / dm-verity / data 解密 / zygote / bootloop
     · 故障概率 / 无视故障（Hard 模式调试）
     · 评分调试：改耗时 / 错命令数 / 强制 100 分 / 一键重置遗漏项
     · 视图调试：屏幕面 / 主板面 / 重置视角 / 显示 Three.js FPS 与状态
     · 成绩管理：查看 / 清空 / 导出 JSON
   触发：主题面板里 Hex 调色框输入 ZYN6767（不带 #）
   ========================================================= */
import * as S     from './state.js';
import * as T     from './terminal.js';
import * as SCR   from './screen.js';
import * as C     from './commands.js';
import * as C2    from './commands2.js';
import * as FLT   from './faults.js';
import * as SCORE from './scores.js';
import { setViewFace, VIEW } from './model.js';

/* 这块在 IIFE 里有命名空间，拿一下命令执行器 */
const exec = (C2 && C2.execCommand) ? C2.execCommand : (s)=>{ T.print('GM: 命令执行器不可用: '+s, 'err'); };

const GM = {
  open: false,
  auto: false,
  autoTimer: 0,
  step: false,
  ignoreFault: false,
  probOverride: null,     /* 0..1 覆盖 Hard 的概率；null=用默认 */
  autoUsed: false,        /* 用过自动 / 跳阶段 → 不记成绩（仅提示） */
  fps: 0,
  showFps: false,
  _fpsT: 0, _fpsN: 0
};
/* ---------- 面板开关 ---------- */
export function gmIsOpen(){ return GM.open; }
export function gmOpen(){
  const p = document.getElementById('gmPanel');
  if (!p) return;
  GM.open = true;
  p.classList.remove('hidden');
  /* 展开时把球收起来 */
  const ball = document.getElementById('gmBall');
  if (ball) ball.classList.add('hidden');
  gmRender();
}
export function gmClose(){
  const p = document.getElementById('gmPanel');
  if (p) p.classList.add('hidden');
  GM.open = false;
  /* 缩成一个球（收起状态） */
  const ball = document.getElementById('gmBall');
  if (ball) ball.classList.remove('hidden');
}
export function gmToggle(){
  if (GM.open) gmClose(); else gmOpen();
}
/* 点球展开 */
export function gmBallShow(){ const b = document.getElementById('gmBall'); if (b) b.classList.remove('hidden'); }
export function gmBallHide(){ const b = document.getElementById('gmBall'); if (b) b.classList.add('hidden'); }
export function gmExpand(){ gmOpen(); gmBallHide(); }


/* ---------- 阶段跳转：自动补齐前面阶段 ---------- */
/* 按 stage 号补齐所有前置状态（写完就能直接到那个阶段） */
export function gmGoto(stage){
  stage = Math.max(0, Math.min(9, parseInt(stage, 10) || 0));
  const G = S.G;
  S.resetGame();
  FLT.resetFaults();
  GM.autoUsed = true;
  G.started = true;
  G.t0 = performance.now();

  if (stage >= 1){
    /* 阶段 0：全部电源轨供电 */
    for (const p of S.POWER_PARTS) G.powered[p.id] = true;
  }
  if (stage >= 2){
    /* BootROM 全部完成 */
    G.bootrom = { ok:true, verified:true, tee:true, init:true, loaded:'bl1' };
  }
  if (stage >= 3){
    /* Bootloader 全部完成（BL1→BL2→BL3, slot, avb, 启动命令行） */
    G.bl = { bl1:true, bl2:true, bl3:true, slot:'_a', avb:true,
             kernel:true, dtb:true, initramfs:true, cmdline:true };
  }
  if (stage >= 4){
    /* Kernel 完成 */
    G.kernel = { ok:true, proc:true, selinux:true, initramfs:true, execInit:true };
  }
  if (stage >= 5){
    /* first_stage_init：super 解析 / 所有分区挂载 / DE 解锁 / 软链 / APEX / switch_root */
    G.fs.super = true;
    G.fs.mounted = {};
    for (const p of S.PARTITIONS) G.fs.mounted[p.mp] = true;
    G.fs.deKey = true; G.fs.deUnlocked = true; G.fs.key = 'de';
    G.fs.symlinks = {};
    for (const l of S.SYMLINKS) G.fs.symlinks[l.at] = true;
    G.fs.apex = true; G.fs._ready = true;
    G._switchedRoot = true;
  }
  if (stage >= 6){
    /* second_stage_init：SELinux 策略 + rc 全加载 + native 服务全 start */
    G.init.selinux = true;
    G.init.secondStage = true;
    G.init.rcLoaded = {};
    for (const r of S.RC_FILES) G.init.rcLoaded[r.f] = true;
    G.init.services = {};
    for (const s of S.NATIVE_SERVICES) G.init.services[s.s] = true;
  }
  if (stage >= 7){
    /* Zygote + ART */
    G.zygote = { ok:true, art:true, forked:true };
  }
  if (stage >= 8){
    /* SystemServer（bootstrap + core） */
    G.systemserver.boot = {};
    G.systemserver.ok = true;
    G.systemserver.bootstrap = {};
    for (const s of S.BOOTSTRAP_SERVICES) G.systemserver.bootstrap[s.s] = true;
    G.systemserver.core = {};
    for (const s of S.CORE_SERVICES) G.systemserver.core[s.s] = true;
  }
  if (stage >= 9){
    /* SystemUI + 应用 + 桌面完成 */
    G.sysui.ok = true; G.sysui.parts = {};
    for (const p of S.SYSTEM_UI_PARTS) G.sysui.parts[p] = true;
    G.sysui.apps = {};
    for (const a of S.SYSTEM_APPS) G.sysui.apps[a] = true;
    G.sysui.launcher = true;
    G.bootCompleted = true;
  }

  /* 直接写阶段号（不走骰子） */
  G.phase = stage;
  try { C.setPhase } catch(e){}
  /* 同步 3D 供电灯 / 屏幕 */
  try {
    const powOn = (stage >= 1);
    for (const p of S.POWER_PARTS) {
      if (window.__setPowerLight) window.__setPowerLight(p.id, powOn);
    }
  } catch(e){}
  try {
    SCR.setScreenMode(C.screenForPhase(stage));
  } catch(e){}
  try { C.cb.goPhase && C.cb.goPhase(stage); } catch(e){}
  try { C.cb.refresh && C.cb.refresh(); } catch(e){}
  T.print('[GM] 已跳转到阶段 ' + stage + '，前置状态已自动补齐', 'ok');
  gmRender();
}

/* ---------- 自动模式 ---------- */
/* 当前阶段还差什么：从 commands2 里拿自动执行的「下一步」候选.
   简单做法：直接调 C2.autoNext（如果存在）；否则根据阶段给一条命令。 */
export function gmAutoStep(){
  if (typeof C2.autoNext === 'function'){
    return C2.autoNext();
  }
  /* 退路：没实现 autoNext 就不做 */
  return false;
}
export function gmAutoToggle(){
  GM.auto = !GM.auto;
  if (GM.auto){
    GM.autoUsed = true;
    gmAutoTick();
    gmRender();
  } else {
    if (GM.autoTimer) { clearTimeout(GM.autoTimer); GM.autoTimer = 0; }
    gmRender();
  }
}
function gmAutoTick(){
  if (!GM.auto) return;
  const did = gmAutoStep();
  if (!did){
    /* 没东西可做了 */
    GM.auto = false;
    if (GM.autoTimer) { clearTimeout(GM.autoTimer); GM.autoTimer = 0; }
    if (GM.open) gmRender();
    return;
  }
  GM.autoTimer = setTimeout(gmAutoTick, 120);
}

/* ---------- 故障注入 ---------- */
export function gmInjectFault(id){
  const f = FLT.FAULTS.find(x => x.id === id);
  if (!f){ T.print('[GM] 找不到故障: ' + id, 'err'); return; }
  if (FLT.activeFault()) FLT.clearActive();
  FLT.fire(f, C.faultCtx ? C.faultCtx(() => C.cb.refresh && C.cb.refresh()) : { log: (s)=>T.print(s,'err') });
  /* 屏幕跟着切 */
  SCR.setScreenMode(f.screen || 'black');
  T.print('[GM] 已注入故障：' + f.title, 'err');
  try { C.cb.refresh && C.cb.refresh(); } catch(e){}
  gmRender();
}
export function gmClearFault(){
  FLT.clearActive();
  T.print('[GM] 已清除当前故障', 'ok');
  try { C.cb.refresh && C.cb.refresh(); } catch(e){}
  gmRender();
}

/* ---------- 故障概率 / 无视故障 ---------- */
export function gmSetProb(v){
  if (v === null || v === undefined || v === ''){
    GM.probOverride = null;
    try { FLT.setRateOverride(null); } catch(e){}
    return;
  }
  const n = Math.max(0, Math.min(1, parseFloat(v)));
  if (isNaN(n)) return;
  GM.probOverride = n;
  try { FLT.setRateOverride(n); } catch(e){}
}
export function gmSetIgnoreFault(on){
  GM.ignoreFault = !!on;
  try { FLT.setIgnore(GM.ignoreFault); } catch(e){}
  T.print('[GM] 无视故障：' + (GM.ignoreFault ? '开' : '关'), 'info');
  gmRender();
}

/* ---------- 评分调试 ---------- */
export function gmSetElapsed(ms){
  const v = Math.max(0, parseInt(ms, 10) || 0);
  if (S.G.t0) S.G.t0 = performance.now() - v;
  T.print('[GM] 已设耗时为 ' + (v/1000) + ' 秒', 'info');
}
export function gmSetWrong(n){
  S.G.wrongCmds = Math.max(0, parseInt(n, 10) || 0);
  try { C.cb.refresh && C.cb.refresh(); } catch(e){}
}
export function gmForce100(){
  /* 直接把所有扣分项抹平（包括时间），让 computeScore 变 100 */
  S.G.wrongCmds = 0; S.G.orderSkips = 0; S.G.hintsUsed = 0;
  S.G.t0 = performance.now();
  T.print('[GM] 已把评分扣分项清零（应得 100 分）', 'ok');
  try { C.cb.refresh && C.cb.refresh(); } catch(e){}
}
export function gmResetMissing(){
  /* 一键重置遗漏项：把 PMIC / TEE 等「可选」的补上 */
  const G = S.G;
  for (const p of S.POWER_PARTS) G.powered[p.id] = true;
  if (G.bootrom) { G.bootrom.tee = true; G.bootrom.verified = true; G.bootrom.ok = true; }
  T.print('[GM] 已重置遗漏项（PMIC 电源轨 / BootROM TEE 等）', 'ok');
  try { C.cb.refresh && C.cb.refresh(); } catch(e){}
  gmRender();
}

/* ---------- 视图调试 ---------- */
export function gmView(face){
  try { setViewFace(face); } catch(e){}
}
export function gmFpsToggle(){
  GM.showFps = !GM.showFps;
  const el = document.getElementById('gmFps');
  if (el) el.style.display = GM.showFps ? 'block' : 'none';
  gmRender();
}
/* 帧回调（main 的 frame 里调） */
export function gmFrame(dt){
  GM._fpsN++;
  GM._fpsT += dt;
  if (GM._fpsT >= 0.5){
    GM.fps = Math.round(GM._fpsN / GM._fpsT);
    GM._fpsN = 0; GM._fpsT = 0;
    const el = document.getElementById('gmFps');
    if (el && GM.showFps){
      el.textContent = 'FPS ' + GM.fps + '  ·  ' +
        (window.__viewFace ? 'face=' + window.__viewFace : '') + '  ·  phase=' + S.G.phase;
    }
  }
}

/* ---------- 成绩管理 ---------- */
export function gmScores(){
  return SCORE.loadScores();
}
export function gmWipeScores(){
  SCORE.clearScores();
  T.print('[GM] 已清空成绩（localStorage + Cookie）', 'ok');
  gmRender();
}
export function gmExportScores(){
  const data = {
    game: 'Android Boot Simulator',
    exportedAt: new Date().toISOString(),
    scores: SCORE.loadScores()
  };
  const txt = JSON.stringify(data, null, 2);
  try {
    const blob = new Blob([txt], {type:'application/json;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'androidboot-scores.json';
    document.body.appendChild(a); a.click();
    setTimeout(()=>{ document.body.removeChild(a); URL.revokeObjectURL(url); }, 400);
    T.print('[GM] 已导出 androidboot-scores.json', 'ok');
  } catch(e){
    T.print('[GM] 导出失败：' + e.message, 'err');
  }
}

/* ---------- 面板渲染 ---------- */
function esc(s){ return String(s).replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }
export function gmRender(){
  const body = document.getElementById('gmBody');
  if (!body) return;
  const G = S.G;
  let html = '';

  /* === 阶段跳转 === */
  html += '<div class="gmsec">阶段跳转（自动补齐）</div>';
  html += '<div class="gmGrid">';
  for (let i = 0; i <= 9; i++){
    html += '<button class="gmStage" data-stage="' + i + '">S' + i + '</button>';
  }
  html += '</div>';

  /* === 自动模式 === */
  html += '<div class="gmsec">自动模式（测试流程 / 结算）</div>';
  html += '<div class="gmRow"><span>自动执行当前阶段命令</span>' +
          '<button class="gmToggle' + (GM.auto ? ' on' : '') + '" id="gmAutoBtn">' +
          (GM.auto ? '运行中…' : '开始') + '</button></div>';

  /* === 故障注入 === */
  html += '<div class="gmsec">故障注入</div>';
  html += '<div class="gmGrid">';
  const inj = [
    ['rail_missing', 'PMIC 缺轨'],
    ['avb_fail_unlocked', 'AVB 校验失败'],
    ['system_avb_fail', 'dm-verity'],
    ['data_decrypt_fail', '/data 解密失败'],
    ['zygote_crash', 'Zygote 崩溃'],
    ['ss_watchdog', 'bootloop'],
  ];
  for (const [id, label] of inj){
    html += '<button class="gmInj" data-fault="' + id + '">' + label + '</button>';
  }
  html += '</div>';
  if (FLT.activeFault()){
    html += '<div class="gmRow"><span>当前故障：' + esc(FLT.activeFault().title) + '</span>' +
            '<button class="gmDanger" id="gmClearFault">清除</button></div>';
  }
  /* 故障概率 / 无视 */
  html += '<div class="gmRow"><span>Hard 故障概率</span>' +
          '<span><input id="gmProb" class="gmInp" type="number" min="0" max="1" step="0.05" value="' +
          (GM.probOverride === null ? '' : GM.probOverride) + '" placeholder="默认 0.55">' +
          '<button class="gmApply" id="gmProbApply">应用</button></span></div>';
  html += '<div class="gmRow"><span>无视故障（不抽骰子）</span>' +
          '<button class="gmToggle' + (GM.ignoreFault ? ' on' : '') + '" id="gmIgnoreBtn">' +
          (GM.ignoreFault ? '开' : '关') + '</button></div>';

  /* === 评分调试 === */
  html += '<div class="gmsec">评分调试</div>';
  html += '<div class="gmRow"><span>耗时（毫秒）</span>' +
          '<span><input id="gmElapsed" class="gmInp" type="number" min="0" step="1000" value="' +
          (G.t0 ? Math.round(performance.now() - G.t0) : 0) + '">' +
          '<button class="gmApply" id="gmElapsedApply">设</button></span></div>';
  html += '<div class="gmRow"><span>错命令数</span>' +
          '<span><input id="gmWrong" class="gmInp" type="number" min="0" value="' + G.wrongCmds + '">' +
          '<button class="gmApply" id="gmWrongApply">设</button></span></div>';
  html += '<div class="gmGrid">' +
          '<button class="gmAct" id="gmForce100">强制 100 分</button>' +
          '<button class="gmAct" id="gmResetMissing">重置遗漏项</button>' +
          '</div>';

  /* === 视图调试 === */
  html += '<div class="gmsec">视图调试</div>';
  html += '<div class="gmGrid">' +
          '<button class="gmView" data-face="front">屏幕面</button>' +
          '<button class="gmView" data-face="back">主板面</button>' +
          '<button class="gmView" data-face="reset">重置视角</button>' +
          '<button class="gmAct" id="gmFpsBtn">' + (GM.showFps ? 'FPS 开' : 'FPS 关') + '</button>' +
          '</div>';

  /* === 成绩管理 === */
  html += '<div class="gmsec">成绩管理（' + SCORE.loadScores().length + ' 条）</div>';
  html += '<div class="gmGrid">' +
          '<button class="gmAct" id="gmScoresBtn">查看历史</button>' +
          '<button class="gmDanger" id="gmWipeBtn">清空成绩</button>' +
          '<button class="gmAct" id="gmExportBtn">导出 JSON</button>' +
          '</div>';

  body.innerHTML = html;
  gmBindBody();
  /* 更新 FPS 行 */
  const fv = document.getElementById('gmFps');
  if (fv && GM.showFps) fv.style.display = 'block';

}

/* 子绑定：单独导出，避免 gmRender 里嵌套函数引用不到 */
/* ---- GM 面板按钮：单击只当拖动（不触发），双击才执行 ----
   实现：把 click 监听挪到 dblclick；原来的 click 事件被这条 capture 拦掉。 */
function gmBindDblOnly(body){
  if (body.__dblBound) return;
  body.__dblBound = true;
  body.addEventListener('click', e => {
    const b = (e.target && e.target.closest) ? e.target.closest('button') : null;
    if (!b) return;
    /* 点按钮 → 不让 click 冒到具体按钮的 listener 上（listener 已挂成 dblclick） */
    e.stopPropagation();
  }, true);
}

export function gmBindBody(){
  const body = document.getElementById('gmBody');
  if (!body) return;
  gmBindDblOnly(body);
  body.querySelectorAll('.gmStage').forEach(b => b.addEventListener('dblclick', () => gmGoto(b.dataset.stage)));
  const auto = document.getElementById('gmAutoBtn');
  if (auto) auto.addEventListener('dblclick', gmAutoToggle);
  body.querySelectorAll('.gmInj').forEach(b => b.addEventListener('dblclick', () => gmInjectFault(b.dataset.fault)));
  const cf = document.getElementById('gmClearFault');
  if (cf) cf.addEventListener('dblclick', gmClearFault);
  const pa = document.getElementById('gmProbApply');
  if (pa) pa.addEventListener('dblclick', () => {
    const v = document.getElementById('gmProb').value;
    gmSetProb(v); gmRender();
  });
  const ig = document.getElementById('gmIgnoreBtn');
  if (ig) ig.addEventListener('dblclick', () => gmSetIgnoreFault(!GM.ignoreFault));
  const ea = document.getElementById('gmElapsedApply');
  if (ea) ea.addEventListener('dblclick', () => { gmSetElapsed(document.getElementById('gmElapsed').value); gmRender(); });
  const wa = document.getElementById('gmWrongApply');
  if (wa) wa.addEventListener('dblclick', () => { gmSetWrong(document.getElementById('gmWrong').value); gmRender(); });
  const f100 = document.getElementById('gmForce100');
  if (f100) f100.addEventListener('dblclick', () => { gmForce100(); gmRender(); });
  const rm = document.getElementById('gmResetMissing');
  if (rm) rm.addEventListener('dblclick', gmResetMissing);
  body.querySelectorAll('.gmView').forEach(b => b.addEventListener('dblclick', () => gmView(b.dataset.face)));
  const fb = document.getElementById('gmFpsBtn');
  if (fb) fb.addEventListener('dblclick', gmFpsToggle);
  const sb = document.getElementById('gmScoresBtn');
  if (sb) sb.addEventListener('dblclick', () => {
    const list = SCORE.loadScores();
    const txt = list.length ? list.map((r,i) =>
      '#'+(i+1)+'  '+r.score+'分 '+r.grade+' · '+(r.mode||'normal')+' · '+
      SCORE.fmtDur(r.durMs)+' · '+SCORE.fmtDate(r.ts)).join('\n') : '暂无成绩';
    T.print('[GM] 成绩历史：\n' + txt, 'info');
  });
  const wb = document.getElementById('gmWipeBtn');
  if (wb) wb.addEventListener('dblclick', gmWipeScores);
  const eb = document.getElementById('gmExportBtn');
  if (eb) eb.addEventListener('dblclick', gmExportScores);
}

/* 为外部调用：把 GM 状态暴露给 window 方便 console 调试 */
if (typeof window !== 'undefined'){
  window.__gm = () => GM;
}

export { GM };
