/* =========================================================
   faults.js — 难度模式 + 硬件 / 系统故障系统

   模式：
     'normal' —— 不会触发任何故障（原版体验）
     'hard'   —— 每个阶段之间都有概率「中招」，中招后开机失败，
                 必须先修好（修好 = 继续，修不好 = 重来）

   设计：
     · 故障按「阶段」挂载：某个阶段完成、要往后走的那一刻掷骰子，
       命中就在这个阶段挂一个 fault。
     · 故障分两类：
         blocking   —— 挡住后面的阶段（必须修复才能继续）
         soft       —— 不挡路，但会严重降评分
     · 修复手段：多数故障敲一条命令就能修（fix 字段）；
       少数（PMIC 烧了）只能「重来」。
     · 每个故障都带 hint：💡 提示里能看到怎么救。
   ========================================================= */

/* ---------------- 难度模式 ---------------- */
export const MODES = {
  normal: {
    id: 'normal',
    name: 'Normal',
    cn: '普通',
    desc: '不会触发任何故障，按流程一步步把手机点亮。',
    rate: 0,          /* 每个阶段触发故障的概率 */
    maxFaults: 0,
    scoreMul: 1.00    /* 评分系数 */
  },
  hard: {
    id: 'hard',
    name: 'Hard',
    cn: '困难',
    desc: '每个阶段都可能出硬件 / 镜像故障：可能烧板、校验失败、卡开机动画。',
    rate: 0.55,       /* 每个阶段触发故障的概率 */
    maxFaults: 4,     /* 一局最多触发几次 */
    scoreMul: 1.12    /* 评分系数（活下来值得奖励） */
  }
};

export const MODE = { id: 'normal' };
/* GM 调试覆盖：rateOverride = 覆盖概率(0..1) / ignore = 无视故障 */
export const GM_OVR = { rate: null, ignore: false };
export function setRateOverride(v){ GM_OVR.rate = (v == null) ? null : Math.max(0, Math.min(1, v)); }
export function setIgnore(on){ GM_OVR.ignore = !!on; }


export function modeDef(){
  return MODES[MODE.id] || MODES.normal;
}
export function isHard(){ return MODE.id === 'hard'; }
export function setMode(id){
  MODE.id = MODES[id] ? id : 'normal';
  return MODE.id;
}

/* =========================================================
   故障库

   phase      —— 在哪个阶段「完成时」可能触发
   prob       —— 在候选里的抽取权重
   blocking   —— true = 挡住后续阶段
   title      —— 一句话标题
   detail     —— 详细说明（故障面板 / 提示里显示）
   fix        —— 修复用的命令（null = 只能「重来」）
   fixTip     —— 告诉玩家怎么救
   screen     —— 屏幕上要切到什么状态（screen.js 认这个 key）
   log        —— 触发时往终端里刷的红色日志
   ========================================================= */
export const FAULTS = [
  /* ---------- 阶段 0：PMIC 上电 ---------- */
  {
    id: 'pmic_burn',
    phase: 0,
    prob: 1.0,
    blocking: true,
    title: 'PMIC 烧了',
    detail: '电源轨输出对地短路 → PMIC 过流冒烟。芯片物理损坏，软件救不回来。',
    fix: null,
    fixTip: '没有任何软件手段可以修复 —— 只能点「重来」换一台机器。',
    screen: 'death',
    log: [
      '✗ PMIC: VDD_CORE 输出对地短路 — 输出电流 > 3.2 A',
      '✗ PMIC: 过流保护 (OCP) 触发，结温 118 ℃',
      '✗ PMIC: 冒烟了。电源轨无输出，SoC 无法释放复位。'
    ]
  },

  /* ---------- 阶段 1：BootROM ---------- */
  {
    id: 'rail_missing',
    phase: 1,
    prob: 1.0,
    blocking: true,
    title: '缺轨：DRAM 电源轨没起来',
    detail: 'VDD_DRAM 这条轨没使能 → DRAM 没电 → 后面的 bl2_dram 必然失败。',
    fix: 'power_on ram',
    fixTip: '缺的是 DRAM 的电源轨。回 PMIC 面板（或 power 查看状态）把它点亮：power_on ram',
    screen: 'black',
    log: [
      '✗ BootROM: DRAM 初始化失败 — VDD_DRAM 未使能（0.00 V）',
      '✗ BootROM: 疑似电源轨缺失，检查 PMIC 供电状态'
    ]
  },
  {
    id: 'brom_sig_fail',
    phase: 1,
    prob: 0.7,
    blocking: true,
    title: 'BootROM 验签失败',
    detail: 'BL1 镜像的签名 / 哈希与芯片 fuse 里的 root of trust 不匹配。',
    fix: 'bootrom_verify',
    fixTip: '重新做一遍镜像签名校验：bootrom_verify（失败会红屏，再试一次能过）',
    screen: 'reduncaught',
    log: [
      '✗ BootROM: BL1 签名校验失败 — SHA-256 不匹配',
      '✗ BootROM: 公钥链 (root of trust) 无法验证该镜像',
      '✗ SECURITY FAILURE — 停止引导'
    ]
  },

  /* ---------- 阶段 2：Bootloader ---------- */
  {
    id: 'avb_fail_unlocked',
    phase: 2,
    prob: 1.0,
    blocking: true,
    title: 'AVB 校验失败',
    detail: 'AVB 2.0 / verified boot 校验没过 — 镜像哈希 / 签名链对不上。' +
            '屏幕上是红色三角 ! 和「设备已损坏」白字，并提示去其它设备打开 g.co/ABH。',
    fix: 'avb_verify',
    fixTip: '重新校验一次即可（校验链里有镜像被改过）：avb_verify',
    screen: 'redavb',
    log: [
      '✗ BL3: AVB 2.0 校验失败 — vbmeta 摘要不匹配',
      '✗ BL3: verified boot: 哈希 / 签名链断裂',
      '⚠ AVB 校验未过 → 显示红色三角感叹号告警屏'
    ]
  },
  {
    id: 'bl_unlocked_bad_image',
    phase: 2,
    prob: 0.6,
    blocking: true,
    title: 'bootloader 未解锁 · boot 镜像已损坏',
    detail: 'bootloader 还没解锁，却读到一份被改坏的 boot / recovery 镜像。' +
            '开机 logo 阶段就跳出红字，直接拒绝启动。',
    fix: 'avb_verify',
    fixTip: '把镜像重新校验一遍（或重刷一份干净的 boot/recovery）：avb_verify',
    screen: 'bootlogo_bad',
    log: [
      '✗ BL3: boot 镜像校验失败 — 该镜像已被修改 / 损坏',
      '✗ BL3: bootloader 未解锁，无法引导未验证的 boot / recovery 镜像',
      '✗ 请刷回官方镜像后重试'
    ]
  },
  {
    id: 'dtbo_missing',
    phase: 2,
    prob: 0.5,
    blocking: false,
    title: 'dtbo 分区校验和不匹配',
    detail: 'dtbo 覆盖层校验和不对 —— 内核能起来，但设备树少了平台节点，部分外设不可用。',
    fix: 'avb_verify',
    fixTip: '重跑 avb_verify 让校验链重新走一遍；不管它也行（会扣分）。',
    screen: 'logo',
    log: [
      '⚠ BL3: dtbo 覆盖层校验和不匹配 — 设备树可能不完整',
      '⚠ 内核仍可引导，但部分外设 / 传感器可能缺失'
    ]
  },

  /* ---------- 阶段 3：Kernel ---------- */
  {
    id: 'kernel_panic',
    phase: 3,
    prob: 0.8,
    blocking: true,
    title: 'kernel panic · No command',
    detail: '内核初始化时崩溃—— 屏幕停在经典的 No command 画面（躺倒的安卓机器人 + 红色三角感叹号）。',
    fix: 'kernel_boot',
    fixTip: '用正确配置重新引导内核：kernel_boot',
    screen: 'panic',
    log: [
      '✗ Kernel panic — not syncing: VFS: Unable to mount root fs',
      '✗ Kernel: 内核初始化失败，系统停在这里不再前进'
    ]
  },

  /* ---------- 阶段 4：first_stage_init ---------- */
  {
    id: 'data_decrypt_fail',
    phase: 4,
    prob: 1.0,
    blocking: true,
    title: '/data 解密失败',
    detail: 'vold / FBE 派生不出 DE 密钥 → /data 解不开。系统卡在开机动画里反复循环。',
    fix: 'fbe_de_key',
    fixTip: '/metadata 上挂着的 KeyMint / FBE 材料要重新派生一次密钥：fbe_de_key',
    screen: 'anim_stuck',
    log: [
      '✗ vold: 无法从 KeyMint 派生 DE 密钥（keystore2 返回错误）',
      '✗ vold: /data 解密失败 — FBE 解锁超时',
      '✗ init: 卡在 first_stage_init，屏幕停在开机动画'
    ]
  },
  {
    id: 'system_avb_fail',
    phase: 4,
    prob: 0.6,
    blocking: true,
    title: 'dm-verity 校验失败',
    detail: '/system 的 dm-verity 哈希树对不上 —— 系统分区被改过。',
    fix: 'mount system /system',
    fixTip: '重新挂一次 /system，让 dm-verity 重新校验：mount system /system',
    screen: 'verity',
    log: [
      '✗ init: dm-verity 校验失败 — /system 哈希树不匹配',
      '✗ init: 拒绝以损坏的根文件系统继续引导'
    ]
  },

  /* ---------- 阶段 5：second_stage_init ---------- */
  {
    id: 'selinux_blocked',
    phase: 5,
    prob: 0.6,
    blocking: true,
    title: 'SELinux 拒绝访问',
    detail: '某个 native 服务被 SELinux 拒了（avc: denied）—— 再急也得先过策略。',
    fix: 'selinux_setup',
    fixTip: '重新加载 SELinux 策略：selinux_setup（然后 setenforce 1）',
    screen: 'anim_stuck',
    log: [
      '✗ avc: denied { read } for service=servicemanager scontext=u:r:init:s0',
      '✗ init: 服务被 SELinux 拦下，second_stage 无法继续'
    ]
  },

  /* ---------- 阶段 6：Zygote ---------- */
  {
    id: 'zygote_crash',
    phase: 6,
    prob: 1.0,
    blocking: true,
    title: 'zygote 崩溃',
    detail: 'zygote 一启动就退出（SIGSEGV in libart）→ system_server 永远起不来。',
    fix: 'zygote_start',
    fixTip: '把 zygote 重新拉起来（zygote_start），然后接着往下走。',
    screen: 'anim_stuck',
    log: [
      '✗ Fatal signal 11 (SIGSEGV) in libart.so — zygote64 崩溃',
      '✗ init: zygote 退出 (code 1)，重启次数过多已放弃',
      '✗ system_server 永远等不到 zygote fork'
    ]
  },

  /* ---------- 阶段 7：SystemServer ---------- */
  {
    id: 'ss_watchdog',
    phase: 7,
    prob: 0.6,
    blocking: true,
    title: 'system_server watchdog 超时',
    detail: 'SystemServer 启动阶段看门狗超时 → watchdog 把系统拉去重启。',
    fix: 'systemserver_main',
    fixTip: '重新进入 SystemServer.main()：systemserver_main',
    screen: 'bootloop',
    log: [
      '✗ Watchdog: system_server 在启动服务时被阻塞 60s',
      '✗ Watchdog: 触发系统重启 → bootloop（开机动画反复循环）'
    ]
  },

  /* ---------- 阶段 8：SystemUI ---------- */
  {
    id: 'sysui_crash',
    phase: 8,
    prob: 0.8,
    blocking: true,
    title: 'SystemUI 崩溃（黑屏）',
    detail: 'SystemUI 反复崩溃 → 屏幕一片黑，只有状态栏偶尔闪一下。',
    fix: 'systemui_start',
    fixTip: '重新启动 SystemUI：systemui_start',
    screen: 'black',
    log: [
      '✗ AndroidRuntime: FATAL EXCEPTION in com.android.systemui',
      '✗ ActivityManager: Process com.android.systemui has died',
      '✗ 屏幕变黑 — Keyguard / StatusBar 都没了'
    ]
  },

  /* ---------- 阶段 9：解锁 ---------- */
  {
    id: 'ce_decrypt_fail',
    phase: 9,
    prob: 0.7,
    blocking: true,
    title: 'CE 存储解密失败',
    detail: 'KeyMint 派生 CE 密钥失败 → 用户私有数据打不开，解锁后仍然黑屏。',
    fix: 'unlock 123456',
    fixTip: '重新解一次锁屏（unlock 123456），让 CE 密钥重新派生。',
    screen: 'lock',
    log: [
      '✗ vold: CE 密钥派生失败 — 无法解锁凭据加密存储',
      '✗ AMS: 用户 0 解锁失败，无法进入桌面'
    ]
  }
];

/* =========================================================
   运行时状态
   ========================================================= */
export const F = {
  fired: [],        /* 已经触发过的故障 id（本局，避免重复） */
  active: null,     /* 当前挂着的故障对象（null = 没有） */
  history: [],      /* 本局历史：{ id, title, phase, ts } */
  fixed: [],        /* 已修好的故障 id */
  blocks: 0         /* 一共挡了多少次（评分扣分类用） */
};

export function resetFaults(){
  F.fired = [];
  F.active = null;
  F.history = [];
  F.fixed = [];
  F.blocks = 0;
}

export function faultActive(){ return !!F.active; }
export function activeFault(){ return F.active; }
export function faultCount(){ return F.history.length; }

/* 找故障对象 */
export function faultById(id){
  return FAULTS.find(x => x.id === id) || null;
}

/* =========================================================
   触发
   ========================================================= */

/* 某个阶段「完成、要往后走」的时候调用：掷骰子
   返回 true = 中招了（调用方应该不要再 setPhase 下一阶段） */
export function rollOnPhaseDone(phase, ctx){
  const m = modeDef();
  if (GM_OVR.ignore) return false;               /* GM：无视故障 */
  const rate = (GM_OVR.rate == null) ? m.rate : GM_OVR.rate;
  if (rate <= 0) return false;                 /* Normal：永不触发 */
  if (F.active) return false;                    /* 已经有一个没修好 */
  if (F.history.length >= m.maxFaults) return false;

  /* 本阶段可触发的故障（排除本局已经触发过的） */
  const pool = FAULTS.filter(f => f.phase === phase && !F.fired.includes(f.id));
  if (!pool.length) return false;

  if (Math.random() > rate) return false;

  /* 按权重抽一个 */
  const total = pool.reduce((a, b) => a + (b.prob || 1), 0);
  let r = Math.random() * total;
  let pick = pool[0];
  for (const f of pool){
    r -= (f.prob || 1);
    if (r <= 0){ pick = f; break; }
  }

  fire(pick, ctx);
  return true;
}

/* 立刻触发一个指定故障（ctx: { log, alarm } 由 main 注入） */
export function fire(fault, ctx){
  if (!fault) return null;
  F.fired.push(fault.id);
  F.active = fault;
  F.history.push({ id: fault.id, title: fault.title, phase: fault.phase, ts: Date.now() });
  F.blocks++;
  ctx = ctx || {};
  if (ctx.log && fault.log){
    for (const ln of fault.log) ctx.log(ln, 'err');
  }
  if (ctx.alarm) ctx.alarm(fault);
  return fault;
}

/* 修好了 —— 清掉 active（记进 fixed） */
export function clearActive(){
  if (F.active) F.fixed.push(F.active.id);
  F.active = null;
}

/* =========================================================
   修复
   ========================================================= */
export function canFix(fault){
  return !!(fault && fault.fix);
}

/* 给「故障面板」用的摘要 */
export function faultSummary(fault){
  const f = fault || F.active;
  if (!f) return null;
  return {
    id: f.id,
    title: f.title,
    detail: f.detail,
    phase: f.phase,
    blocking: !!f.blocking,
    fix: canFix(f) ? f.fix : null,
    fixTip: f.fixTip || '',
    canFix: canFix(f)
  };
}