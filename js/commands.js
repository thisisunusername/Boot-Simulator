/* =========================================================
   commands.js — 命令解析 + 启动阶段推进（第一部分：阶段 0~4）
   命令严格对应 /root/启动.txt 的先后顺序
   ========================================================= */
import * as S from './state.js';
import * as T from './terminal.js';
import * as SCR from './screen.js';
import * as FLT from './faults.js';

export const G = S.G;

/* =========================================================
   故障系统挂钩
   ---------------------------------------------------------
   pickFaultCtx()    —— 由 main.js 注入 { log, alarm, refresh }
   faultCtx()        —— 本地把 terminal 的 print 直接接上
   ========================================================= */
export function faultCtx(alarm){
  return {
    log: (msg, cls) => T.print(msg, cls || 'err'),
    alarm: alarm || (() => {})
  };
}

/* 阶段「完成、要往后走」时掷一次骰子。
   中招返回 true（调用方就不要 setPhase 了）。 */
export function faultCheck(phase, alarm){
  return FLT.rollOnPhaseDone(phase, faultCtx(alarm));
}

/* 屏幕失败态：故障触发时直接把屏幕切过去 */
export function forceScreen(kind){
  SCR.setScreenMode(kind);
}

/* 故障挡住时的统一提示 */
function faultBlocked(){
  const f = FLT.activeFault();
  if (!f) return false;
  T.print(`✗ 设备卡在故障状态：${f.title}`, 'err');
  if (f.fix) T.print(`  修复：<code>${f.fix}</code>　（提示：${f.fixTip}）`, 'info');
  else       T.print('  ' + (f.fixTip || '这个故障只能「重来」。'), 'info');
  return true;
}

/* 回调（由 main.js 注入） */
export const cb = {
  toast: ()=>{}, goPhase: ()=>{}, refresh: ()=>{}, powerPanel: ()=>{},
  grubEditor: ()=>{}, win: ()=>{}, openModal: ()=>{}
};
export function setCallbacks(c){ Object.assign(cb, c); }

/* =========================================================
   阶段推进 / 辅助
   ========================================================= */
/* 真正推进阶段（不掷骰子） */
function _nextPhase(n, opts={}){
  if (n === G.phase) return;
  G.phase = n;
  const p = S.PHASES[n] || S.PHASES[S.PHASES.length-1];
  T.print(`[阶段 ${p.num}] ${p.name} — ${p.short}`, 'head');
  SCR.setScreenMode(screenForPhase(n));
  cb.goPhase(n);
  cb.refresh();
  if (opts.silent !== true) T.print('');
}

/* 对外：setPhase(n)
   —— 从阶段 n-1「往后走」的时候，先掷一次故障骰子。
   中招就停在这里（故障屏 + 挡住所有命令），修好了才能继续。 */
export function setPhase(n, opts={}){
  if (n === G.phase) return;
  /* 往前推进时才有故障可触发（回退不算） */
  if (n > G.phase && G.phase >= 0){
    const hit = faultCheck(G.phase, () => cb.refresh && cb.refresh());
    if (hit){
      /* 记住本来要去哪一阶段：故障修好后自动补上这一步 */
      _pendingPhase = { n, opts };
      T.print('');
      T.print('❗ 设备故障：本次开机被中断', 'err');
      T.print(`   阶段 ${(S.PHASES[G.phase] || {}).name || G.phase} 完成时触发 — ` +
               `${(FLT.activeFault() || {}).title || ''}`, 'err');
      T.print('   按提示修复后才能继续；修不好的话只能「重来」。', 'dim');
      cb.goPhase(G.phase);
      cb.refresh();
      return;
    }
  }
  _pendingPhase = null;
  _nextPhase(n, opts);
}

/* 已经中招的「下一阶段」 */
let _pendingPhase = null;

/* 故障修好之后调用：把刚才中断掉的阶段推进补上 */
export function resumePendingPhase(){
  if (!_pendingPhase) return false;
  const { n, opts } = _pendingPhase;
  _pendingPhase = null;
  _nextPhase(n, opts);
  return true;
}

export function hasPendingPhase(){ return !!_pendingPhase; }

export function screenForPhase(n){
  switch(n){
    case 0: return 'off';
    case 1: return 'bootrom';   // 黑屏
    // 阶段 2 刚要开始（BL1/BL2）时屏幕仍是黑的：
    // logo 是在 bl3_display 初始化显示之后才会亮起来的，
    // 那里会单独 SCR.setScreenMode('logo')
    case 2: return 'bootrom';
    case 3: return 'kernel';    // 仍然显示 boot logo（不是 dmesg）
    // 阶段 4 一开始还是 boot logo；直到 `mount system /system` 成功、
    // 有 /system 可跑 bootanimation 时，mount 命令里才切到 'anim'
    case 4: return 'kernel';
    case 5: return 'anim';
    case 6: return 'anim';
    case 7: return 'anim';
    case 8: return 'lock';
    case 9: return 'lock';
    default: return 'anim';
  }
}

export function allPowered(){
  return S.POWER_PARTS.every(p => G.powered[p.id]);
}

export function needPhase(min, label){
  if (G.phase < min){
    G.orderSkips++;
    T.print(`✗ 顺序错误：需要先进入「${S.PHASES[min].name}」阶段（${label}）`, 'err');
    cb.toast('⚠ 顺序不对：先完成 ' + S.PHASES[min].name, 'bad');
    cb.refresh();
    return false;
  }
  return true;
}

/* 电源轨供电（被 PMIC 面板 / power_on 调用） */
export function powerRail(partId){
  if (G.phase < 0){
    T.print('✗ 还没按电源键。先长按 ⏻ 触发 PMIC 消抖。', 'err');
    return false;
  }
  const part = S.POWER_PARTS.find(p => p.id === partId);
  if (!part) return false;

  /* 故障状态：只有「缺轨」能被这条命令修好（补上缺的那条轨） */
  if (FLT.activeFault()){
    const f = FLT.activeFault();
    if (f.id === 'rail_missing' && partId === 'ram'){
      G.powered.ram = true;
      FLT.clearActive();
      T.print('PMIC: 使能 VDD_DRAM (1.10 V) → DRAM ✔', 'ok');
      T.print('✔ 已补上缺失的电源轨 — 故障排除', 'ok');
      cb.refresh();
      return true;
    }
    faultBlocked();
    return false;
  }

  if (G.powered[partId]){ T.print(`${part.rail} 已供电。`, 'warn'); return false; }
  // 顺序约束：先核心电压 VDD_CORE 再 IO/外设
  const CORE = ['soc','ram'];
  if (!CORE.includes(partId) && !G.powered.soc){
    T.print('✗ 先给核心电压（SoC / DRAM）供电：外设电压先上会倒灌。', 'err');
    G.wrongCmds++; cb.refresh(); return false;
  }
  G.powered[partId] = true;
  T.print(`PMIC: 使能 ${part.rail} (${part.v}) → ${part.label} ✔`, 'ok');
  cb.refresh();
  // 全部供电后自动推进到 BootROM
  if (allPowered() && G.phase === 0){
    G.powered.release = true;
    T.print('PMIC: 电源轨稳定 → 释放复位信号 (RESET_N = high)', 'ok');
    T.print('PMIC: 时钟使能 — 内部 RC / 外部 24MHz 晶振稳定', 'ok');
    T.print('CPU: 启动模式采样 (BOOT_SEL 引脚) → 启动介质: UFS', 'info');
    T.print('CPU: 从 Reset Vector 开始执行 → BootROM', 'ok');
    setTimeout(()=>{ setPhase(1); }, 550);
  }
  return true;
}

/* =========================================================
   命令表
   ========================================================= */
export const CMDS = {};
function def(name, fn, desc, phase){
  CMDS[name] = { fn, desc: desc||'', phase: phase ?? -1 };
}

/* ---------- 通用 ---------- */
def('help', () => {
  T.print('当前可用命令：', 'info');
  const keys = Object.keys(CMDS).filter(k => CMDS[k].phase < 0 || CMDS[k].phase <= G.phase);
  for (const k of keys){
    T.print(`  <code>${k}</code>  ${CMDS[k].desc}`, 'dim');
  }
}, '显示当前阶段可用命令', -1);

def('ls', () => {
  T.print('/system /vendor /product /system_ext /odm /metadata /data /apex /dev /proc /sys /mnt', 'info');
}, '列出挂载点', -1);

def('parts', () => {
  T.print('fstab 分区表：', 'info');
  for (const p of S.PARTITIONS){
    const on = G.fs.mounted[p.mp];
    T.print(`  ${on?'●':'○'} ${p.dev.padEnd(10)} ${p.mp.padEnd(20)} ${p.fstype.padEnd(6)} ${p.note}`,
      on?'ok':'dim');
  }
}, '查看 fstab 分区表与挂载状态', 4);

def('links', () => {
  T.print('需要创建的软链接：', 'info');
  for (const s of S.SYMLINKS){
    const on = G.fs.symlinks[s.at];
    T.print(`  ${on?'●':'○'} ${s.at.padEnd(16)} ← ${s.link}  (${s.desc})`, on?'ok':'dim');
  }
}, '查看需要创建的软链接', 4);

/* =========================================================
   故障系统命令（任何阶段都能用）
   ========================================================= */
def('fault', () => {
  const f = FLT.activeFault();
  if (!f){
    T.print(`当前没有故障。难度：${FLT.isHard() ? 'Hard（每个阶段都可能中招）' : 'Normal（不会出故障）'}`, 'info');
    if (FLT.F.history.length){
      T.print('本局已触发过的故障：', 'info');
      for (const h of FLT.F.history) T.print(`  · ${h.title}`, 'dim');
    }
    return;
  }
  T.print('╔═ 当前故障 ═══════════════════════════', 'err');
  T.print(`║ ${f.title}`, 'err');
  T.print(`║ ${f.detail}`, 'info');
  T.print(`║ 阶段：${(S.PHASES[f.phase] || {}).name || f.phase}`, 'dim');
  if (f.fix) T.print(`║ 修复命令：<code>${f.fix}</code>`, 'ok');
  else       T.print('║ 无法用软件修复 —— 只能「重来」', 'err');
  T.print(`║ 💡 ${f.fixTip}`, 'warn');
  T.print('╚══════════════════════════════════════', 'err');
}, '查看当前故障 / 故障历史', -1);

def('fix', () => {
  const f = FLT.activeFault();
  if (!f){ T.print('现在没有故障需要修。', 'info'); return; }
  if (!f.fix){
    T.print(`✗ 「${f.title}」是物理损坏，软件修不了 —— 请点「重来」。`, 'err');
    return;
  }
  T.print(`→ 用这条命令修：<code>${f.fix}</code>`, 'ok');
  T.print(`  ${f.fixTip}`, 'dim');
}, '提示当前故障怎么修', -1);

/* 调试：主动注入一个故障（开发 / 演示用） */
def('fault_inject', (args) => {
  const id = args[0];
  if (!id){
    T.print('用法：fault_inject <故障id>　可选：' + FLT.FAULTS.map(f => f.id).join(', '), 'err');
    return;
  }
  const f = FLT.faultById(id);
  if (!f){ T.print(`✗ 没有这个故障：${id}`, 'err'); return; }
  if (FLT.F.active){ T.print('✗ 已经有未修复的故障了', 'err'); return; }
  FLT.fire(f, faultCtx(() => cb.refresh && cb.refresh()));
  T.print(`⚡ 已注入故障：${f.title}`, 'err');
  cb.refresh();
}, '（调试）主动注入一个指定故障', -1);

def('mode', () => {
  T.print(`当前难度：${FLT.isHard() ? 'Hard' : 'Normal'}（${FLT.modeDef().desc}）`, 'info');
  T.print('难度在主界面选择；游戏中不能切换。', 'dim');
}, '查看当前难度模式', -1);

/* =========================================================
   阶段 0：PMIC 上电
   ========================================================= */
def('power', () => {
  if (G.phase < 0){
    T.print('✗ 还没按电源键。先长按电源键 ⏻ 触发 PMIC 消抖。', 'err'); return;
  }
  T.print('电源轨状态：', 'info');
  for (const p of S.POWER_PARTS){
    const on = !!G.powered[p.id];
    T.print(`  ${on?'●':'○'} ${p.rail.padEnd(12)} ${p.v}  → ${p.label}${on?' [已供电]':''}`,
      on?'ok':'dim');
  }
  T.print('用 pmic 打开供电面板（拖拽供电），或 power_on <部件id>。', 'dim');
}, '查看电源轨状态', 0);

def('pmic', () => {
  if (G.phase < 0){ T.print('✗ 先按电源键。', 'err'); return; }
  cb.powerPanel(true);
  T.print('已打开 PMIC 供电面板。', 'info');
}, '打开 PMIC 供电面板（拖拽供电）', 0);

def('power_on', (args) => {
  const id = args[0];
  if (!id){ T.print('✗ 用法：power_on <soc|ram|ufs|pmic|charger|audio|pa|cam>', 'err'); return; }
  powerRail(id);
}, '给某个部件供电：power_on <部件id>', 0);

/* =========================================================
   阶段 1：BootROM
   ========================================================= */
def('bootrom_init', () => {
  if (!needPhase(1,'先完成 PMIC 上电')) return;
  if (G.bootrom.init){ T.print('BootROM 已初始化过。', 'warn'); return; }
  G.bootrom.init = true;
  T.print('BootROM: 初始化 SRAM / 堆栈 / 异常向量 / 基础时钟 / 存储接口', 'ok');
  T.print('BootROM: Trust Root 就绪（芯片固化只读代码）', 'ok');
  cb.refresh();
}, '初始化 BootROM 基础环境', 1);

def('bootrom_load', (args) => {
  if (!needPhase(1,'先完成 PMIC 上电')) return;
  if (!G.bootrom.init){ T.print('✗ 先 bootrom_init', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.bootrom.loaded){ T.print('BL1 已加载。', 'warn'); return; }
  const which = (args[0]||'bl1').toLowerCase();
  if (!['bl1','preloader','spl'].includes(which)){
    T.print('✗ 第一阶段引导程序应为 bl1 / preloader / spl', 'err'); G.wrongCmds++; cb.refresh(); return;
  }
  G.bootrom.loaded = which;
  T.print(`BootROM: 从 UFS boot 分区加载 ${which.toUpperCase()} @ 0x8C000000 (len 0x20000)`, 'ok');
  cb.refresh();
}, '加载 BL1 / Preloader / SPL', 1);

def('bootrom_verify', () => {
  if (!needPhase(1,'先完成 PMIC 上电')) return;
  if (!G.bootrom.loaded){ T.print('✗ 先 bootrom_load bl1', 'err'); G.wrongCmds++; cb.refresh(); return; }
  G.bootrom.verified = true;
  T.print('BootROM: 校验 BL1 签名 / 哈希 ... ✔ SHA-256 匹配', 'ok');
  T.print('BootROM: AVB 2.0 公钥（root of trust）验证通过', 'ok');
  cb.refresh();
}, '校验第一阶段引导程序签名', 1);

def('tee_init', () => {
  if (!needPhase(1,'先完成 PMIC 上电')) return;
  if (!G.bootrom.verified){ T.print('✗ 先 bootrom_verify', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.bootrom.tee){ T.print('TEE 已初始化。', 'warn'); return; }
  G.bootrom.tee = true;
  T.print('BootROM: 验证 TrustZone / TEE 镜像 ... ✔ 安全世界固件已加载', 'ok');
  cb.refresh();
}, '（可选）验证并加载 TEE 安全世界固件', 1);

def('bootrom_jump', () => {
  if (!needPhase(1,'先完成 PMIC 上电')) return;
  if (!G.bootrom.verified){ T.print('✗ 还没校验，先 bootrom_verify', 'err'); G.wrongCmds++; cb.refresh(); return; }
  G.bootrom.ok = true;
  T.print('BootROM: 校验通过 → 跳转 BL1 入口 (0x8C000000)', 'ok');
  setPhase(2);
}, '校验通过后跳转到 BL1', 1);

/* =========================================================
   阶段 2：Bootloader
   ========================================================= */
def('bl1_init', () => {
  if (!needPhase(2,'先完成 BootROM')) return;
  if (G.bl.bl1){ T.print('BL1 已初始化。', 'warn'); return; }
  G.bl.bl1 = true;
  T.print('BL1: 初始化安全环境 / 看门狗 / 基础存储 / 基础外设', 'ok');
  T.print('BL1: 加载下一阶段 BL2 / SPL', 'ok');
  cb.refresh();
}, 'BL1/Preloader 初始化并加载 BL2', 2);

def('bl2_dram', () => {
  if (!needPhase(2,'先完成 BootROM')) return;
  if (!G.bl.bl1){ T.print('✗ 先 bl1_init', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.bl.bl2){ T.print('DRAM 已初始化。', 'warn'); return; }
  if (!G.powered.soc || !G.powered.ram){
    T.print('✗ DRAM 初始化失败：SoC 或 DRAM 电源轨没供电！', 'err'); G.wrongCmds++; cb.refresh(); return;
  }
  G.bl.bl2 = true;
  T.print('BL2 / SPL: 初始化 DRAM 控制器 ... 12 GB LPDDR5X @ 4266MHz', 'ok');
  T.print('BL2: PMIC 调压完成，关键外设就绪', 'ok');
  T.print('BL2: 加载并验证更完整的 Bootloader (BL3 / LK / ABL)', 'ok');
  cb.refresh();
}, 'BL2/SPL 初始化 DRAM 并调压', 2);

def('bl3_display', () => {
  if (!needPhase(2,'先完成 BootROM')) return;
  if (!G.bl.bl2){ T.print('✗ 先 bl2_dram', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.bl.bl3){ T.print('BL3 已初始化。', 'warn'); return; }
  G.bl.bl3 = true;
  // 显示初始化完成 → 此刻开机 logo 才上屏（之前一直是黑屏）
  SCR.setScreenMode('logo');
  T.print('BL3 / LK: 初始化显示（开机 logo 上屏）', 'ok');
  T.print('BL3: 初始化 USB / fastboot / 按键检测 / 启动菜单', 'ok');
  cb.refresh();
}, 'BL3 初始化显示与外设（logo 上屏）', 2);

def('slot_select', (args) => {
  if (!needPhase(2,'先完成 BootROM')) return;
  if (!G.bl.bl3){ T.print('✗ 先 bl3_display', 'err'); G.wrongCmds++; cb.refresh(); return; }
  const s = args[0] || '';
  if (s !== '_a' && s !== '_b'){
    T.print('✗ 用法：slot_select _a | _b', 'err'); G.wrongCmds++; cb.refresh(); return;
  }
  G.bl.slot = s;
  const k = s === '_a' ? 'a' : 'b';
  T.print(`BL3: 读取 A/B slot 元数据 → 选择 slot ${s}`, 'ok');
  T.print(`BL3: 活动槽位 slot_${k}，读取 boot_${k} / dtbo_${k} / vbmeta_${k}`, 'info');
  cb.refresh();
}, '选择 A/B 启动槽位（_a 或 _b）', 2);

def('avb_verify', () => {
  if (!needPhase(2,'先完成 BootROM')) return;
  if (!G.bl.slot){ T.print('✗ 先 slot_select _a', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.bl.avb){ T.print('AVB 已校验。', 'warn'); return; }
  G.bl.avb = true;
  T.print('BL3: AVB 2.0 / Verified Boot 校验:', 'info');
  for (const img of ['vbmeta','boot','dtbo','init_boot','vendor_boot','recovery']){
    T.print(`  ${img.padEnd(14)} ✔`, 'ok');
  }
  T.print('BL3: 哈希 / 签名链全部通过', 'ok');
  T.print('→ 使用「启动编辑器」填写 kernel / dtb / initramfs / cmdline，或 boot_auto 自动填写', 'dim');
  cb.grubEditor();
  cb.refresh();
}, 'AVB 2.0 校验（vbmeta / boot / dtbo / init_boot ...）', 2);

def('bl_boot', () => {
  if (!needPhase(2,'先完成 BootROM')) return;
  if (!G.bl.avb){ T.print('✗ 先 avb_verify', 'err'); G.wrongCmds++; cb.refresh(); return; }
  cb.grubEditor(true);
}, '打开 启动命令行', 2);

def('boot', () => {
  if (!needPhase(2,'先完成 BootROM')) return;
  if (!G.bl.avb){ T.print('✗ 先 avb_verify', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (!G.bl.kernel || !G.bl.dtb || !G.bl.initramfs || !G.bl.cmdline){
    T.print('✗ 启动命令不完整：需要 kernel / dtb / initramfs / cmdline', 'err');
    T.print('  打开「启动编辑器」逐行填写，或 boot_auto 一键填写', 'dim');
    G.wrongCmds++; cb.refresh(); return;
  }
  T.print('BL3: 解析内核镜像 / 设备树 / ramdisk', 'ok');
  T.print('BL3: 设置内核命令行 androidboot.* / SELinux / dm-verity 参数', 'ok');
  T.print('BL3: 跳转到内核入口 (aarch64 Image)', 'ok');
  setPhase(3);
}, '用编辑器里填好的 kernel/initramfs 启动内核', 2);

/* =========================================================
   阶段 3：Linux Kernel
   ========================================================= */
def('kernel_boot', () => {
  if (!needPhase(3,'先 boot 进入内核')) return;
  if (G.kernel.ok){ T.print('内核已启动。', 'warn'); return; }
  G.kernel.ok = true;
  T.print('Kernel: 解压并初始化 CPU / 内存管理 / 调度 / 中断 / 定时器', 'ok');
  T.print('Kernel: Linux 6.1.25-android14-11 (aarch64)', 'info');
  cb.refresh();
}, '内核解压与基础子系统初始化', 3);

def('kernel_parse_dtb', () => {
  if (!needPhase(3,'先 boot 进入内核')) return;
  if (!G.kernel.ok){ T.print('✗ 先 kernel_boot', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.kernel.dtb){ T.print('DTB 已解析。', 'warn'); return; }
  G.kernel.dtb = true;
  T.print('Kernel: 解析设备树（dtb / dtbo overlay）', 'ok');
  T.print('Kernel: 平台设备 → 存储 / USB / 显示 / 输入 / 网络 驱动', 'ok');
  cb.refresh();
}, '解析设备树并注册平台设备', 3);

def('kernel_mount_pseudo', () => {
  if (!needPhase(3,'先 boot 进入内核')) return;
  if (!G.kernel.ok){ T.print('✗ 先 kernel_boot', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.kernel.proc){ T.print('proc/sys/dev 已挂载。', 'warn'); return; }
  G.kernel.proc = true;
  T.print('Kernel: 挂载 proc / sys / dev (procfs, sysfs, devtmpfs)', 'ok');
  cb.refresh();
}, '挂载 proc / sys / dev', 3);

def('kernel_selinux_init', () => {
  if (!needPhase(3,'先 boot 进入内核')) return;
  if (!G.kernel.ok){ T.print('✗ 先 kernel_boot', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.kernel.selinux){ T.print('SELinux LSM 已初始化。', 'warn'); return; }
  G.kernel.selinux = true;
  T.print('Kernel: SELinux LSM 初始化（等待 /system 上策略）', 'ok');
  cb.refresh();
}, '初始化 SELinux LSM', 3);

def('kernel_mount_initramfs', () => {
  if (!needPhase(3,'先 boot 进入内核')) return;
  if (!G.kernel.ok){ T.print('✗ 先 kernel_boot', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.kernel.initramfs){ T.print('initramfs 已挂载。', 'warn'); return; }
  G.kernel.initramfs = true;
  T.print('Kernel: 挂载 initramfs / ramdisk 作为初始根文件系统', 'ok');
  T.print('Kernel: cpio 解压 → /init (first_stage_init)', 'ok');
  cb.refresh();
}, '挂载 initramfs 作为初始根', 3);

def('exec_init', () => {
  if (!needPhase(3,'先 boot 进入内核')) return;
  if (!G.kernel.initramfs){ T.print('✗ 先 kernel_mount_initramfs', 'err'); G.wrongCmds++; cb.refresh(); return; }
  G.kernel.execInit = true;
  T.print('Kernel: 执行 /init ...', 'ok');
  T.print('init: first_stage_init 启动', 'ok');
  setPhase(4);
}, '执行 ramdisk 的 /init 进入 first_stage_init', 3);

/* =========================================================
   阶段 4：first_stage_init
   ========================================================= */
def('super_setup', () => {
  if (!needPhase(4,'先 exec_init')) return;
  if (G.fs.super){ T.print('super 动态分区已解析。', 'warn'); return; }
  G.fs.super = true;
  T.print('init: 读取 fstab，解析 super 分区 metadata', 'ok');
  T.print('init: 创建 dm-linear 逻辑设备 → system / vendor / product / system_ext / odm', 'ok');
  cb.refresh();
}, '解析 super 动态分区，创建 dm-linear 逻辑设备', 4);

def('mount', (args) => {
  if (!needPhase(4,'先 exec_init')) return;
  if (!G.fs.super){ T.print('✗ 先 super_setup', 'err'); G.wrongCmds++; cb.refresh(); return; }
  const [dev, mp] = args;
  if (!dev || !mp){
    T.print('✗ 用法：mount <dev> <mountpoint>  例：mount system /system', 'err');
    G.wrongCmds++; cb.refresh(); return;
  }
  // 优先按挂载点精确匹配（super 下有多个逻辑分区，dev 同名）
  let part = S.PARTITIONS.find(p => p.mp === mp);
  if (!part) part = S.PARTITIONS.find(p => p.dev === dev);
  if (!part){
    T.print(`✗ 未知分区：${dev} → ${mp}（用 parts 查看 fstab）`, 'err'); G.wrongCmds++; cb.refresh(); return;
  }
  if (part.mp !== mp){
    T.print(`✗ mount 参数不匹配：${dev} 应该挂到 ${part.mp}，而不是 ${mp}`, 'err');
    G.wrongCmds++; cb.refresh(); return;
  }
  if (G.fs.mounted[part.mp]){ T.print(`${part.mp} 已经挂载了。`, 'warn'); return; }
  if (part.mp === '/data' && !G.fs.deUnlocked){
    T.print('✗ /data 是 FBE 加密的：先 fbe_de_key → fbe_mount_de 解锁 DE 部分', 'err');
    G.wrongCmds++; cb.refresh(); return;
  }
  G.fs.mounted[part.mp] = true;
  const opt = part.ro ? ',ro' : '';
  T.print(`init: mount -t ${part.fstype} ${part.dev}${opt} ${part.mp}  ✔`, 'ok');
  if (part.mp === '/system'){
    T.print('  → EROFS 只读，dm-verity / AVB 校验通过', 'dim');
    // /system 挂上了 → 有东西可以跑 bootanimation 了，此刻开始开机动画
    // （在此之前屏幕一直只是 boot logo）
    SCR.setScreenMode('anim');
    T.print('init: /system 就绪 → 启动开机动画 (bootanimation)', 'ok');
  }
  if (part.mp === '/data') T.print('  → F2FS + inlinecrypt，DE 部分已解锁', 'dim');
  cb.refresh();
  checkFsDone();
}, '挂载分区：mount <dev> <mountpoint>', 4);

def('ln', (args) => {
  if (!needPhase(4,'先 exec_init')) return;
  if (args[0] !== '-s'){ T.print('✗ 用法：ln -s <target> <link>', 'err'); G.wrongCmds++; cb.refresh(); return; }
  const target = args[1], link = args[2];
  if (!target || !link){
    T.print('✗ 用法：ln -s /system/system_ext /system_ext', 'err'); G.wrongCmds++; cb.refresh(); return;
  }
  const sl = S.SYMLINKS.find(x => (x.link === target && x.at === link) || x.at === link);
  if (!sl){
    T.print(`✗ 未知软链接目标：${link}（用 links 查看）`, 'err'); G.wrongCmds++; cb.refresh(); return;
  }
  if (G.fs.symlinks[sl.at]){ T.print(`${sl.at} 软链接已存在。`, 'warn'); return; }
  G.fs.symlinks[sl.at] = true;
  T.print(`ln -sf ${sl.link} ${sl.at}  ✔  (${sl.desc})`, 'ok');
  cb.refresh();
  checkFsDone();
}, '创建软链接：ln -s <target> <link>', 4);

def('fbe_de_key', () => {
  if (!needPhase(4,'先 exec_init')) return;
  if (!G.fs.mounted['/metadata']){
    T.print('✗ 先挂 /metadata（KeyMint / FBE 材料在它上面）', 'err'); G.wrongCmds++; cb.refresh(); return;
  }
  if (G.fs.deKey){ T.print('DE 密钥已派生。', 'warn'); return; }
  G.fs.deKey = true;
  T.print('vold: 与 keystore2 / KeyMint 交互 → 从硬件安全模块派生 DE 密钥', 'ok');
  T.print('vold: DE 密钥（Device Encrypted）就绪', 'ok');
  cb.refresh();
}, '从 KeyMint 派生 DE 密钥', 4);

def('fbe_mount_de', () => {
  if (!needPhase(4,'先 exec_init')) return;
  if (!G.fs.deKey){ T.print('✗ 先 fbe_de_key', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.fs.deUnlocked){ T.print('DE 已解锁。', 'warn'); return; }
  G.fs.deUnlocked = true;
  T.print('vold: 解锁 /data 的 DE 部分 → 挂载 /data (F2FS, inlinecrypt)', 'ok');
  T.print('vold: CE 部分要等用户输入锁屏密码后派生 CE 密钥解锁', 'dim');
  cb.refresh();
  checkFsDone();
}, '用 DE 密钥解锁 /data 的 DE 部分', 4);

def('apex_activate', () => {
  if (!needPhase(4,'先 exec_init')) return;
  if (G.fs.apex){ T.print('APEX 已激活。', 'warn'); return; }
  G.fs.apex = true;
  T.print('apexd-bootstrap: 为 APEX 创建 loop 设备与 device-mapper 块设备', 'ok');
  T.print('apexd: 挂载 /apex/com.android.art@330000000 /apex/com.android.tethering@...', 'ok');
  cb.refresh();
  checkFsDone();
}, '激活基础 APEX（loop + device-mapper）', 4);

def('switch_root', () => {
  if (!needPhase(4,'先 exec_init')) return;
  if (!G.fs.mounted['/system']){ T.print('✗ /system 还没挂载', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (!G.fs.apex){ T.print('✗ 先 apex_activate', 'err'); G.wrongCmds++; cb.refresh(); return; }
  G._switchedRoot = true;
  T.print('first_stage_init: switch_root → /system', 'ok');
  T.print('init: 执行 /system/bin/init（second_stage）', 'ok');
  setPhase(5);
}, '根文件系统从 ramdisk 切换到 /system', 4);

function checkFsDone(){
  const need = ['/system','/vendor','/product','/system_ext','/odm','/metadata','/data'];
  const allM = need.every(m => G.fs.mounted[m]);
  const allL = S.SYMLINKS.every(s => G.fs.symlinks[s.at]);
  if (allM && allL && G.fs.deUnlocked && G.fs.apex && !G.fs._ready){
    G.fs._ready = true;
    T.print('✔ 第一阶段全部就绪：可以 switch_root /system 了', 'ok');
  }
}