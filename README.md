# Android Boot Simulator — 手动开机全流程

用 Three.js 建模一台**没有后盖**的手机，手动从 PMIC 上电一路走到解锁进桌面。

- 屏幕面 / 主板面**可拖动旋转**，能看清 SoC、PMIC、DRAM、UFS、电池、排线等部件
- **所有步骤都要手动敲命令**（52 条），没有「一键通关」
- 手机**屏幕上会实时显示对应状态**：黑屏 → boot logo → 开机动画 → 锁屏 → 桌面
- 每个阶段都有 **💡 提示**（可翻开、可翻页）+ **本阶段剩余项清单**

整个流程严格对应 `/root/启动.txt` 的阶段 0~9。

---

## 目录

- [怎么跑](#怎么跑)
- [界面速览](#界面速览)
- [玩法（完整步骤）](#玩法完整步骤)
- [常用查看命令](#常用查看命令)
- [屏幕显示对照](#屏幕显示对照)
- [提示灯泡](#提示灯泡)
- [评分规则](#评分规则)
- [项目结构](#项目结构)
- [技术说明](#技术说明)

---

## 怎么跑

### 🌐 在线玩（GitHub Pages）

**https://thisisunusername.github.io/Boot-Simulator/**

在线版就是**单文件版**，打开即玩 —— 手机/电脑浏览器都行，不用下载、不用装任何东西。

> 仓库：https://github.com/thisisunusername/Boot-Simulator
> （Pages 源：`main` 分支根目录，`index.html` 即单文件版）

### 📦 本地玩

有**两个版本**，任选其一：

### ① 单文件版（推荐，手机/直接双击）

打开 **`androidboot-single.html`** 即可 —— HTML + CSS + 8 个 JS + three.js 全在一个文件里，
**零外部依赖，`file://` 下双击就能跑**（不用起 HTTP 服务，拷贝转发也只要这一个文件）。

```bash
# 手机上：直接点开 androidboot-single.html
# 或者复制出来发给别人，只发这一个文件就够
```

### ② 分体版（开发用）

`index.html` + `css/` + `js/` + `lib/` 分离，方便改代码调试。
这是 ES Module 分体结构，**必须用 HTTP 服务打开**（`file://` 下浏览器禁止加载 module，
页面只有样式、按钮点不动）。

```bash
cd androidboot
python3 -m http.server 8777
# 浏览器访问 http://127.0.0.1:8777/
```

> Three.js r160 已放在 `lib/three.module.js`，**两个版本都不需要联网**。

### 重新生成单文件

改完 `js/` 或 `css/` 之后，跑一条命令重新打包：

```bash
node build.mjs
# ✔ androidboot-single.html  (1418 KB)
```

**合并方式**（`build.mjs` 做的事）：

| 源 | 合并后 |
|---|---|
| `lib/three.module.js` | 去掉末尾 `export { ... }`，包成 `const THREE = (function(){ ... return { ... }; })()` |
| 每个 `js/*.js` | 去掉 `import`/`export`，包成 `const <NS> = (function(依赖...){ ... return { 导出 }; })(...)`，跨文件引用用命名空间对象（`S` / `T` / `SCR` / `M` / `H` / `C` / `C2`）注入 |
| `css/style.css` | 内联到 `<style>` |
| 8 个 js | 按 `state → terminal → model → screen → hints → commands → commands2 → main` 的依赖顺序拼进同一个 `<script type="module">` |

> build 时有个坑：`String.replace` 的字符串参数里 `$'`、`$&` 等会被当替换模式解释，
> three.js 源码里大量出现这种片段——所以必须用**函数式替换**（`() => 内容`）。

**依赖**：无第三方 npm 包。唯一的库是 `lib/three.module.js`（Three.js r160，来自 `/root/efsrepo/FPS`）。

---

## 界面速览

```
┌──────────────────────────┬───────────────────────────┐
│ 左侧（~34% 宽）            │ 右侧：3D 手机              │
│  AN DROID BOOT            │                            │
│  阶段 0 / PMIC 上电  ⏱     │      ┌───────────┐        │
│  [====进度条====]          │      │  屏幕面    │   💡   │
│                           │      │  / 主板面  │        │
│  ┌─ 终端输出 ───────────┐  │      │           │        │
│  │ > power_on soc  ✔   │  │      └───────────┘        │
│  │ > ...               │  │                            │
│  └────────────────────┘  │  屏幕面  主板面  重置视角    │
│  shell> [输入框____]      │                            │
│ ────────────────────────  │      ⏻（长按 / 3D 侧键）    │
│ 可用命令 | 启动日志 | 重新开始│                         │
└──────────────────────────┴───────────────────────────┘
```

| 位置 | 说明 |
|---|---|
| 顶部 `阶段 X / 名称` | 当前阶段（0~9） |
| 顶部 ⏱ | 从按下电源键开始计时（mm:ss） |
| 进度条 | 全局完成度 |
| 终端 | 你敲的命令与系统输出（着色：✔绿 / ✗红 / ⚠黄 / 命令蓝） |
| 输入框 | 支持 **Tab 补全**、↑↓ 选候选、回车执行 |
| 可用命令 | 弹窗列出**当前阶段可用**的命令 + 说明 |
| 启动日志 | 弹窗显示完整终端日志（可复制） |
| 重新开始 | 刷新页面重新开局 |
| 屏幕面 / 主板面 | 切换 3D 手机视角（也可在画布上**拖动旋转 + 滚轮/双指缩放**） |
| ⏻ | 长按 1 秒开机（**也可以点 3D 手机右侧的粉色实体电源键**） |
| 💡 | 提示灯泡（详见下文） |

---

## 玩法（完整步骤）

> 顺序错了会被拦下并计一次「错命令」，但不会卡死，改对继续即可。

### 阶段 0 · PMIC 上电

1. **长按 ⏻ 电源键**（或点 3D 手机右侧粉色实体键）
   → PMIC/EC 消抖（几十毫秒）→ 确认开机
2. **打开 PMIC 供电面板**（开机后会自动弹出，也可输入 `pmic`）
   面板列出 8 条电源轨：

   | 电源轨 | 电压 | 对应部件 |
   |---|---|---|
   | VDD_CORE | 0.80 V | SoC |
   | VDD_DRAM | 1.10 V | DRAM |
   | VDD_UFS | 3.30 V | UFS 存储 |
   | VDD_PMIC | 1.80 V | PMIC |
   | VDD_CHG | 5.00 V | 充电 IC |
   | VDD_AUDIO | 1.80 V | Codec / 音频 |
   | VDD_RF | 3.30 V | RF / PA |
   | VDD_CAM | 2.80 V | 相机模组 |

3. **供电的两种方式**（任选）：
   - **拖**：把电源轨拖到 3D 手机主板面对应的芯片上（拖动时自动切到主板面，并显示落点）
   - **点**：点一下电源轨 → 面板下方出现「给 xxx 选择要供电的部件」→ 点那一格
   - 命令行也能做：`power_on soc`、`power_on ram` …… 用 `power` 查状态
4. **硬性顺序**：必须先给 **SoC（VDD_CORE）或 DRAM（VDD_DRAM）** 供电，
   其余 6 条外设电源轨才能点亮（否则会提示「先给核心电压」）
5. 8 条全部供上 → PMIC 释放复位（RESET_N = high）+ 使能时钟 → 自动进入阶段 1

### 阶段 1 · BootROM

| 命令 | 作用 |
|---|---|
| `bootrom_init` | 初始化 SRAM / 堆栈 / 异常向量 / 基础时钟 / 存储接口 |
| `bootrom_load bl1` | 从 eMMC/UFS 的 boot 分区加载 BL1（也接受 `preloader` / `spl`） |
| `bootrom_verify` | 校验 BL1 签名 / 哈希（SHA-256） |
| `tee_init` | （可选）验证 TrustZone / TEE 安全世界固件 |
| `bootrom_jump` | 校验通过 → 把控制权交给 BL1（→ 阶段 2） |

> 屏幕在这期间是**纯黑**（BootROM 没有显示输出），只有极淡的 BROM 字样。

### 阶段 2 · Bootloader

| 命令 | 作用 |
|---|---|
| `bl1_init` | BL1 / Preloader：安全环境、看门狗、基础存储、加载 BL2 |
| `bl2_dram` | BL2 / SPL：初始化 **DRAM**、PMIC 调压、加载 BL3；⚠ 需要 SoC + DRAM 已供电 |
| `bl3_display` | BL3 / LK：初始化显示 → **此刻屏幕变成 boot logo**，并初始化 USB / fastboot |
| `slot_select _a` | 读 A/B slot 元数据（也可 `_b`） |
| `avb_verify` | AVB 2.0 校验：vbmeta → boot → dtbo → init_boot → vendor_boot → recovery |

做完 `avb_verify` 会**自动弹出「启动命令行」**，四行填好点 **▶ 启动**：

| 字段 | 填什么 | 示例 |
|---|---|---|
| `kernel` | 内核镜像 | `kernel` |
| `dtb` | 设备树 | `/boot/dtb/qcom/sm8650.dtb` |
| `initramfs` | ramdisk | `/init_boot/initramfs.cpio.gz` |
| `cmdline` | 内核命令行 | `console=ttyMSM0,115200n8 androidboot.hardware=qcom init=/init` |

- 不想手填可以点**「自动填写」**
- 也可以命令行 `bl_boot` 打开它，或 `boot_auto` 一键填好、再 `boot` 启动
- 填好后点「启动」**就会直接执行 boot**（不用再敲一次）

### 阶段 3 · Linux Kernel

| 命令 | 作用 |
|---|---|
| `kernel_boot` | 解压并初始化 CPU / 内存管理 / 调度 / 中断 / 定时器（Linux 6.1.25-android14-11） |
| `kernel_parse_dtb` | 解析设备树（dtb / dtbo overlay）→ 平台设备、驱动 |
| `kernel_mount_pseudo` | 挂载 proc / sys / dev |
| `kernel_selinux_init` | SELinux LSM 初始化 |
| `kernel_mount_initramfs` | 把 initramfs 作为初始根文件系统挂上 |
| `exec_init` | 执行 ramdisk 里的 `/init` → first_stage_init（阶段 4） |

> 屏幕此时**仍是 boot logo**（带呼吸感的版本），**不是 dmesg 文本**。

### 阶段 4 · first_stage_init

1. `super_setup` —— 解析 super 动态分区 metadata，创建 **dm-linear 逻辑设备**
2. **按顺序挂载**（`mount <dev> <mp>`，`parts` 可查完整 fstab）：
   - `mount system /system`
   - `mount super /vendor`
   - `mount super /product`
   - `mount super /system_ext`
   - `mount super /odm`
3. **继续挂**（不在 super 里但也必须挂）：
   - `mount metadata /metadata`（未加密元数据，KeyMint / FBE 材料）
   - `mount misc /mnt/vendor/persist`
   - `mount cache /mnt/cache`
4. **解密 /data（FBE）**：
   - `fbe_de_key` → 从 KeyMint 派生 **DE 密钥**
   - `fbe_mount_de` → 解锁 **DE（Device Encrypted）** 部分
   - `mount userdata /data` → 挂上 /data（F2FS + inlinecrypt）
   - CE 部分要等**用户输入锁屏密码**后才解锁（阶段 9）
5. **创建软链接**（`links` 查清单）：
   - `ln -s /system/system_ext /system_ext`
   - `ln -s /system/etc /etc`
   - `ln -s /system/vendor/etc /vendor/etc`
   - `ln -s /system/product/etc /product/etc`
   - `ln -s /system/odm/etc /odm/etc`
   - `ln -s /system/apex /apex`
6. `apex_activate` —— 基础 APEX 挂载（loop + device-mapper）
7. `switch_root` —— 根从 ramdisk 切到 /system → 阶段 5

> ⚠ **`mount system /system` 成功的那一刻，屏幕才从 boot logo 变成开机动画**
> （因为开机动画 bootanimation 要靠 /system 跑起来）。
> 在此之前（含阶段 2 的 BL1/BL2、阶段 3 内核、阶段 4 的 `super_setup`/挂其他分区）屏幕一直是 **boot logo**。

### 阶段 5 · second_stage_init

1. `selinux_setup` —— 加载 SELinux 策略
2. `setenforce 1` —— 进入 Enforcing（可选，加载时会自动 setenforce 1）
3. `second_stage` —— 进入 second_stage，开始解析 rc 文件
4. **逐个加载 rc 文件**（`rc_list` 查清单，10 个）：
   ```
   rc_load /system/etc/init/hw/init.rc
   rc_load /system/etc/init/hw/init.usb.rc
   rc_load /vendor/etc/init/hw/init.qcom.rc
   rc_load /system/etc/init/logd.rc
   rc_load /system/etc/init/servicemanager.rc
   rc_load /vendor/etc/init/vold.rc
   rc_load /system/etc/init/vold.rc
   rc_load /system/etc/init/surfaceflinger.rc
   rc_load /system/etc/init/audioserver.rc
   rc_load /system/etc/init/zygote64.rc
   ```
5. **逐个 start 26 个 native 服务**（`services` 查状态）：
   ```
   start ueventd         start logd          start servicemanager   start vold
   start installd        start apexd         start lmkd             start statsd
   start traced          start tombstoned    start adbd             start system_suspend
   start keystore2       start gatekeeperd   start credstore        start surfaceflinger
   start audioserver     start cameraserver  start mediaserver      start healthd
   start storaged        start netd          start wificond         start wpa_supplicant
   start dnsresolver     start mdnsd
   ```
   - **依赖**：`servicemanager` 必须最先（除 `ueventd` / `logd` 可先）；
     `apexd` 与 `surfaceflinger` 要求 `vold` 已启动
6. 26 个都起来后 → `zygote_start`（或 `start zygote64`）→ 阶段 6

### 阶段 6 · Zygote + ART

| 命令 | 作用 |
|---|---|
| `zygote_start` | `/system/bin/app_process64 --zygote --start-system-server` |
| `zygote_init_art` | 建 ART 虚拟机、加载 Bionic / libc / libart、boot classpath、boot.art / boot.oat |
| `zygote_preload` | 预加载 3000+ 类与资源、监听 zygote socket |
| `zygote_fork_systemserver` | fork() 出 system_server（→ 阶段 7） |

### 阶段 7 · SystemServer

1. `systemserver_main` —— 进入 SystemServer.main()
2. **引导服务 13 个**（必须**全部启动完**才能启动核心服务；**第一条必须是 `ActivityManagerService`**）
   ```
   start-service ActivityManagerService        start-service ActivityTaskManagerService
   start-service PowerManagerService           start-service PackageManagerService
   start-service WindowManagerService          start-service DisplayManagerService
   start-service InputManagerService           start-service UserManagerService
   start-service SensorManagerService          start-service LightsService
   start-service VibratorManagerService        start-service RecoverySystemService
   start-service BootStatisticsService
   ```
3. **核心服务 43 个**（`services java` 可看完整清单与状态）
   ```
   BatteryService UsageStatsService WebViewUpdateService CpuTrackerService ThermalManagerService
   NotificationManagerService AlarmManagerService JobSchedulerService StatusBarManagerService
   StorageManagerService AccountManagerService ContentService ClipboardService BackupManagerService
   DownloadManagerService ConnectivityService WifiService WifiP2pService BluetoothManagerService
   TelephonyRegistry Telecom NsdService VpnManagerService AudioService MediaSessionService
   MediaProjectionManagerService CameraService LocationManagerService DevicePolicyManagerService
   TrustManagerService KeyChainService AccessibilityManagerService AutofillManagerService
   TextServicesManagerService ShortcutService LocaleManagerService AppOpsService
   PermissionManagerService RoleManagerService LauncherAppsService OverlayManagerService
   DreamManagerService SchedulingPolicyService
   ```
4. `boot_completed` —— 发出 BOOT_COMPLETED 前的系统就绪信号 → 阶段 8

### 阶段 8 · SystemUI / Launcher3 / 用户空间

1. `systemui_start` —— 启动 SystemUI
2. **10 个 SystemUI 部件**（`systemui_part <名称>`，`services sysui` 查清单）：
   ```
   StatusBar  Keyguard  NavigationBar  NotificationShade  QuickSettings
   Recents    VolumeUI  HeadsUp         BiometricUI        ScreenRecord
   ```
3. `launcher_start` —— AMS 启动 Home Intent → Launcher3（桌面图标）
4. **16 个系统应用**（`app_start <名称>`）：
   ```
   Settings PermissionController PackageInstaller DocumentsUI
   MediaProvider ExternalStorageProvider DownloadProvider TeleService
   InCallUI Mms Bluetooth NFC
   PrintSpooler CaptivePortalLogin HTMLViewer WebView
   ```

完成后屏幕变成**锁屏**（时钟 + 密码键盘 + 密码圆点）。

### 阶段 9 · 解锁 → 通关

两种输入方式：

- 命令行：`unlock 123456`
- 或切到「屏幕面」，在 3D 手机的**数字键盘**上点出 `123456`

解锁后：KeyMint 派生 CE 密钥 → vold 解锁 CE → CE 存储可访问 → BOOT_COMPLETED → 进入**桌面**,
**2 秒后**弹出通关面板（耗时 / 未成功开启项 / 分数 / 评级）。

---

## 常用查看命令

这些**不推进流程**，只是方便你确认当前状态：

| 命令 | 说明 |
|---|---|
| `help` | 列出**当前阶段**可用的命令 |
| `ls` | 列出挂载点 |
| `power` | 查看 8 条电源轨的供电状态（`●` 已供 / `○` 未供） |
| `pmic` | 重新打开 PMIC 供电面板 |
| `parts` | 查看 fstab 分区表与挂载状态 |
| `links` | 查看需要创建的软链接 |
| `rc_list` | 查看 10 个 rc 文件的加载状态 |
| `services` | 查看 26 个 native 服务状态 |
| `services java` | 查看 SystemServer 的 Bootstrap / Core 服务状态 |
| `services sysui` | 查看 SystemUI 部件与系统应用状态 |

**Tab 补全**：输入框按 <kbd>Tab</kbd> 会弹出候选（命令名 + 参数，如 `mount` 的 9 个分区、
`start` 的 26 个服务、`start-service` 的 56 个服务、`rc_load` 的 10 个 rc 文件……）。
用 <kbd>↑</kbd><kbd>↓</kbd> 选，回车采用；直接回车执行当前输入。

---

## 屏幕显示对照

| 阶段 | 屏幕 | 时机说明 |
|---|---|---|
| 0 PMIC 上电 | **关（黑）** | 开机前 |
| 1 BootROM | **纯黑** | 极淡 BROM 点阵（BootROM 无显示输出） |
| 2 Bootloader | **黑** → **boot logo** | `bl1_init` / `bl2_dram` 仍黑；**`bl3_display` 之后才出 logo** |
| 3 Kernel | **boot logo**（带呼吸感） | 不是 dmesg；底部有一条不确定进度条 |
| 4 first_stage_init | **boot logo** → **开机动画** | **`mount system /system` 成功后**才切到开机动画 |
| 5 second_stage_init | **开机动画** | 旋转圆环 + 进度条 |
| 6 Zygote + ART | **开机动画** | |
| 7 SystemServer | **开机动画** | |
| 8 SystemUI / Launcher | **锁屏** | 时钟 + 6 位密码圆点 + 3×4 数字键盘 |
| 9 解锁后 | **桌面** | 状态栏 / 12 个图标 / dock / 导航栏 |

---

## 提示灯泡

右上角 💡 灯泡，任何时候都能点开：

- **每个阶段都有一组提示**（4~8 条），用「上一条 / 下一条」翻页
- 每条都写清楚：**做什么 → 具体命令 → 为什么 / 注意点**
- 面板底部有 **「本阶段进度 N/M」**，并列出**还没做具体项**
  （例如阶段 4 会列出 `○ mount /vendor　○ fbe_de_key　○ ln -s → /etc　…`）
- 进度会根据你的操作**实时更新**；全部做完显示 `✔ 本阶段已全部完成`
- 进入新阶段时灯泡会**脉冲**提醒

> 看提示会记一次 `hintsUsed`，在评分里略微扣分（每条 -1，最多 -10）。

---

## 评分规则

通关后弹出通关面板，包含：

- **耗时**（从按下电源键算起，显示为「X 小时 Y 分钟 Z 秒」/「X 分 Y 秒」/「X 秒」）
- **未成功开启 / 遗漏项**（一条条列出来；全做完会显示 `✔ 所有阶段全部成功开启！`）
- **分数 0~100** 与 **评级**：

| 评级 | 分数 | 称号 |
|---|---|---|
| S | ≥ 95 | 神级硬件工程师 |
| A | ≥ 85 | 老练的 BSP 工程师 |
| B | ≥ 72 | 合格的 Android 玩家 |
| C | ≥ 60 | 勉强点亮设备 |
| D | < 60 | 勉强开机 |

扣分因素（满分 100）：

| 扣分项 | 规则 |
|---|---|
| 耗时 | >30 分钟 -45；>15 分钟 -32；>10 分钟 -22；>5 分钟 -12；>3 分钟 -5 |
| 错命令 `wrongCmds` | 每次 -2，最多 -30 |
| 顺序错误 `orderSkips` | 每次 -3，最多 -15 |
| 看提示 `hintsUsed` | 每次 -1，最多 -10 |
| 完成度缺口 | `(100 - 完成度%) × 0.4` |

---

## 项目结构

```
androidboot/
├── androidboot-single.html  # ★ 单文件版（HTML+CSS+JS+three 全内联，可直接双击）
├── build.mjs                # 打包脚本：node build.mjs → 生成上面那个单文件
├── index.html            # 页面骨架（只引入 css + js，不写逻辑）
├── css/
│   └── style.css         # 全部样式（含 PMIC 面板、提示灯泡、弹层、通关面板）
├── js/
│   ├── main.js           # 装配层：UI 绑定 / PMIC 拖拽+点选 / 启动命令行 /
│   │                     #         提示灯泡 + 本阶段进度 / 电源键 / 通关面板
│   ├── state.js          # 全局状态 G + 各阶段数据表 + 进度计算 + 评分
│   ├── model.js          # Three.js 手机模型（屏幕面 + 主板面）与相机控制、拾取
│   ├── screen.js         # 手机屏幕内容渲染（黑屏/logo/内核/开机动画/锁屏/桌面）
│   ├── commands.js       # 命令表（阶段 0~4）+ 阶段推进 + 电源轨逻辑
│   ├── commands2.js      # 命令表（阶段 5~9）+ 命令分发 + Tab 补全
│   ├── hints.js          # 每个阶段的 💡 提示文案
│   └── terminal.js       # 终端输出 + 输入框 + 补全浮层
└── lib/
    └── three.module.js   # Three.js r160（来自 /root/efsrepo/FPS）
```

**数据规模**（都在 `state.js` 里，改数字就能改难度）：

| 名称 | 数量 |
|---|---|
| `POWER_PARTS` 电源轨 | 8 |
| `PARTITIONS` 分区 | 9 |
| `SYMLINKS` 软链接 | 6 |
| `RC_FILES` rc 文件 | 10 |
| `NATIVE_SERVICES` native 服务 | 26 |
| `BOOTSTRAP_SERVICES` 引导服务 | 13 |
| `CORE_SERVICES` 核心服务 | 43 |
| `SYSTEM_UI_PARTS` SystemUI 部件 | 10 |
| `SYSTEM_APPS` 系统应用 | 16 |
| `PHASES` 阶段 | 10（0~9） |
| 命令总数 | 52 |

### 约定

- **所有工作区文件操作**用绝对路径（根：`/data/user/0/com.ai.assistance.operit/files/workspace`），
  项目内部引用用相对路径（`./state.js`、`../lib/three.module.js`）—— 相对路径只在**文件内容里**用
- 命令定义写在 `commands.js` / `commands2.js`，统一格式：
  `def('名字', (args) => {...}, '说明', 阶段号)`
  阶段号 = 该命令最早可用的阶段（`-1` 表示任何时候都能用）
- 每个阶段推进用 `setPhase(n)`，它会同时切换屏幕（`screenForPhase(n)`）并刷新 UI

---

## 技术说明

- **Three.js r160**，`WebGLRenderer` + 自写轨道相机（拖拽旋转 / 滚轮·双指缩放，带惯性）
- **手机模型**：金属中框 + 前面板 + 屏幕（CanvasTexture 实时更新）+ 背面
  主板 PCB / 8 颗芯片 / 电池 / 排线 / 螺丝 / 摄像头模组。**没有后盖**，转过去就能看到内部
- **屏幕内容**：`screen.js` 用 2D canvas 画（1024×2048）→ `CanvasTexture` → 每帧更新
  - 8 种模式：`off / bootrom / logo / kernel / anim / lock / desktop`
- **供电指示**：每条电源轨对应一颗小灯（`MeshStandardMaterial` + `emissive`），
  供电后亮绿；对应芯片本体也发亮
- **3D 拾取**：
  - `pick3D(x,y)` —— 射线拾取 3D 手机侧面的**实体电源键 / 音量键**
  - `pickScreenPixel(x,y)` —— 把点击换算到屏幕 canvas 像素（用于锁屏键盘）
  - `projectPartToCanvas(id)` —— 把芯片投影回屏幕坐标（用于 PMIC 拖拽落点）
- **锁屏键盘**：`lockKeyAt(px,py)` 按**方格**命中（先算行列，再校验半径 46 < 半格 50，相邻键不重叠）
- **触摸去重**：有触摸设备时只走 `touchend`（并 `preventDefault` 阻止合成 click），
  桌面鼠标才走 `click` —— 否则点一个键会记两次（123456 变 112233）
- **健壮性**：PMREM 环境贴图 try/catch 兜底；渲染循环 try/catch（失败只记一次日志）；
  3D 初始化失败也能用命令行走完流程（UI 先绑、3D 后初始化）

### 已知限制

- 需要 WebGL（移动端浏览器一般都有）
- **分体版**必须走 HTTP（`file://` 下浏览器禁止加载 ES module）；
  **单文件版**（`androidboot-single.html`）不受这个限制，双击就能跑
- 3D 初始化失败时会提示「3D 初始化失败」，此时命令行仍可用，但看不到屏幕内容
- 单文件版约 1.4 MB（主要是内联的 three.js 源码）
