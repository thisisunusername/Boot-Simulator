/* =========================================================
   commands2.js — 第二部分：阶段 5~9 + 命令分发 + 补全
   （作为 commands.js 的续写，import 它并追加命令表）
   ========================================================= */
import * as S from './state.js';
import * as T from './terminal.js';
import * as SCR from './screen.js';
import { CMDS, G, cb, setPhase, needPhase, resumePendingPhase } from './commands.js';
import * as FLT from './faults.js';

function def(name, fn, desc, phase){
  CMDS[name] = { fn, desc: desc||'', phase: phase ?? -1 };
}

/* =========================================================
   阶段 5：second_stage_init
   ========================================================= */
def('selinux_setup', () => {
  if (!needPhase(5,'先 switch_root')) return;
  if (G.init.selinux){ T.print('SELinux 策略已加载。', 'warn'); return; }
  G.init.selinux = true;
  T.print('init: 编译 / 加载 SELinux 策略 → /sys/fs/selinux', 'ok');
  T.print('init: setenforce 1 → Enforcing', 'ok');
  cb.refresh();
}, '加载 SELinux 策略并进入 Enforcing', 5);

def('setenforce', (args) => {
  if (!G.init.selinux){ T.print('✗ 先 selinux_setup', 'err'); G.wrongCmds++; cb.refresh(); return; }
  const v = args[0];
  if (v === '1' || v === 'Enforcing') T.print('SELinux: Enforcing ✓', 'ok');
  else if (v === '0' || v === 'Permissive'){
    G.wrongCmds++;
    T.print('SELinux: Permissive — ⚠ 不安全（但仍可继续）', 'warn');
  } else T.print('用法：setenforce 1 | 0', 'err');
  cb.refresh();
}, 'setenforce 1（进入 Enforcing）', 5);

def('second_stage', () => {
  if (!needPhase(5,'先 switch_root')) return;
  if (!G.init.selinux){ T.print('✗ 先 selinux_setup', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.init.secondStage){ T.print('second_stage 已进入。', 'warn'); return; }
  G.init.secondStage = true;
  T.print('init: 进入 second_stage', 'ok');
  T.print('init: 动作队列 → 按触发器启动 native 守护进程', 'ok');
  T.print('init: 解析 /system/etc/init/*.rc  /vendor/etc/init/*.rc  /odm/etc/init/*.rc', 'ok');
  T.print('下一步：rc_list 查看 rc 文件，然后 rc_load <文件> 一个一个加载', 'dim');
  cb.refresh();
}, '进入 second_stage，准备解析 rc 文件', 5);

def('rc_list', () => {
  if (!needPhase(5,'先 switch_root')) return;
  T.print('rc 文件列表：', 'info');
  for (const r of S.RC_FILES){
    const on = G.init.rcLoaded[r.f];
    T.print(`  ${on?'●':'○'} ${r.f}  — ${r.desc}`, on?'ok':'dim');
  }
  T.print('用 rc_load <文件路径> 加载。', 'dim');
}, '列出所有待加载的 rc 文件', 5);

def('rc_load', (args) => {
  if (!needPhase(5,'先 switch_root')) return;
  if (!G.init.secondStage){ T.print('✗ 先 second_stage', 'err'); G.wrongCmds++; cb.refresh(); return; }
  const f = args[0];
  if (!f){ T.print('✗ 用法：rc_load /system/etc/init/hw/init.rc', 'err'); G.wrongCmds++; cb.refresh(); return; }
  const r = S.RC_FILES.find(x => x.f === f || x.f.endsWith('/'+f));
  if (!r){ T.print(`✗ 找不到 rc 文件：${f}（先 rc_list 看看）`, 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.init.rcLoaded[r.f]){ T.print(`${r.f} 已加载。`, 'warn'); return; }
  G.init.rcLoaded[r.f] = true;
  T.print(`init: 解析 ${r.f}  — ${r.desc}`, 'ok');
  const svcs = servicesForRc(r.f);
  if (svcs.length) T.print('  → 定义服务: ' + svcs.join(', '), 'dim');
  cb.refresh();
  if (Object.keys(G.init.rcLoaded).length === S.RC_FILES.length){
    T.print('✔ 全部 rc 文件已加载，可以 start 服务了（用 services 查看）', 'ok');
  }
}, '加载一个 rc 文件：rc_load <路径>', 5);

function servicesForRc(f){
  const map = {
    'init.rc': ['ueventd','logd','servicemanager','vold','installd','apexd','lmkd','statsd','traced','tombstoned','adbd','system_suspend'],
    'init.usb.rc': ['adbd'],
    'init.qcom.rc': ['healthd','storaged'],
    'logd.rc': ['logd'],
    'servicemanager.rc': ['servicemanager'],
    'vold.rc': ['vold'],
    'surfaceflinger.rc': ['surfaceflinger'],
    'audioserver.rc': ['audioserver'],
    'zygote64.rc': ['zygote']
  };
  for (const k in map){ if (f.endsWith(k)) return map[k]; }
  return [];
}

def('services', (args) => {
  const sub = args[0];
  if (sub === 'java'){
    T.print('Java 框架服务（SystemServer）：', 'info');
    T.print(' Bootstrap: ' + S.BOOTSTRAP_SERVICES.map(x =>
      (G.systemserver.bootstrap[x.s]?'●':'○') + x.a).join(' '), 'info');
    T.print(' Core: ' + S.CORE_SERVICES.map(x =>
      (G.systemserver.core[x.s]?'●':'○') + x.a).join(' '), 'info');
    return;
  }
  if (sub === 'sysui' || sub === 'ui'){
    T.print('SystemUI 部件: ' + S.SYSTEM_UI_PARTS.map(x =>
      (G.sysui.parts[x]?'●':'○') + x).join(' '), 'info');
    T.print('系统应用: ' + S.SYSTEM_APPS.map(x =>
      (G.sysui.apps[x]?'●':'○') + x).join(' '), 'info');
    return;
  }
  T.print('native 服务：', 'info');
  for (const sv of S.NATIVE_SERVICES){
    const on = G.init.services[sv.s];
    T.print(`  ${on?'●':'○'} ${sv.s.padEnd(16)} ${sv.d}`, on?'ok':'dim');
  }
  T.print('用 start <服务名> 启动。', 'dim');
}, '列出 native / java / sysui 服务及状态', 5);

def('start', (args) => {
  if (!needPhase(5,'先 switch_root')) return;
  if (!G.init.secondStage){ T.print('✗ 先 second_stage', 'err'); G.wrongCmds++; cb.refresh(); return; }
  const name = args[0];
  if (!name){ T.print('✗ 用法：start <服务名>（如 start ueventd）', 'err'); G.wrongCmds++; cb.refresh(); return; }

  if (name === 'zygote' || name === 'zygote64'){ return startZygote(); }

  const sv = S.NATIVE_SERVICES.find(x => x.s === name);
  if (!sv){ T.print(`✗ 未知服务：${name}（用 services 查看）`, 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.init.services[sv.s]){ T.print(`${sv.s} 已在运行。`, 'warn'); return; }

  // servicemanager 必须最先（除了 ueventd/logd）
  if (!['servicemanager','ueventd','logd'].includes(sv.s) && !G.init.services.servicemanager){
    T.print('✗ servicemanager 还没起：Binder 注册中心必须最先运行', 'err');
    G.wrongCmds++; cb.refresh(); return;
  }
  // 关键依赖：surfaceflinger 需要 vold（挂载 /data）
  if (sv.s === 'surfaceflinger' && !G.init.services.vold){
    T.print('✗ surfaceflinger 依赖 vold / servicemanager，先 start vold', 'err');
    G.wrongCmds++; cb.refresh(); return;
  }
  if (sv.s === 'apexd' && !G.init.services.vold){
    T.print('✗ apexd 需要 vold 已启动', 'err'); G.wrongCmds++; cb.refresh(); return;
  }

  G.init.services[sv.s] = true;
  T.print(`init: start ${sv.s} — ${sv.d} ✔`, 'ok');
  cb.refresh();

  if (Object.keys(G.init.services).length === S.NATIVE_SERVICES.length){
    T.print('✔ 所有 native 守护进程已启动', 'ok');
    T.print('下一步：zygote_start（或 start zygote64）', 'dim');
  }
}, '启动一个 native 服务：start <服务名>', 5);

/* ---------- Zygote ---------- */
function startZygote(){
  if (!G.init.services.servicemanager){
    T.print('✗ 需要 servicemanager 先启动', 'err'); G.wrongCmds++; cb.refresh(); return;
  }
  if (G.zygote.ok){ T.print('Zygote 已在运行。', 'warn'); return; }
  G.zygote.ok = true;
  T.print('/system/bin/app_process64 --zygote --start-system-server', 'info');
  T.print('init: start zygote  ✔ (pid 412, uid 0)', 'ok');
  setPhase(6);
}

def('zygote_start', () => { startZygote(); }, '启动 zygote（= start zygote64）', 5);

def('zygote_init_art', () => {
  if (!G.zygote.ok){ T.print('✗ 先 zygote_start', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.zygote.art){ T.print('ART 已初始化。', 'warn'); return; }
  G.zygote.art = true;
  T.print('Zygote: 创建 ART 虚拟机 (runtime.cc)', 'ok');
  T.print('Zygote: 加载 Bionic / libc / libart', 'ok');
  T.print('Zygote: 加载 boot classpath、预加载类和资源 (boot.art / boot.oat)', 'ok');
  T.print('Zygote: 启动 JIT / AOT 运行时', 'ok');
  T.print('Zygote: 设置 Binder 线程池、Unix socket (zygote)', 'ok');
  cb.refresh();
}, 'Zygote 初始化 ART 运行时', 6);

def('zygote_preload', () => {
  if (!G.zygote.art){ T.print('✗ 先 zygote_init_art', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.zygote.preload){ T.print('预加载已完成。', 'warn'); return; }
  G.zygote.preload = true;
  T.print('Zygote: 预加载 3000+ 类与常用资源 ... 完成 (2.3s)', 'ok');
  T.print('Zygote: 监听 /dev/socket/zygote ✔', 'ok');
  cb.refresh();
}, '预加载类与资源，监听 zygote socket', 6);

def('zygote_fork_systemserver', () => {
  if (!G.zygote.preload){ T.print('✗ 先 zygote_preload', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.zygote.forked){ T.print('system_server 已 fork。', 'warn'); return; }
  G.zygote.forked = true;
  T.print('Zygote: fork() → system_server (pid 523)', 'ok');
  T.print('Zygote: 后续所有 App 进程都由它 fork，复用预加载的 ART 与框架类', 'dim');
  cb.refresh();
  setPhase(7);
}, 'fork 出 system_server', 6);

/* =========================================================
   阶段 7：SystemServer
   ========================================================= */
def('systemserver_main', () => {
  if (!G.zygote.forked){ T.print('✗ 先 zygote_fork_systemserver', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.systemserver.ok){ T.print('SystemServer 已进入 main()。', 'warn'); return; }
  G.systemserver.ok = true;
  T.print('system_server: 进入 SystemServer.main()', 'ok');
  T.print('system_server: 按阶段启动 Binder 服务', 'ok');
  T.print('→ 引导服务：start-service ActivityManagerService ...', 'dim');
  T.print('→ 核心服务：start-service BatteryService ...', 'dim');
  cb.refresh();
}, '进入 SystemServer.main()', 7);

def('start-service', (args) => {
  if (!G.systemserver.ok){ T.print('✗ 先 systemserver_main', 'err'); G.wrongCmds++; cb.refresh(); return; }
  const name = args[0];
  if (!name){ T.print('✗ 用法：start-service ActivityManagerService', 'err'); G.wrongCmds++; cb.refresh(); return; }
  const bs = S.BOOTSTRAP_SERVICES.find(x => x.s === name);
  const core = S.CORE_SERVICES.find(x => x.s === name);
  if (!bs && !core){
    T.print(`✗ 未知的 Java 服务：${name}（services java 查看列表）`, 'err');
    G.wrongCmds++; cb.refresh(); return;
  }
  // 引导服务要先于核心服务
  if (core && Object.keys(G.systemserver.bootstrap).length < S.BOOTSTRAP_SERVICES.length){
    T.print('✗ 引导服务（Bootstrap）还没启动完，先启动 ActivityManagerService 等', 'err');
    G.wrongCmds++; cb.refresh(); return;
  }
  // AMS 必须第一个
  if (bs && bs.s !== 'ActivityManagerService' && !G.systemserver.bootstrap.ActivityManagerService){
    T.print('✗ ActivityManagerService 必须是第一个启动的引导服务', 'err');
    G.wrongCmds++; cb.refresh(); return;
  }
  if (bs){
    if (G.systemserver.bootstrap[bs.s]){ T.print(`${bs.a} 已启动。`, 'warn'); return; }
    G.systemserver.bootstrap[bs.s] = true;
    T.print(`system_server: 启动引导服务 ${bs.s} (${bs.a}) ✔`, 'ok');
  } else {
    if (G.systemserver.core[core.s]){ T.print(`${core.a} 已启动。`, 'warn'); return; }
    G.systemserver.core[core.s] = true;
    T.print(`system_server: 启动核心服务 ${core.s} (${core.a}) ✔`, 'ok');
  }
  cb.refresh();
  const bDone = Object.keys(G.systemserver.bootstrap).length === S.BOOTSTRAP_SERVICES.length;
  const cDone = Object.keys(G.systemserver.core).length === S.CORE_SERVICES.length;
  if (bDone && cDone && !G.systemserver._done){
    G.systemserver._done = true;
    T.print('✔ 所有 Java 框架服务已注册到 servicemanager', 'ok');
    T.print('✔ SystemServer 启动完成，发出系统就绪信号，AMS 准备启动 Home/Launcher', 'ok');
  }
}, '启动一个 Java 服务：start-service <名称>', 7);

def('boot_completed', () => {
  if (!G.systemserver._done){ T.print('✗ SystemServer 服务还没起完', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.bootCompleted){ T.print('BOOT_COMPLETED 已发送。', 'warn'); return; }
  G.bootCompleted = true;
  T.print('AMS: 发出 ACTION_BOOT_COMPLETED 前的系统就绪信号', 'ok');
  T.print('AMS: 准备启动 Home / Launcher', 'ok');
  setPhase(8);
}, '发出 BOOT_COMPLETED，开机流程结束', 7);

/* =========================================================
   阶段 8：SystemUI / Launcher3
   ========================================================= */
def('systemui_start', () => {
  if (!G.bootCompleted){ T.print('✗ 先 boot_completed', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.sysui.ok){ T.print('SystemUI 已启动。', 'warn'); return; }
  G.sysui.ok = true;
  T.print('SystemUI: 启动 (com.android.systemui)', 'ok');
  T.print('SystemUI: 启动 StatusBar / Keyguard / NavigationBar / NotificationShade', 'ok');
  T.print('SystemUI: 启动 QuickSettings / Recents / VolumeUI / HeadsUp ...', 'ok');
  T.print('→ systemui_part <名称> 可以逐个启动各部件', 'dim');
  cb.refresh();
}, '启动 SystemUI', 8);

def('systemui_part', (args) => {
  if (!G.sysui.ok){ T.print('✗ 先 systemui_start', 'err'); G.wrongCmds++; cb.refresh(); return; }
  const n = args[0];
  if (!n){ T.print('用法：systemui_part StatusBar', 'err'); G.wrongCmds++; cb.refresh(); return; }
  const p = S.SYSTEM_UI_PARTS.find(x => x === n || x.toLowerCase() === n.toLowerCase());
  if (!p){ T.print(`✗ 未知 SystemUI 部件：${n}（services sysui 查看）`, 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.sysui.parts[p]){ T.print(`${p} 已启动。`, 'warn'); return; }
  G.sysui.parts[p] = true;
  T.print(`SystemUI: ${p} ✔`, 'ok');
  cb.refresh();
  checkSysui();
}, '启动一个 SystemUI 部件：systemui_part <名称>', 8);

def('launcher_start', () => {
  if (!G.sysui.ok){ T.print('✗ 先 systemui_start', 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.sysui.launcher){ T.print('Launcher3 已在运行。', 'warn'); return; }
  G.sysui.launcher = true;
  T.print('AMS: 启动 Home Intent → Launcher3', 'ok');
  T.print('Launcher3: 加载桌面图标 / 文件夹 / 小部件 / 搜索', 'ok');
  SCR.setDesktopApps([
    {n:'Phone',c:'#2de28a'},{n:'Messages',c:'#3aa0ff'},{n:'Camera',c:'#ff8a5a'},
    {n:'Browser',c:'#8f6bff'},{n:'Gallery',c:'#2de0c8'},{n:'Clock',c:'#f5c451'},
    {n:'Settings',c:'#5a7f9f'},{n:'Music',c:'#ff6b9a'},{n:'Files',c:'#f59e2d'},
    {n:'Calendar',c:'#4f8bff'},{n:'Maps',c:'#3ecf6e'},{n:'Notes',c:'#d0a03a'}
  ]);
  cb.refresh();
  checkSysui();
}, '启动 Launcher3 桌面', 8);

def('app_start', (args) => {
  if (!G.sysui.ok){ T.print('✗ 先 systemui_start', 'err'); G.wrongCmds++; cb.refresh(); return; }
  const n = args[0];
  if (!n){ T.print('用法：app_start Settings', 'err'); G.wrongCmds++; cb.refresh(); return; }
  const a = S.SYSTEM_APPS.find(x => x === n || x.toLowerCase() === n.toLowerCase());
  if (!a){ T.print(`✗ 未知系统应用：${n}（services sysui 查看）`, 'err'); G.wrongCmds++; cb.refresh(); return; }
  if (G.sysui.apps[a]){ T.print(`${a} 已启动。`, 'warn'); return; }
  G.sysui.apps[a] = true;
  T.print(`AMS: 启动 ${a} ✔`, 'ok');
  cb.refresh();
  checkSysui();
}, '启动一个系统应用：app_start <名称>', 8);

function checkSysui(){
  const allParts = S.SYSTEM_UI_PARTS.every(x => G.sysui.parts[x]);
  const allApps = S.SYSTEM_APPS.every(x => G.sysui.apps[x]);
  if (allParts && allApps && G.sysui.launcher && !G.sysui._done){
    G.sysui._done = true;
    T.print('✔ SystemUI、Launcher3 与系统应用全部启动完毕', 'ok');
    T.print('现在屏幕是锁屏：输入 123456 解锁（unlock 123456）', 'ok');
  }
  if (G.sysui.launcher) {
    // 桌面已出现，但还没解锁 -> 屏幕仍在锁屏
  }
}

def('boot_auto', () => {
  if (!needPhase(2,'先完成 BootROM')) return;
  if (!G.bl.avb){ T.print('✗ 先 avb_verify', 'err'); G.wrongCmds++; cb.refresh(); return; }
  G.bl.kernel = true; G.bl.dtb = true; G.bl.initramfs = true; G.bl.cmdline = true;
  G['__grub_kernel'] = 'kernel';
  G['__grub_dtb'] = '/boot/dtb/qcom/sm8650.dtb';
  G['__grub_initramfs'] = '/init_boot/initramfs.cpio.gz';
  G['__grub_cmdline'] = 'console=ttyMSM0,115200n8 androidboot.hardware=qcom init=/init ' +
    'androidboot.verifiedbootstate=green androidboot.selinux=enforcing dm-verity=1';
  T.print('启动命令行: linux  kernel', 'cmd');
  T.print('启动命令行: dtb    /boot/dtb/qcom/sm8650.dtb', 'cmd');
  T.print('启动命令行: initrd /init_boot/initramfs.cpio.gz', 'cmd');
  T.print('启动命令行: cmdline console=ttyMSM0,115200n8 androidboot.hardware=qcom init=/init ...', 'cmd');
  T.print('启动命令行: 启动命令已就绪，输入 boot 跳转内核', 'ok');
  cb.refresh();
}, '一键填写启动命令行（省事，会少一点评分）', 2);

/* =========================================================
   阶段 9：解锁 → 通关
   ========================================================= */
def('unlock', (args) => {
  if (!G.bootCompleted){ T.print('✗ 还没 boot_completed', 'err'); G.wrongCmds++; cb.refresh(); return; }
  const pw = args[0] || '';
  if (pw !== '123456'){
    T.print('✗ 密码错误。提示：锁屏密码是 123456', 'err');
    G.wrongCmds++; cb.refresh(); return;
  }
  doUnlock();
}, '输入锁屏密码解锁：unlock 123456', 8);

export function doUnlock(){
  if (G.unlocked) return;
  G.unlocked = true;
  T.print('KeyMint: 派生 CE 密钥 → vold 解锁 CE 存储', 'ok');
  T.print('vold: CE 存储已解锁，应用私有数据可访问', 'ok');
  T.print('AMS: 触发用户解锁后的广播与服务启动', 'ok');
  T.print('系统发出 BOOT_COMPLETED → 开机流程结束', 'ok');
  SCR.setScreenMode('desktop');
  SCR.setUnlockDigits('');
  setPhase(9);
  cb.refresh();
  gc_startWinCountdown();
}

/* 通关倒计时（2 秒） */
let winTimer = null;
export function gc_startWinCountdown(){
  if (winTimer) clearTimeout(winTimer);
  winTimer = setTimeout(() => {
    cb.win && cb.win();
  }, 2000);
}

/* 判断这次输入是不是这条故障的「修复命令」
   —— 比对命令名 + 参数（避免 power_on soc 也算修好缺轨） */
function fixMatches(f, name, args){
  if (!f || !f.fix) return false;
  const fp = f.fix.split(/\s+/);
  if (fp[0] !== name) return false;
  if (fp.length <= 1) return true;           // 命令本身没有参数
  /* 有参数时要求前几个参数一致（如 power_on ram / mount system /system） */
  for (let i = 1; i < fp.length; i++){
    if ((args[i-1] || '') !== fp[i]) return false;
  }
  return true;
}

/* =========================================================
   命令分发
   ========================================================= */
export function execCommand(raw){
  const line = String(raw||'').trim();
  if (!line) return;
  T.printCmd(line);
  const parts = line.split(/\s+/);
  const name = parts[0];
  const args = parts.slice(1);

  // 特殊：power 相关
  if (name === 'power' && args[0] === 'on'){ return execCommand('power_on ' + args[1]); }

  /* ---------- 故障拦截 ----------
     设备卡在故障状态时：
       · 允许「修复命令」和查看类命令通过
       · 其它一切命令都被挡住，并告诉玩家怎么修 */
  if (FLT.activeFault()){
    const f = FLT.activeFault();
    const isFix = fixMatches(f, name, args);
    const isReadOnly = ['fault','fix','help','mode','fault_inject','ls','parts','links','services'].includes(name);
    if (!isFix && !isReadOnly){
      T.print(`✗ 设备故障中（${f.title}）—— 这条命令没用，先把故障修好`, 'err');
      if (f.fix) T.print(`  修复命令：<code>${f.fix}</code>（${f.fixTip}）`, 'info');
      else       T.print('  ' + (f.fixTip || '只能「重来」'), 'info');
      cb.refresh();
      return;
    }
  }

  const cmd = CMDS[name];
  if (!cmd){
    G.wrongCmds++;
    T.print(`✗ 未知命令：${name}（输入 help 查看可用命令）`, 'err');
    cb.refresh();
    return;
  }
  if (cmd.phase >= 0 && cmd.phase > G.phase && G.phase >= 0){
    G.wrongCmds++;
    T.print(`✗ 现在还不能用 ${name}：它在阶段「${S.PHASES[cmd.phase].name}」才可用`, 'err');
    cb.refresh();
    return;
  }
  const beforeFault = FLT.activeFault();
  try {
    cmd.fn(args);
  } catch(e){
    T.print('✗ 命令执行出错：' + e.message, 'err');
    console.error(e);
  }
  /* 修复成功了？—— 命令执行前有故障、执行后没了 */
  if (beforeFault && !FLT.activeFault()){
    T.print(`✔ 故障已排除：${beforeFault.title}`, 'ok');
    T.print('→ 继续往下走', 'dim');
    if (cb.toast) cb.toast('✔ 故障已修复', 'good');
    /* 把刚才被故障顶掉的那一步补上（例如 bootrom_jump 被拦在阶段1） */
    setTimeout(() => { resumePendingPhase(); cb.refresh(); }, 400);
  }
  cb.refresh();
}

/* =========================================================
   补全：根据当前前缀给候选
   ========================================================= */
export function completionCandidates(prefix){
  const out = [];
  if (!prefix || !prefix.includes(' ')){
    // 命令名
    for (const [k,v] of Object.entries(CMDS)){
      if (k.startsWith(prefix) && (v.phase < 0 || v.phase <= G.phase)){
        out.push({ cmd:k, desc:v.desc });
      }
    }
    return out.slice(0, 12);
  }
  const sp = prefix.indexOf(' ');
  const cmd = prefix.slice(0, sp);
  const arg = prefix.slice(sp+1);

  // 参数补全
  if (cmd === 'mount'){
    if (!arg.includes(' ')){
      S.PARTITIONS.forEach(p => {
        if (p.dev.startsWith(arg)) out.push({cmd:'mount ' + p.dev + ' ' + p.mp, desc:p.note});
      });
    }
  } else if (cmd === 'ln'){
    S.SYMLINKS.forEach(s => {
      const full = `ln -s ${s.link} ${s.at}`;
      if (full.includes(arg)) out.push({cmd:full, desc:s.desc});
    });
  } else if (cmd === 'rc_load'){
    S.RC_FILES.forEach(r => {
      if (r.f.includes(arg)) out.push({cmd:'rc_load ' + r.f, desc:r.desc});
    });
  } else if (cmd === 'start'){
    S.NATIVE_SERVICES.forEach(s => {
      if (s.s.startsWith(arg)) out.push({cmd:'start ' + s.s, desc:s.d});
    });
  } else if (cmd === 'start-service'){
    S.BOOTSTRAP_SERVICES.concat(S.CORE_SERVICES).forEach(x => {
      if (x.s.toLowerCase().startsWith(arg.toLowerCase())) out.push({cmd:'start-service ' + x.s, desc:x.a});
    });
  } else if (cmd === 'systemui_part'){
    S.SYSTEM_UI_PARTS.forEach(p => {
      if (p.toLowerCase().startsWith(arg.toLowerCase())) out.push({cmd:'systemui_part ' + p, desc:''});
    });
  } else if (cmd === 'app_start'){
    S.SYSTEM_APPS.forEach(p => {
      if (p.toLowerCase().startsWith(arg.toLowerCase())) out.push({cmd:'app_start ' + p, desc:''});
    });
  } else if (cmd === 'power_on'){
    const map = { soc:'VDD_CORE', ram:'VDD_DRAM', ufs:'VDD_UFS', pmic:'VDD_PMIC',
      charger:'VDD_CHG', audio:'VDD_AUDIO', pa:'VDD_RF', cam:'VDD_CAM' };
    Object.keys(map).forEach(k => {
      if (k.startsWith(arg)) out.push({cmd:'power_on ' + k, desc:map[k]});
    });
  } else if (cmd === 'slot_select'){
    ['_a','_b'].forEach(s => {
      if (s.startsWith(arg)) out.push({cmd:'slot_select ' + s, desc:''});
    });
  } else if (cmd === 'bootrom_load'){
    ['bl1','preloader','spl'].forEach(s => {
      if (s.startsWith(arg)) out.push({cmd:'bootrom_load ' + s, desc:''});
    });
  } else if (cmd === 'services'){
    ['java','sysui'].forEach(s => {
      if (s.startsWith(arg)) out.push({cmd:'services ' + s, desc:''});
    });
  } else if (cmd === 'unlock'){
    out.push({cmd:'unlock 123456', desc:'锁屏密码'});
  }
  return out.slice(0, 12);
}
/* =========================================================
   GM 自动模式：按阶段给出「尚未完成的第一条命令」
   ========================================================= */
/* 返回 [ {ok, cmd} ... ] —— 顺序与提示面板一致 */
export function stageTodoCmds(phase){
  const out = [];
  const add = (ok, cmd) => out.push({ ok: !!ok, cmd });
  const G = S.G;
  if (phase === 0){
    for (const p of S.POWER_PARTS) add(G.powered[p.id], 'power_on ' + p.id);
  } else if (phase === 1){
    add(G.bootrom.init, 'bootrom_init');
    add(G.bootrom.loaded, 'bootrom_load bl1');
    add(G.bootrom.verified, 'bootrom_verify');
    add(G.bootrom.tee, 'tee_init');
    add(G.bootrom.ok, 'bootrom_jump');
  } else if (phase === 2){
    add(G.bl.bl1, 'bl1_init');
    add(G.bl.bl2, 'bl2_dram');
    add(G.bl.bl3, 'bl3_display');
    add(G.bl.slot, 'slot_select _a');
    add(G.bl.avb, 'avb_verify');
    add(G.bl.kernel && G.bl.dtb && G.bl.initramfs && G.bl.cmdline, 'boot_auto');
    add(G.bl.cmdline, 'boot');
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
    for (const s of S.SYMLINKS) add(G.fs.symlinks[s.at], 'ln -s ' + s.link + ' ' + s.at);
    add(G.fs.apex, 'apex_activate');
    add(G._switchedRoot, 'switch_root');
  } else if (phase === 5){
    add(G.init.selinux, 'selinux_setup');
    add(G.init.secondStage, 'second_stage');
    for (const r of S.RC_FILES) add(G.init.rcLoaded[r.f], 'rc_load ' + r.f);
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
  return out;
}

/* 自动模式用：执行一条该阶段「尚未完成」的命令；返回 true 表示做了一步 */
export function autoNext(){
  const G = S.G;
  /* 有未修复的故障 → 尝试修复命令 */
  if (FLT.activeFault()){
    const f = FLT.activeFault();
    if (f.fix) { execCommand(f.fix); return true; }
    return false;
  }
  const phase = Math.max(0, G.phase);
  const todo = stageTodoCmds(phase);
  const next = todo.find(x => !x.ok);
  if (next){ execCommand(next.cmd); return true; }
  /* 本阶段都做完了 → 推到下一阶段 */
  if (phase < 9){
    try { setPhase(phase + 1); return true; } catch(e){ return false; }
  }
  return false;
}
