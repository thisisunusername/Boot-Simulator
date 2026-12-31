/* =========================================================
   state.js — 全局状态机 / 启动流程定义
   阶段严格对应 /root/启动.txt 的 0~8
   ========================================================= */

export const PHASES = [
  { id:'p0', num:0, name:'PMIC 上电',      screen:'off',      short:'电源轨供电' },
  { id:'p1', num:1, name:'BootROM',        screen:'black',    short:'芯片固化信任根' },
  { id:'p2', num:2, name:'Bootloader',    screen:'logo',     short:'BL1→BL2→BL3 引导' },
  { id:'p3', num:3, name:'Kernel',        screen:'kernel',   short:'内核 + initramfs' },
  { id:'p4', num:4, name:'first_stage_init', screen:'anim',  short:'分区挂载 / 解密 / APEX' },
  { id:'p5', num:5, name:'second_stage_init', screen:'anim', short:'SELinux / native 守护进程' },
  { id:'p6', num:6, name:'Zygote + ART',  screen:'anim',     short:'Zygote 与 ART 运行时' },
  { id:'p7', num:7, name:'SystemServer',  screen:'anim',     short:'Java 框架服务' },
  { id:'p8', num:8, name:'SystemUI / Home', screen:'desktop', short:'SystemUI + Launcher3' },
  { id:'p9', num:9, name:'解锁 → 通关',    screen:'lock',     short:'输入锁屏密码' }
];

/* ---------------- 可选的 SoC / PMIC ---------------- */
export const SOCS = [
  { id:'sdm8g3', name:'Snapdragon 8 Gen 3',   pmic:'PM8150B', cores:'1×X4 + 5×A720 + 2×A520',
    ram:'12 GB LPDDR5X', bootrom:'BL1 (aarch64)', tee:'TrustZone / TEE' },
  { id:'mt6989', name:'Dimensity 9300',       pmic:'MT6369',  cores:'4×X4 + 4×A720',
    ram:'16 GB LPDDR5T', bootrom:'Preloader (aarch64)', tee:'ATF / TEE' },
  { id:'exynos2400', name:'Exynos 2400',      pmic:'S2MPS22', cores:'1×X4 + 5×A720 + 4×A520',
    ram:'12 GB LPDDR5X', bootrom:'BL1 (aarch64)', tee:'TrustZone' }
];

/* ---------------- PMIC 需要手动供电的部件（可拖拽目标） ---------------- */
export const POWER_PARTS = [
  { id:'soc',   label:'SoC',        rail:'VDD_CORE',  v:'0.80 V', pos:'soc'    },
  { id:'ram',   label:'DRAM',       rail:'VDD_DRAM',  v:'1.10 V', pos:'ram'    },
  { id:'ufs',   label:'UFS 存储',    rail:'VDD_UFS',   v:'3.30 V', pos:'ufs'    },
  { id:'pmic',  label:'PMIC',       rail:'VDD_PMIC',  v:'1.80 V', pos:'pmic'   },
  { id:'charger', label:'充电 IC',   rail:'VDD_CHG',   v:'5.00 V', pos:'charger'},
  { id:'audio', label:'Codec/音频',  rail:'VDD_AUDIO', v:'1.80 V', pos:'audio'  },
  { id:'pa',    label:'RF / PA',    rail:'VDD_RF',    v:'3.30 V', pos:'pa'     },
  { id:'cam',   label:'相机模组',    rail:'VDD_CAM',   v:'2.80 V', pos:'cam'    }
];

/* ---------------- 需要手动挂载的分区 ---------------- */
export const PARTITIONS = [
  { dev:'super',        mp:'/system',      fs:'erofs', fstype:'erofs',  ro:true,  note:'dm-linear 逻辑分区 · root 根文件系统' },
  { dev:'super',        mp:'/vendor',      fs:'erofs', fstype:'erofs',  ro:true,  note:'厂商 HAL / 固件 / 配置' },
  { dev:'super',        mp:'/product',     fs:'erofs', fstype:'erofs',  ro:true,  note:'产品资源与配置' },
  { dev:'super',        mp:'/system_ext',  fs:'erofs', fstype:'erofs',  ro:true,  note:'扩展系统组件' },
  { dev:'super',        mp:'/odm',         fs:'erofs', fstype:'erofs',  ro:true,  note:'ODM 定制' },
  { dev:'metadata',     mp:'/metadata',    fs:'f2fs',  fstype:'f2fs',   ro:false, note:'未加密元数据 · KeyMint / FBE 材料' },
  { dev:'userdata',     mp:'/data',        fs:'f2fs',  fstype:'f2fs',   ro:false, note:'F2FS + inlinecrypt（先 DE 后 CE）' },
  { dev:'misc',         mp:'/mnt/vendor/persist', fs:'ext4', fstype:'ext4', ro:false, note:'持久化校准数据' },
  { dev:'cache',        mp:'/mnt/cache',   fs:'ext4',  fstype:'ext4',   ro:false, note:'OTA / recovery 缓存' }
];

/* ---------------- 需要手动创建软链接的目录 ---------------- */
export const SYMLINKS = [
  { at:'/system_ext', link:'/system/system_ext', desc:'系统扩展' },
  { at:'/etc',        link:'/system/etc',       desc:'配置总目录' },
  { at:'/vendor/etc', link:'/system/vendor/etc', desc:'厂商配置' },
  { at:'/product/etc', link:'/system/product/etc', desc:'产品配置' },
  { at:'/odm/etc',    link:'/system/odm/etc',   desc:'ODM 配置' },
  { at:'/apex',       link:'/system/apex',      desc:'APEX 挂载点' }
];

/* ---------------- 需要 init 加载的 rc 文件 ---------------- */
export const RC_FILES = [
  { f:'/system/etc/init/hw/init.rc',        desc:'根 init 脚本' },
  { f:'/system/etc/init/hw/init.usb.rc',    desc:'USB 配置' },
  { f:'/vendor/etc/init/hw/init.qcom.rc',   desc:'高通平台初始化' },
  { f:'/system/etc/init/logd.rc',           desc:'logd 服务' },
  { f:'/system/etc/init/servicemanager.rc', desc:'Binder 注册中心' },
  { f:'/vendor/etc/init/vold.rc',           desc:'vold 存储卷' },
  { f:'/system/etc/init/vold.rc',           desc:'vold 服务定义' },
  { f:'/system/etc/init/surfaceflinger.rc', desc:'SurfaceFlinger' },
  { f:'/system/etc/init/audioserver.rc',    desc:'音频服务' },
  { f:'/system/etc/init/zygote64.rc',       desc:'Zygote 64' }
];

/* ---------------- 需要手动 start 的 native 服务 ---------------- */
export const NATIVE_SERVICES = [
  { s:'ueventd',      d:'uevent → 设备节点/权限' },
  { s:'logd',         d:'logcat / event log' },
  { s:'servicemanager', d:'Binder 注册中心' },
  { s:'vold',         d:'存储卷 / FBE / MTP' },
  { s:'installd',     d:'应用数据目录 / dexopt' },
  { s:'apexd',        d:'APEX 挂载激活' },
  { s:'lmkd',         d:'低内存杀进程' },
  { s:'statsd',       d:'系统统计' },
  { s:'traced',       d:'Perfetto tracing' },
  { s:'tombstoned',   d:'崩溃转储' },
  { s:'adbd',         d:'USB / 无线 ADB' },
  { s:'system_suspend', d:'休眠协调' },
  { s:'keystore2',    d:'KeyMint / 密钥库' },
  { s:'gatekeeperd',  d:'锁屏密码验证' },
  { s:'credstore',    d:'凭据存储' },
  { s:'surfaceflinger', d:'显示合成 / VSync' },
  { s:'audioserver',  d:'AudioFlinger' },
  { s:'cameraserver', d:'相机 HAL' },
  { s:'mediaserver',  d:'媒体解析' },
  { s:'healthd',      d:'电量 / 充电 / 温度' },
  { s:'storaged',     d:'存储 I/O 统计' },
  { s:'netd',         d:'路由 / 防火墙 / DNS' },
  { s:'wificond',     d:'Wi-Fi native 控制' },
  { s:'wpa_supplicant', d:'Wi-Fi 认证' },
  { s:'dnsresolver',  d:'DNS 解析' },
  { s:'mdnsd',        d:'mDNS' }
];

/* ---------------- SystemServer 要启动的 Java 框架服务 ---------------- */
export const BOOTSTRAP_SERVICES = [
  { s:'ActivityManagerService',       a:'AMS' },
  { s:'ActivityTaskManagerService',   a:'ATMS' },
  { s:'PowerManagerService',          a:'Power' },
  { s:'PackageManagerService',        a:'PMS' },
  { s:'WindowManagerService',         a:'WMS' },
  { s:'DisplayManagerService',        a:'Display' },
  { s:'InputManagerService',          a:'Input' },
  { s:'UserManagerService',           a:'User' },
  { s:'SensorManagerService',         a:'Sensor' },
  { s:'LightsService',                a:'Lights' },
  { s:'VibratorManagerService',       a:'Vibrator' },
  { s:'RecoverySystemService',        a:'Recovery' },
  { s:'BootStatisticsService',        a:'BootStats' }
];

export const CORE_SERVICES = [
  { s:'BatteryService',              a:'Battery' },
  { s:'UsageStatsService',           a:'UsageStats' },
  { s:'WebViewUpdateService',        a:'WebView' },
  { s:'CpuTrackerService',           a:'CpuTracker' },
  { s:'ThermalManagerService',       a:'Thermal' },
  { s:'NotificationManagerService',  a:'NMS' },
  { s:'AlarmManagerService',         a:'Alarm' },
  { s:'JobSchedulerService',         a:'JobSched' },
  { s:'StatusBarManagerService',     a:'StatusBar' },
  { s:'StorageManagerService',       a:'Storage' },
  { s:'AccountManagerService',       a:'Account' },
  { s:'ContentService',              a:'Content' },
  { s:'ClipboardService',            a:'Clipboard' },
  { s:'BackupManagerService',        a:'Backup' },
  { s:'DownloadManagerService',      a:'Download' },
  { s:'ConnectivityService',         a:'Conn' },
  { s:'WifiService',                 a:'Wifi' },
  { s:'WifiP2pService',              a:'WifiP2p' },
  { s:'BluetoothManagerService',     a:'BT' },
  { s:'TelephonyRegistry',           a:'Telefony' },
  { s:'Telecom',                     a:'Telecom' },
  { s:'NsdService',                  a:'Nsd' },
  { s:'VpnManagerService',           a:'Vpn' },
  { s:'AudioService',                a:'Audio' },
  { s:'MediaSessionService',         a:'MediaSess' },
  { s:'MediaProjectionManagerService', a:'MediaProj' },
  { s:'CameraService',               a:'Camera' },
  { s:'LocationManagerService',      a:'Location' },
  { s:'DevicePolicyManagerService',  a:'DPMS' },
  { s:'TrustManagerService',         a:'Trust' },
  { s:'KeyChainService',             a:'KeyChain' },
  { s:'AccessibilityManagerService', a:'Accessibility' },
  { s:'AutofillManagerService',      a:'Autofill' },
  { s:'TextServicesManagerService',  a:'TextServices' },
  { s:'ShortcutService',             a:'Shortcut' },
  { s:'LocaleManagerService',        a:'Locale' },
  { s:'AppOpsService',               a:'AppOps' },
  { s:'PermissionManagerService',    a:'Permission' },
  { s:'RoleManagerService',          a:'Role' },
  { s:'LauncherAppsService',         a:'LauncherApps' },
  { s:'OverlayManagerService',       a:'Overlay' },
  { s:'DreamManagerService',         a:'Dream' },
  { s:'SchedulingPolicyService',     a:'SchedPolicy' }
];

/* ---------------- SystemUI / 系统应用 ---------------- */
export const SYSTEM_UI_PARTS = [
  'StatusBar', 'Keyguard', 'NavigationBar', 'NotificationShade', 'QuickSettings',
  'Recents', 'VolumeUI', 'HeadsUp', 'BiometricUI', 'ScreenRecord'
];

export const SYSTEM_APPS = [
  'Settings', 'PermissionController', 'PackageInstaller', 'DocumentsUI',
  'MediaProvider', 'ExternalStorageProvider', 'DownloadProvider', 'TeleService',
  'InCallUI', 'Mms', 'Bluetooth', 'NFC', 'PrintSpooler', 'CaptivePortalLogin',
  'HTMLViewer', 'WebView'
];

/* =========================================================
   GameState —— 进度追踪 + 评分
   ========================================================= */
export const G = {
  started:false,
  phase:-1,
  t0:0,
  soc:null,
  pmic:null,

  /* 各阶段完成项 */
  powered:{},        // partId -> true
  bootrom:{ ok:false, verified:false, tee:false, init:false, loaded:null },
  bl:{           /* Bootloader 分阶段 */
    bl1:false, bl2:false, bl3:false,
    slot:null, avb:false,
    kernel:false, dtb:false, initramfs:false, cmdline:false
  },
  kernel:{ ok:false, proc:false, selinux:false, initramfs:false, execInit:false },
  fs:{           /* first_stage_init */
    mounted:{},   // mp -> true
    key:null,     // 解锁密钥
    deUnlocked:false,
    symlinks:{},  // link -> true
  },
  init:{
    selinux:false,
    rcLoaded:{},  // rc f -> true
    services:{},  // s -> true
  },
  zygote:{ ok:false, art:false, forked:false },
  systemserver:{ ok:false, bootstrap:{}, core:{} },
  sysui:{ ok:false, parts:{}, apps:{}, launcher:false },
  unlocked:false,

  /* 统计 */
  wrongCmds:0,
  hintsUsed:0,
  orderSkips:0,

  /* 错误记录 */
  issues:[],

  /* 派生 */
  get sortedParts(){ return Object.keys(this.powered).length; }
};

export function resetGame(){
  G.started=false; G.phase=-1; G.t0=0; G.soc=null; G.pmic=null;
  G.powered={};
  G.bootrom={ ok:false, verified:false, tee:false, init:false, loaded:null };
  G.bl={ bl1:false,bl2:false,bl3:false,slot:null,avb:false,kernel:false,dtb:false,initramfs:false,cmdline:false };
  G.kernel={ ok:false,proc:false,selinux:false,initramfs:false,execInit:false };
  G.fs={ mounted:{}, key:null, deUnlocked:false, symlinks:{},
         super:false, deKey:false, apex:false, _ready:false };
  G._switchedRoot=false;
  G.bootCompleted=false;
  G.init={ selinux:false, secondStage:false, rcLoaded:{}, services:{} };
  G.zygote={ ok:false,art:false,forked:false };
  G.systemserver={ ok:false, bootstrap:{}, core:{} };
  G.sysui={ ok:false, parts:{}, apps:{}, launcher:false };
  G.unlocked=false;
  G.wrongCmds=0; G.hintsUsed=0; G.orderSkips=0;
  G.issues=[];
}

/* ---------------- 进度百分比（粗略，用于进度条） ---------------- */
export function progressPct(){
  let p = 0;
  // PMIC 8 项
  p += 8 * (Object.keys(G.powered).length / POWER_PARTS.length);
  // bootrom
  p += 8 * ((G.bootrom.ok?0.5:0) + (G.bootrom.verified?0.3:0) + (G.bootrom.tee?0.2:0));
  // bootloader 4 段
  const bl = ['bl1','bl2','bl3','avb','kernel','dtb','initramfs','cmdline'];
  p += 14 * (bl.filter(k=>G.bl[k]).length / bl.length);
  // kernel
  p += 8 * (['ok','proc','selinux','initramfs','execInit'].filter(k=>G.kernel[k]).length / 5);
  // fs
  const mountPts = ['/system','/vendor','/product','/system_ext','/odm','/metadata','/data'];
  p += 16 * (
    0.50 * (mountPts.filter(m=>G.fs.mounted[m]).length / mountPts.length) +
    0.14 * (G.fs.super ? 1 : 0) +
    0.18 * ((G.fs.deUnlocked?1:0)) +
    0.11 * (Object.keys(G.fs.symlinks).length / SYMLINKS.length) +
    0.07 * (G.fs.apex ? 1 : 0)
  );
  // init
  p += 14 * (
    0.10 * (G.init.selinux?1:0) +
    0.45 * (Object.keys(G.init.rcLoaded).length / RC_FILES.length) +
    0.45 * (Object.keys(G.init.services).length / NATIVE_SERVICES.length)
  );
  // zygote
  p += 6 * (['ok','art','forked'].filter(k=>G.zygote[k]).length / 3);
  // systemserver
  p += 14 * (
    0.3 * (G.systemserver.ok?1:0) +
    0.35 * (Object.keys(G.systemserver.bootstrap).length / BOOTSTRAP_SERVICES.length) +
    0.35 * (Object.keys(G.systemserver.core).length / CORE_SERVICES.length)
  );
  // sysui
  p += 10 * (
    0.35 * (G.sysui.ok?1:0) +
    0.25 * (Object.keys(G.sysui.parts).length / SYSTEM_UI_PARTS.length) +
    0.25 * (Object.keys(G.sysui.apps).length / SYSTEM_APPS.length) +
    0.15 * (G.sysui.launcher?1:0)
  );
  // unlock
  p += 4 * (G.unlocked?1:0);
  return Math.min(100, Math.round(p));
}

/* ---------------- 评分 ---------------- */
export function computeScore(elapsedMs, opt){
  opt = opt || {};
  const sec = elapsedMs/1000;
  const pct = progressPct();
  let score = 100;
  // 时间惩罚
  if (sec > 60*30) score -= 45;
  else if (sec > 60*15) score -= 32;
  else if (sec > 60*10) score -= 22;
  else if (sec > 60*5) score -= 12;
  else if (sec > 180) score -= 5;
  // 错误惩罚
  score -= Math.min(30, G.wrongCmds * 2);
  score -= Math.min(15, G.orderSkips * 3);
  score -= Math.min(10, G.hintsUsed * 1);
  // 进度缺口
  score -= (100-pct) * 0.4;

  /* ---- 难度模式 / 故障的影响 ----
     modeMul   —— 评分系数（Hard 给一点奖励）
     faultCount —— 本局触发过的故障数，每个扣 4 分（最多扣 20）
     faultFix   —— 修好了故障也算学习，不额外加成 */
  if (opt.modeMul && opt.modeMul !== 1){
    score = score * opt.modeMul;
  }
  if (opt.faultCount) score -= Math.min(20, opt.faultCount * 4);

  score = Math.max(0, Math.round(score));

  let grade = 'D';
  if (score >= 95) grade = 'S';
  else if (score >= 85) grade = 'A';
  else if (score >= 72) grade = 'B';
  else if (score >= 60) grade = 'C';

  // 通关音效文字
  let rankWord = '勉强开机';
  if (grade === 'S') rankWord = '神级硬件工程师';
  else if (grade === 'A') rankWord = '老练的 BSP 工程师';
  else if (grade === 'B') rankWord = '合格的 Android 玩家';
  else if (grade === 'C') rankWord = '勉强点亮设备';

  return { score, grade, rankWord, sec };
}

export function fmtDuration(ms){
  const s = Math.floor(ms/1000);
  const h = Math.floor(s/3600);
  const m = Math.floor((s%3600)/60);
  const ss = s%60;
  if (h > 0) return `${h} 小时 ${m} 分钟 ${ss} 秒`;
  if (m > 0) return `${m} 分钟 ${ss} 秒`;
  return `${ss} 秒`;
}