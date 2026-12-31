/* =========================================================
   hints.js — 每个阶段的 💡 提示（可翻开/翻页）
   每条尽量写清楚：做什么 → 具体命令 → 为什么/注意点
   ========================================================= */
import * as FLT from './faults.js';

export const HINTS = {
  0: [
    '<b>阶段 0 · PMIC 上电</b>：先<b>长按右下角的 ⏻ 电源键</b>（或点 3D 手机右侧的粉色实体电源键）。<br>PMIC / EC 会做几十毫秒的<b>消抖</b>，确认这是一次真正的开机。',
    '消抖完成后，<b>PMIC 按顺序上电</b>：<b>先核心电压（VDD_CORE / VDD_DRAM）</b>，再 IO / 外设电压。<br>顺序反了会「倒灌」，SoC 起不来。',
    '现在打开 <b>PMIC 供电面板</b>（开机后会自动弹出，也可以输入 <code>pmic</code> 再打开）。面板里列着 8 条电源轨：<br><code>VDD_CORE 0.80V</code>、<code>VDD_DRAM 1.10V</code>、<code>VDD_UFS 3.30V</code>、<code>VDD_PMIC 1.80V</code>、<code>VDD_CHG 5.00V</code>、<code>VDD_AUDIO 1.80V</code>、<code>VDD_RF 3.30V</code>、<code>VDD_CAM 2.80V</code>。',
    '给电源轨供电有<b>两种办法</b>：<br>① <b>拖</b>：把电源轨拖到 3D 手机主板面对应的部件上（会自动切到主板面）；<br>② <b>点</b>：点一下电源轨 → 下方弹出「选择要供电的部件」→ 点对应那一格。<br>命令行也支持：<code>power_on soc</code>、<code>power_on ram</code> …… 用 <code>power</code> 可查看当前供电状态。',
    '<b>硬性顺序</b>：必须先给 <b>SoC（VDD_CORE）或 DRAM（VDD_DRAM）</b>供上电，其余 6 条外设电源轨才能点亮。<br>提前点外设会被拦下并提示「先给核心电压」。',
    '8 条全部供上以后，PMIC 才会<b>释放复位信号（RESET_N = high）</b>并<b>使能时钟</b>；这时 CPU 才从 <b>Reset Vector</b> 开始执行，自动进入 <b>阶段 1 · BootROM</b>（屏幕保持全黑，BootROM 没有显示输出）。'
  ],
  1: [
    '<b>阶段 1 · BootROM</b>：它是芯片内部<b>固化只读代码</b>，不可修改 —— 是整条信任链的<b>起点</b>。<br>此时屏幕是纯黑的，没有任何显示输出。',
    '① 先跑 <code>bootrom_init</code><br>初始化最基础的 <b>SRAM、堆栈、异常向量、基本时钟和存储接口</b>。',
    '② 再跑 <code>bootrom_load bl1</code><br>从 <b>eMMC / UFS 的 boot 分区</b>加载第一阶段引导程序（<code>BL1</code>；Qualcomm 叫 <code>preloader</code>，部分平台叫 <code>SPL</code>，这三个名字都接受）。',
    '③ 然后 <code>bootrom_verify</code><br>校验 BL1 的<b>签名 / 哈希</b>。失败就会停住，可能进入下载 / 恢复 / USB 烧录模式。<br>通过后会打印「SHA-256 匹配」「AVB 2.0 公钥验证通过」。',
    '④ 可选：<code>tee_init</code><br>若启用了 <b>安全启动</b>，BootROM 还会验证 <b>TrustZone / TEE</b> 镜像（安全世界固件）。不做也能继续，但会在通关评分里记一笔。',
    '⑤ 最后 <code>bootrom_jump</code><br>校验通过后把<b>控制权交给 BL1</b> → 自动进入<b>阶段 2 · Bootloader</b>。<br>（顺序：<code>init</code> → <code>load</code> → <code>verify</code> → <code>tee_init</code> → <code>jump</code>）'
  ],
  2: [
    '<b>阶段 2 · Bootloader</b>：多阶段引导 <b>BL1 → BL2 → BL3</b>，一步一步来，屏幕此刻仍是黑的。',
    '① <code>bl1_init</code>（BL1 / Preloader）<br>初始化<b>安全环境、看门狗、基本存储、基础外设</b>，然后<b>加载下一阶段 BL2 / SPL</b>。',
    '② <code>bl2_dram</code>（BL2 / SPL）<br>初始化 <b>DRAM 控制器</b>、做 <b>PMIC 调压</b>、初始化关键外设，<br>然后<b>加载并验证更完整的 Bootloader（BL3 / LK / UEFI / ABL）</b>。<br>⚠ 这一步要求 SoC 与 DRAM 的电源轨已经供过电。',
    '③ <code>bl3_display</code>（BL3 / LK）<br>初始化<b>显示（开机 logo 此刻才会亮到屏幕上）</b>、USB、fastboot、按键检测、启动菜单。<br>👉 <b>执行这条之后屏幕才变成 logo</b>，之前一直黑屏。',
    '④ <code>slot_select _a</code>（或 <code>_b</code>）<br>读取 <b>A/B slot 元数据</b>，决定从 <code>_a</code> 还是 <code>_b</code> 启动。<br>选定后会读取 <code>boot_a / dtbo_a / vbmeta_a</code>。',
    '⑤ <code>avb_verify</code>（<b>AVB 2.0 / Verified Boot</b>）<br>校验 vbmeta → boot → dtbo → init_boot → vendor_boot → recovery 的<b>哈希 / 签名链</b>。<br>失败会红屏、黄屏、警告或直接拒绝启动。通过后会自动弹出<b>启动命令行</b>。',
    '⑥ <b>填写启动命令行</b>（弹窗里四行，逐行填好再点「启动」）：<br>• <code>kernel</code>　→ 内核镜像，就填 <code>kernel</code><br>• <code>dtb</code>　→ 设备树，如 <code>/boot/dtb/qcom/sm8650.dtb</code><br>• <code>initramfs</code>　→ 如 <code>/init_boot/initramfs.cpio.gz</code><br>• <code>cmdline</code>　→ 内核命令行，如 <code>console=ttyMSM0,115200n8 androidboot.hardware=qcom init=/init</code><br>不想手填可以点「自动填写」。填完点 <b>▶ 启动</b> 即跳进内核。<br>（也可以命令行 <code>boot_auto</code> 一键填，然后 <code>boot</code> 启动）'
  ],
  3: [
    '<b>阶段 3 · Linux Kernel</b>：内核开始解压并初始化。<br>注意：手机屏幕此时仍显示<b>开机画</b>（带呼吸感的 logo），<b>不是</b> dmesg 文本。',
    '① <code>kernel_boot</code><br>解压并初始化 <b>CPU、内存管理、调度、中断、定时器</b>。<br>（内核版本 6.1.25-android14-11，aarch64）',
    '② <code>kernel_parse_dtb</code><br>解析<b>设备树（dtb / dtbo overlay）</b>，发现平台设备 → 存储 / USB / 显示 / 输入 / 网络 等基础驱动。',
    '③ <code>kernel_mount_pseudo</code><br>内核挂载三个伪文件系统：<b>proc</b>（procfs）、<b>sys</b>（sysfs）、<b>dev</b>（devtmpfs）。',
    '④ <code>kernel_selinux_init</code><br>SELinux LSM 初始化（此时还没加载策略，要等 /system 挂上）。',
    '⑤ <code>kernel_mount_initramfs</code><br>把 <b>initramfs / ramdisk 作为初始根文件系统</b>挂上（cpio 解压）。<br>GKI 设备上，内核来自通用 GKI，厂商驱动以 vendor module 经 KMI 接口对接。',
    '⑥ <code>exec_init</code><br>执行 ramdisk 里的 <b>/init</b> → 进入 <b>first_stage_init</b>（阶段 4）。'
  ],
  4: [
    '<b>阶段 4 · first_stage_init</b>：读 fstab，挂分区，解密 /data，激活 APEX，最后切根。<br>屏幕此时显示<b>开机动画</b>。',
    '① <code>super_setup</code><br>解析 <b>super 动态分区 metadata</b>，创建 <b>dm-linear 逻辑设备</b> → system / vendor / product / system_ext / odm。<br>⚠ 不先做这一步，后面 <code>mount</code> 会报「先 super_setup」。',
    '② <b>按顺序挂载</b>（<code>mount &lt;dev&gt; &lt;mountpoint&gt;</code>，用 <code>parts</code> 命令可查完整 fstab）：<br>· <code>mount system /system</code>　（EROFS 只读，dm-verity / AVB 校验）<br>· <code>mount super /vendor</code>　（厂商 HAL、固件、配置）<br>· <code>mount super /product</code>　（产品资源与配置）<br>· <code>mount super /system_ext</code>　（扩展系统组件）<br>· <code>mount super /odm</code>　（ODM 定制）',
    '③ <b>继续挂载这些</b>（不在 super 里，但也必须挂）：<br>· <code>mount metadata /metadata</code>　（未加密元数据，KeyMint / FBE 材料放在这里）<br>· <code>mount misc /mnt/vendor/persist</code>　（持久化校准数据）<br>· <code>mount cache /mnt/cache</code>　（OTA / recovery 缓存）',
    '④ <b>解密 /data（FBE 文件级加密）</b>：<br>· <code>fbe_de_key</code>　→ vold 与 keystore2 / KeyMint 交互，从硬件安全模块<b>派生 DE 密钥</b><br>· <code>fbe_mount_de</code>　→ 解锁 <b>DE（Device Encrypted）</b>部分<br>· <code>mount userdata /data</code>　→ 挂上 /data（F2FS + inlinecrypt）<br>⚠ CE（Credential Encrypted）要等<b>用户输入锁屏密码</b>之后再解锁（阶段 9）。',
    '⑤ <b>创建软链接</b>（一条一条来，用 <code>links</code> 可查清单）：<br>· <code>ln -s /system/system_ext /system_ext</code><br>· <code>ln -s /system/etc /etc</code><br>· <code>ln -s /system/vendor/etc /vendor/etc</code><br>· <code>ln -s /system/product/etc /product/etc</code><br>· <code>ln -s /system/odm/etc /odm/etc</code><br>· <code>ln -s /system/apex /apex</code>',
    '⑥ <code>apex_activate</code><br>apexd-bootstrap 为 <b>APEX</b> 创建 loop 设备与 device-mapper 块设备，挂载 <code>/apex/com.android.art@…</code>、<code>com.android.tethering@…</code> 等。',
    '⑦ <code>switch_root</code><br>根文件系统从 ramdisk <b>切换到 /system</b>，执行 <code>/system/bin/init</code> → 进入<b>阶段 5 · second_stage_init</b>。<br>✅ 全部就绪后终端会打印「第一阶段全部就绪：可以 switch_root /system 了」。'
  ],
  5: [
    '<b>阶段 5 · second_stage_init</b>：加载 SELinux 策略、解析 rc 文件、逐个启动 native 守护进程。',
    '① <code>selinux_setup</code><br>编译 / 加载 <b>SELinux 策略</b> → 写入 <code>/sys/fs/selinux</code>。<br>之后 <code>setenforce 1</code> 进入 <b>Enforcing</b> 模式（不敲也行，策略加载时已自动 setenforce 1）。',
    '② <code>second_stage</code><br>进入 second_stage，动作队列 → 按触发器启动 native 守护进程，<br>解析 <code>/system/etc/init/*.rc</code>、<code>/vendor/etc/init/*.rc</code>、<code>/odm/etc/init/*.rc</code>。<br>⚠ 不先敲这条，后面的 <code>rc_load</code> / <code>start</code> 都会被拦。',
    '③ <b>一个一个加载 rc 文件</b>：先用 <code>rc_list</code> 看清单，再用 <code>rc_load &lt;完整路径&gt;</code> 逐个加载（共 10 个）：<br><code>/system/etc/init/hw/init.rc</code>、<code>init.usb.rc</code>、<code>/vendor/etc/init/hw/init.qcom.rc</code>、<br><code>logd.rc</code>、<code>servicemanager.rc</code>、<code>/vendor/etc/init/vold.rc</code>、<br><code>/system/etc/init/vold.rc</code>、<code>surfaceflinger.rc</code>、<code>audioserver.rc</code>、<code>zygote64.rc</code>',
    '④ <b>一个一个 start 服务</b>（用 <code>services</code> 看 26 个服务的状态）。<br><b>必须最先起的是</b> <code>servicemanager</code>（Binder 注册中心），或 <code>ueventd</code> / <code>logd</code>：<br><code>start ueventd</code>　<code>start logd</code>　<code>start servicemanager</code>　<code>start vold</code><br>之后可以任意顺序：<code>installd</code>、<code>apexd</code>、<code>lmkd</code>、<code>statsd</code>、<code>traced</code>、<code>tombstoned</code>、<code>adbd</code>、<code>system_suspend</code>、<code>keystore2</code>、<code>gatekeeperd</code>、<code>credstore</code>、<code>surfaceflinger</code>、<code>audioserver</code>、<code>cameraserver</code>、<code>mediaserver</code>、<code>healthd</code>、<code>storaged</code>、<code>netd</code>、<code>wificond</code>、<code>wpa_supplicant</code>、<code>dnsresolver</code>、<code>mdnsd</code>',
    '⑤ 依赖提醒：<code>apexd</code> 和 <code>surfaceflinger</code> 都要求 <b>vold 已经启动</b>（vold 负责存储卷 / FBE / MTP）。<br>⚠ 顺序错了会被拦并计一次「错命令」。',
    '⑥ 全部 26 个 native 服务起来后，就可以 <code>zygote_start</code>（或 <code>start zygote64</code>）进入<b>阶段 6 · Zygote + ART</b>。'
  ],
  6: [
    '<b>阶段 6 · Zygote + ART</b>：Android 应用进程的「母亲」要在这里诞生。',
    '① <code>zygote_start</code><br>执行 <code>/system/bin/app_process64 --zygote --start-system-server</code>。<br>（需要 servicemanager 已经启动）',
    '② <code>zygote_init_art</code><br>Zygote <b>初始化 ART 运行时</b>：创建 ART 虚拟机、加载 Bionic / libc / libart、<br>加载 <b>boot classpath</b>、预加载类和资源（<code>boot.art</code> / <code>boot.oat</code>）、启动 JIT / AOT 运行时、<br>设置 Binder 线程池、Unix socket（<code>/dev/socket/zygote</code>）。',
    '③ <code>zygote_preload</code><br>预加载 3000+ 个类和常用资源，监听 zygote socket —— 有了它 system_server 才能 fork 出来。',
    '④ <code>zygote_fork_systemserver</code><br>Zygote 就绪后 <b>fork() 出 system_server 进程</b>（pid 523），<br>之后所有普通 App 进程也都由 Zygote fork 而来，复用预加载的 ART 和框架类。<br>→ 自动进入<b>阶段 7 · SystemServer</b>。'
  ],
  7: [
    '<b>阶段 7 · SystemServer</b>：system_server 运行在 ART 上，进入 SystemServer.main()，按阶段注册 Binder 服务。',
    '① <code>systemserver_main</code><br>进入 <code>SystemServer.main()</code>，准备按顺序启动 <b>Bootstrap → Core</b> 两类 Java 框架服务。',
    '② <b>引导服务（Bootstrap）13 个</b> —— 必须<b>先全部启动完</b>才能启动核心服务；<br>第一条必须是 <code>ActivityManagerService</code>（AMS）。<br>命令：<code>start-service ActivityManagerService</code><br>其余：<code>ActivityTaskManagerService</code>、<code>PowerManagerService</code>、<code>PackageManagerService</code>（PMS）、<code>WindowManagerService</code>（WMS）、<code>DisplayManagerService</code>、<code>InputManagerService</code>、<code>UserManagerService</code>、<code>SensorManagerService</code>、<code>LightsService</code>、<code>VibratorManagerService</code>、<code>RecoverySystemService</code>、<code>BootStatisticsService</code>',
    '③ <b>核心服务（Core）43 个</b>，用 <code>start-service &lt;名字&gt;</code> 逐个启动。<br>常用的有：<code>BatteryService</code>、<code>NotificationManagerService</code>（NMS）、<code>AlarmManagerService</code>、<code>JobSchedulerService</code>、<code>StatusBarManagerService</code>、<code>StorageManagerService</code>、<code>ConnectivityService</code>、<code>WifiService</code>、<code>BluetoothManagerService</code>、<code>TelephonyRegistry</code>、<code>AudioService</code>、<code>CameraService</code>、<code>LocationManagerService</code>、<code>PermissionManagerService</code>、<code>AppOpsService</code> 等。<br>用 <code>services java</code> 可看到完整清单和已启动状态（●/○）。',
    '④ 两类服务全部起来后，终端会打印「所有 Java 框架服务已注册到 servicemanager」「SystemServer 启动完成」；<br>此时跑 <code>boot_completed</code> 发出 <b>ACTION_BOOT_COMPLETED</b> 前的系统就绪信号，<br>AMS 准备启动 Home / Launcher → 进入<b>阶段 8</b>。'
  ],
  8: [
    '<b>阶段 8 · SystemUI / Launcher3 / 用户空间</b>：把系统「脸面」和系统 App 都起来。',
    '① <code>systemui_start</code><br>启动 <b>SystemUI</b>（com.android.systemui）：StatusBar、Keyguard、NavigationBar、NotificationShade、QuickSettings、Recents、VolumeUI、HeadsUp、BiometricUI、ScreenRecord。',
    '② <b>逐个启动 SystemUI 部件</b>（10 个，用 <code>systemui_part &lt;名称&gt;</code>）：<br><code>StatusBar</code>、<code>Keyguard</code>、<code>NavigationBar</code>、<code>NotificationShade</code>、<code>QuickSettings</code>、<br><code>Recents</code>、<code>VolumeUI</code>、<code>HeadsUp</code>、<code>BiometricUI</code>、<code>ScreenRecord</code>',
    '③ <code>launcher_start</code><br>AMS 启动 <b>Home Intent</b> → <b>Launcher3</b>：加载桌面图标、文件夹、小部件、搜索<br>（桌面图标此刻在后台已就绪，屏幕仍停留在锁屏）。',
    '④ <b>启动标准系统应用</b>（16 个，用 <code>app_start &lt;名称&gt;</code>）：<br><code>Settings</code>、<code>PermissionController</code>、<code>PackageInstaller</code>、<code>DocumentsUI</code>、<br><code>MediaProvider</code>、<code>ExternalStorageProvider</code>、<code>DownloadProvider</code>、<code>TeleService</code>、<br><code>InCallUI</code>、<code>Mms</code>、<code>Bluetooth</code>、<code>NFC</code>、<br><code>PrintSpooler</code>、<code>CaptivePortalLogin</code>、<code>HTMLViewer</code>、<code>WebView</code><br>用 <code>services sysui</code> 可查 SystemUI 部件与系统应用清单。',
    '⑤ 全部完成（SystemUI + Launcher3 + 16 个系统应用）后，屏幕出现<b>锁屏</b> —— 但 <b>CE 还没解锁</b>！<br>进入<b>阶段 9</b>：输入<b>锁屏密码 123456</b>。'
  ],
  9: [
    '<b>阶段 9 · 解锁 → 通关</b>：现在屏幕上是<b>锁屏</b>，输入<b>锁屏密码 123456</b> 即可。',
    '两种输入方式：<br>① 命令行：<code>unlock 123456</code><br>② 或者在 3D 手机的<b>屏幕数字键盘</b>上点出 123456（先点「屏幕面」视角）。',
    '解锁后：<br>· KeyMint 派生 <b>CE 密钥</b> → vold 解锁 <b>CE 存储</b> → 应用私有数据可访问；<br>· AMS 触发用户解锁后的广播与服务启动；<br>· 系统发出 <b>BOOT_COMPLETED</b> → 开机流程结束。',
    '解锁成功后会进入<b>桌面</b>，<b>2 秒后</b>弹出通关面板：显示耗时、未成功开启的项目、分数与评级（S/A/B/C/D）。'
  ]
};

export function getHints(phaseNum){
  const base = HINTS[phaseNum] || HINTS[0];
  if (FLT.isHard()){
    const tip = '<b>\uD83D\uDD25 Hard 模式</b>：每个阶段结束时都可能招中故障。' +
      '<b>中招后</b>：用 <code>fault</code> 看详情，<br>' +
      '用 <code>fix</code> 看修复命令，敲对它会自动继续被中断的阶段。<br>' +
      '修不好（如 PMIC 烧）只能点「重来」。';
    return [...base, tip];
  }
  return base;
}

/* 所有阶段提示的总索引，用于「上一条/下一条」跨阶段翻页 */
export function allHintPages(){
  const out = [];
  for (const k of Object.keys(HINTS)){
    HINTS[k].forEach((t, i) => out.push({ phase: Number(k), idx:i, text:t }));
  }
  return out;
}