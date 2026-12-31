/* =========================================================
   screen.js — 手机屏幕内容渲染（canvas 2D → three 纹理）
   状态：off / black / bootrom / logo / kernel / anim / lock / desktop
   ========================================================= */
import { drawScreen, screenSize } from './model.js';

let mode = 'off';       // 屏幕模式
let animT = 0;
let bootProgress = 0;   // 0..1 开机动画进度
let logLines = [];      // 控制台模式下的文字
let unlockDigits = '';  // 锁屏已输入
let desktopApps = [];
let faultLabel = '';    // 故障屏上附加的一行字（可选）

const W = 1024, H = 2048;

/* ---------- 主循环（由 main 调用） ---------- */
export function renderScreenFrame(dt){
  animT += dt;
  if (mode === 'off') return;
  drawScreen((ctx) => {
    ctx.clearRect(0, 0, W, H);
    switch (mode){
      case 'black':   drawBlack(ctx); break;
      case 'bootrom': drawBootrom(ctx); break;
      case 'logo':    drawLogo(ctx); break;
      case 'kernel':  drawKernel(ctx); break;
      case 'anim':    drawBootAnim(ctx); break;
      case 'lock':    drawLock(ctx); break;
      case 'desktop': drawDesktop(ctx); break;

      /* ---- 故障 / 失败屏 ---- */
      case 'redavb':      drawRedAvb(ctx); break;        /* AVB 失败（解锁） */
      case 'bootlogo_bad':drawBootLogoBad(ctx); break;   /* 未解锁 · 镜像损坏 */
      case 'reduncaught': drawRedUncaught(ctx); break;   /* 红屏：bootloader 校验失败 */
      case 'panic':       drawPanic(ctx); break;         /* kernel panic */
      case 'anim_stuck':  drawAnimStuck(ctx); break;     /* 卡开机动画 */
      case 'bootloop':    drawBootloop(ctx); break;      /* bootloop */
      case 'verity':      drawVerity(ctx); break;        /* dm-verity 失败 */
      case 'death':       drawDeath(ctx); break;         /* 硬件烧毁 */

      default:        drawBlack(ctx);
    }
  });
}

export function setScreenMode(m){ mode = m; animT = 0; }
export function getScreenMode(){ return mode; }
export function setFaultLabel(s){ faultLabel = s || ''; }
export function setBootProgress(p){ bootProgress = Math.max(0, Math.min(1, p)); }
export function pushLogLine(s){ logLines.push(s); if (logLines.length>40) logLines.shift(); }
export function clearLogLines(){ logLines = []; }
export function setUnlockDigits(d){ unlockDigits = d; }
export function setDesktopApps(a){ desktopApps = a; }

/* =========================================================
   各屏幕绘制
   ========================================================= */
/* ---------- 安卓机器人（正立版） ----------
   经典 Android mascot：半圆头 + 2 根天线 + 2 只圆眼 + 圆角矩形躯干 +
   2 只圆角手臂 + 2 条腿。cx/cy 是机器人的「躯干中心」，s 是缩放。 */
function drawAndroidRobot(ctx, cx, cy, s, col){
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.fillStyle = col;
  ctx.strokeStyle = col;
  ctx.lineCap = 'round';
  /* 头：上半圆（宽 100，高 50） */
  ctx.beginPath();
  ctx.arc(0, -34, 50, Math.PI, 0, false);
  ctx.closePath();
  ctx.fill();
  /* 天线 */
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(-30, -80); ctx.lineTo(-45, -105); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(30, -80);  ctx.lineTo(45, -105);  ctx.stroke();
  /* 眼睛（用黑色抠出来，保持不透明） */
  const eyeBg = '#000000';
  ctx.fillStyle = eyeBg;
  ctx.beginPath(); ctx.arc(-17, -52, 7, 0, Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(17, -52, 7, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = col;
  /* 躯干（圆角矩形） */
  ctx.beginPath(); ctx.roundRect(-46, -26, 92, 74, 10); ctx.fill();
  /* 手臂（两条圆角竖条） */
  ctx.beginPath(); ctx.roundRect(-64, -26, 14, 54, 7); ctx.fill();
  ctx.beginPath(); ctx.roundRect(50, -26, 14, 54, 7); ctx.fill();
  /* 腿 */
  ctx.beginPath(); ctx.roundRect(-30, 52, 14, 40, 7); ctx.fill();
  ctx.beginPath(); ctx.roundRect(16, 52, 14, 40, 7); ctx.fill();
  ctx.restore();
}

function drawBlack(ctx){
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
}
function drawBootrom(ctx){
  ctx.fillStyle = '#000'; ctx.fillRect(0,0,W,H);
  // 真实 BootROM 无显示输出，这里仅留一个极淡的点阵标记
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = '#4fe08a';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('BROM', W/2, H - 60);
  ctx.globalAlpha = 1;
}
/* 开机 logo（bootloader 阶段） —— 真正的 Android 开机画面：
   黑底 + 居中一个绿色安卓机器人 + 下面写着 android */
function drawLogo(ctx){
  ctx.fillStyle = '#000'; ctx.fillRect(0,0,W,H);
  const cx = W/2, cy = H*0.44;
  /* 机器人（绿色） */
  ctx.save();
  ctx.shadowColor = '#3ddc84';
  ctx.shadowBlur = 26;
  drawAndroidRobot(ctx, cx, cy, 2.6, '#3ddc84');
  ctx.restore();
  /* 下方 android 字样 */
  ctx.fillStyle = '#3ddc84';
  ctx.font = '700 74px "Product Sans",Roboto,"Noto Sans SC",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('android', cx, H*0.64);
}
/* 内核阶段：屏幕上还是开机画（logo），只是略微呼吸（不显示任何日志） */
function drawKernel(ctx){
  const pulse = 0.5 + 0.5*Math.sin(animT * 2.2);
  ctx.fillStyle = '#000'; ctx.fillRect(0,0,W,H);
  const cx = W/2, cy = H*0.44;
  ctx.save();
  ctx.shadowColor = '#3ddc84';
  ctx.shadowBlur = 18 + pulse * 16;
  drawAndroidRobot(ctx, cx, cy, 2.6, '#3ddc84');
  ctx.restore();
  ctx.fillStyle = `rgba(61,220,132,${0.55 + pulse*0.45})`;
  ctx.font = '700 74px "Product Sans",Roboto,"Noto Sans SC",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('android', cx, H*0.64);
}
/* 开机动画：绿色安卓机器人 + 绕它转的圆环（原版 bootanimation 的感觉） */
function drawBootAnim(ctx){
  ctx.fillStyle = '#000'; ctx.fillRect(0,0,W,H);
  const cx = W/2, cy = H*0.44;
  const t = animT;
  /* 旋转的光环（青绿） */
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#3ddc84';
  ctx.lineWidth = 8;
  ctx.shadowColor = '#3ddc84'; ctx.shadowBlur = 30;
  const a0 = t * 1.6;
  ctx.beginPath(); ctx.arc(0, 0, 300, a0, a0 + Math.PI*1.1); ctx.stroke();
  ctx.restore();
  /* 机器人 */
  ctx.save();
  ctx.shadowColor = '#3ddc84';
  ctx.shadowBlur = 22;
  drawAndroidRobot(ctx, cx, cy, 2.4, '#3ddc84');
  ctx.restore();
  /* 进度条 */
  const barY = H*0.80, bw = W*0.62, bx = (W-bw)/2;
  ctx.fillStyle = 'rgba(61,220,132,.25)';
  ctx.fillRect(bx, barY, bw, 8);
  ctx.fillStyle = '#3ddc84';
  ctx.fillRect(bx, barY, bw * bootProgress, 8);
}

function drawLock(ctx){
  drawBlack(ctx);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0a1a2e'); g.addColorStop(0.5, '#122b44'); g.addColorStop(1, '#060d16');
  ctx.fillStyle = g; ctx.fillRect(0,0,W,H);

  const now = new Date();
  const hh = String(now.getHours()).padStart(2,'0');
  const mm = String(now.getMinutes()).padStart(2,'0');
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 190px -apple-system,sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`${hh}:${mm}`, W/2, 480);
  ctx.font = '34px sans-serif';
  ctx.fillStyle = 'rgba(200,220,240,.75)';
  const wk = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][now.getDay()];
  ctx.fillText(`${wk}, 现在`, W/2, 540);

  ctx.save();
  ctx.translate(W/2, 700);
  ctx.strokeStyle = '#9fc8ee'; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.arc(0, -30, 24, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = '#9fc8ee';
  ctx.beginPath(); ctx.roundRect(-30, -10, 60, 48, 8); ctx.fill();
  ctx.restore();

  const dots = 6;
  const dy = 900, gap = 60;
  const startX = W/2 - (dots-1)*gap/2;
  for (let i=0;i<dots;i++){
    ctx.beginPath();
    ctx.arc(startX + i*gap, dy, 12, 0, Math.PI*2);
    if (i < unlockDigits.length){
      ctx.fillStyle = '#4fe08a'; ctx.fill();
    } else {
      ctx.strokeStyle = '#4a6a86'; ctx.lineWidth = 3; ctx.stroke();
    }
  }

  const keys = ['1','2','3','4','5','6','7','8','9','*','0','#'];
  const kx0 = W/2 - 150, ky0 = 1050, kw = 100, kh = 110;
  for (let i=0;i<12;i++){
    const r = Math.floor(i/3), c = i%3;
    const x = kx0 + c*kw + kw/2, y = ky0 + r*kh;
    ctx.strokeStyle = 'rgba(120,170,220,.22)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 44, 0, Math.PI*2); ctx.stroke();
    ctx.fillStyle = '#dfe9f5';
    ctx.font = '52px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(keys[i], x, y-2);
  }

  ctx.fillStyle = 'rgba(160,190,220,.55)';
  ctx.font = '26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('输入锁屏密码解锁', W/2, H - 90);
  ctx.textBaseline = 'alphabetic';
}

function drawDesktop(ctx){
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#132a44'); g.addColorStop(0.4, '#1b4a6e');
  g.addColorStop(0.7, '#123a5a'); g.addColorStop(1, '#08131f');
  ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
  const rg = ctx.createRadialGradient(W*0.3, H*0.25, 40, W*0.3, H*0.25, 600);
  rg.addColorStop(0, 'rgba(80,180,255,.25)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg; ctx.fillRect(0,0,W,H);

  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, 70);
  ctx.fillStyle = '#fff'; ctx.font = '32px sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const now = new Date();
  ctx.fillText(`${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`, 40, 36);
  ctx.textAlign = 'right';
  ctx.font = '28px sans-serif';
  ctx.fillText('▲ 5G  100%', W-40, 36);

  const cols = 4;
  const apps = desktopApps.length ? desktopApps : [
    {n:'Phone',c:'#2de28a'},{n:'Messages',c:'#3aa0ff'},{n:'Camera',c:'#ff8a5a'},
    {n:'Browser',c:'#8f6bff'},{n:'Gallery',c:'#2de0c8'},{n:'Clock',c:'#f5c451'},
    {n:'Settings',c:'#5a7f9f'},{n:'Music',c:'#ff6b9a'},{n:'Files',c:'#f59e2d'},
    {n:'Calendar',c:'#4f8bff'},{n:'Maps',c:'#3ecf6e'},{n:'Notes',c:'#d0a03a'}
  ];
  const iconSize = 108;
  const gapX = 56, gapY = 74;
  const gridW = cols*iconSize + (cols-1)*gapX;
  const gx0 = (W - gridW)/2;
  const gy0 = 180;
  apps.slice(0, 16).forEach((a, i) => {
    const r = Math.floor(i/cols), c = i%cols;
    const x = gx0 + c*(iconSize+gapX), y = gy0 + r*(iconSize+60+gapY);
    ctx.fillStyle = a.c;
    ctx.beginPath(); ctx.roundRect(x, y, iconSize, iconSize, 26); ctx.fill();
    const lg = ctx.createLinearGradient(x, y, x, y+iconSize);
    lg.addColorStop(0, 'rgba(255,255,255,.22)'); lg.addColorStop(1, 'rgba(0,0,0,.15)');
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.roundRect(x, y, iconSize, iconSize, 26); ctx.fill();
    ctx.fillStyle = '#eaf4ff'; ctx.font = '24px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText(a.n, x + iconSize/2, y + iconSize + 10);
  });

  const dockY = H - 210;
  ctx.fillStyle = 'rgba(10,20,32,.55)';
  ctx.beginPath(); ctx.roundRect(40, dockY, W-80, 160, 44); ctx.fill();
  const dockApps = ['#2de28a','#3aa0ff','#ff8a5a','#8f6bff'];
  dockApps.forEach((c, i) => {
    const x = 120 + i*(W-240)/3 - 44;
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.roundRect(x, dockY+28, 96, 96, 24); ctx.fill();
  });

  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.fillRect(0, H-80, W, 80);
  ctx.fillStyle = 'rgba(220,235,255,.7)';
  ctx.beginPath(); ctx.roundRect(W/2-90, H-48, 180, 10, 5); ctx.fill();
}

/* =========================================================
   故障 / 失败屏
   ========================================================= */

/* 通用的「黑底 + 居中段落」绘制，返回绘制高度 */
function centerBlock(ctx, lines, opts){
  opts = opts || {};
  const { color = '#fff', size = 46, gap = 26, y0 = 0, weight = '600', align = 'center' } = opts;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  let y = y0;
  for (const ln of lines){
    ctx.font = `${weight} ${ln.size || size}px ${ln.font || 'Roboto,"Noto Sans SC",sans-serif'}`;
    ctx.fillStyle = ln.color || color;
    ctx.fillText(ln.t, ln.x != null ? ln.x : W/2, y);
    y += (ln.size || size) * 1.35 + gap;
  }
  return y;
}

/* ---------- 通用：红色三角感叹号（recovery 的 no-command 标志） ----------
   cx/cy = 三角中心，r = 外接圆半径 */
function drawRedTriWarn(ctx, cx, cy, r){
  ctx.save();
  ctx.translate(cx, cy);
  ctx.shadowColor = 'rgba(255,45,45,.9)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#ff2b2b';
  /* 圆角等边三角形（尖朝上） */
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.92, r * 0.72);
  ctx.lineTo(-r * 0.92, r * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  /* 白色感叹号 */
  ctx.fillStyle = '#ffffff';
  const bw = r * 0.22, bh = r * 0.72;
  ctx.beginPath();
  ctx.roundRect(-bw/2, -bh*0.42, bw, bh*0.78, bw*0.42);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, bh*0.62, bw*0.62, 0, Math.PI*2);
  ctx.fill();
  ctx.restore();
}
/* ---------- 躺倒的安卓机器人（no command 画面） ----------
   机器人仰面躺倒：头在左、腿朝右，胸口挖空一个红色三角感叹号。
   实际做法：先画正立机器人，再把整个坐标系旋转 -90°，然后叠三角。 */
function drawLyingRobot(ctx, cx, cy, s, col){
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 2);     /* 躺倒：头朝左、脚朝右（对着 no command 真机图） */
  drawAndroidRobot(ctx, 0, 0, s, col);
  ctx.restore();
}

/* =========================================================
   AVB 校验失败（纯 AVB，不提解锁）
   黑底 + 红色感叹号（大）+ 白字：
     Your device is corrupt.
     It can't be trusted and will not boot.
     Visit this link on another device: g.co/ABH
   ========================================================= */
function drawRedAvb(ctx){
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const cx = W/2;
  /* 红色三角感叹号（大） */
  drawRedTriWarn(ctx, cx, H*0.34, 170);
  /* 白字（全部纯白，不用灰） */
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 56px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('Your device is corrupt.', cx, H*0.50);
  ctx.font = '600 48px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText("It can't be trusted and will not boot.", cx, H*0.55);
  ctx.fillStyle = '#ff3b3b';
  ctx.font = '700 46px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('Visit this link on another device:', cx, H*0.63);
  ctx.fillText('g.co/ABH', cx, H*0.68);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 40px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('AVB 校验失败 — 设备已损坏', cx, H*0.78);
}
/* bootloader 未解锁 + boot/recovery 镜像损坏：
   logo 上叠红字。全部红/白，不用灰。 */
function drawBootLogoBad(ctx){
  drawLogo(ctx);
  ctx.save();
  const y0 = H*0.76;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, y0 - 110, W, 260);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ff3b3b';
  ctx.font = '700 46px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('未解锁 · boot / recovery 镜像损坏', W/2, y0 - 40);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 40px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('The current boot image (boot/recovery)', W/2, y0 + 24);
  ctx.fillText('is not verified and appears to be corrupt.', W/2, y0 + 76);
  ctx.restore();
}
/* ---------- BootROM 验签红屏 ---------- */
function drawRedUncaught(ctx){
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.shadowColor = 'rgba(255,60,60,.85)';
  ctx.shadowBlur = 30;
  ctx.fillStyle = '#ff2b2b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '800 76px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('SECURITY FAILURE', W*0.5, H*0.38);
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 50px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('BL1 签名校验失败', W*0.5, H*0.46);
  ctx.font = '500 42px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('SHA-256 不匹配 / root of trust 无法验证', W*0.5, H*0.535);
  ctx.fillText('引导已停止 —— 设备进入下载 / EDL 模式', W*0.5, H*0.585);
  ctx.fillStyle = '#ff3b3b';
  ctx.font = '700 46px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('请重新校验镜像：bootrom_verify', W*0.5, H*0.68);
}
/* =========================================================
   no command 画面（king：kernel panic 改成了这个）
   黑底 + 躺倒的绿色安卓机器人（头朝右）+ 胸口红色三角感叹号
   + 下方白字 "No command"
   ========================================================= */
function drawPanic(ctx){
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const cx = W/2, cy = H*0.44;
  /* 躺倒的绿色机器人 */
  ctx.save();
  ctx.shadowColor = '#3ddc84';
  ctx.shadowBlur = 26;
  drawLyingRobot(ctx, cx, cy, 2.0, '#3ddc84');
  ctx.restore();
  /* 胸口：红色三角感叹号（挖空：先用黑圆剥一个盘子，再画三角） */
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 132, 0, Math.PI*2);
  ctx.fillStyle = '#000'; ctx.fill();
  ctx.restore();
  drawRedTriWarn(ctx, cx, cy, 118);
  /* 下方白字 */
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 84px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('No command', cx, H*0.76);
}
/* 卡在开机动画：转环 + 机器人 + 停在 62% 的条（不用灰字） */
function drawAnimStuck(ctx){
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const cx = W/2, cy = H*0.44;
  const t = animT;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#3ddc84';
  ctx.lineWidth = 8;
  ctx.shadowColor = '#3ddc84'; ctx.shadowBlur = 30;
  const a0 = t * 0.35;
  ctx.beginPath(); ctx.arc(0, 0, 300, a0, a0 + Math.PI*1.1); ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.shadowColor = '#3ddc84'; ctx.shadowBlur = 22;
  drawAndroidRobot(ctx, cx, cy, 2.4, '#3ddc84');
  ctx.restore();
  /* 进度条停在 62% */
  const barY = H*0.80, bw = W*0.62, bx = (W-bw)/2;
  ctx.fillStyle = 'rgba(61,220,132,.25)';
  ctx.fillRect(bx, barY, bw, 8);
  ctx.fillStyle = '#3ddc84';
  ctx.fillRect(bx, barY, bw * 0.62, 8);
  /* 底部红字 */
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ff3b3b';
  ctx.font = '700 44px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('卡在开机动画 — /data 解密 / 服务拒绝 / zygote 挂了', cx, H - 150);
}
/* bootloop：每 1.6 秒在 [logo] 和 [黑] 之间闪 */
function drawBootloop(ctx){
  const period = 1.6;
  const t = animT % period;
  if (t < 0.9){
    drawLogo(ctx);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, H*0.76, W, 240);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ff3b3b';
    ctx.font = '700 52px Roboto,"Noto Sans SC",sans-serif';
    ctx.fillText('BOOTLOOP — 反复重启中', W/2, H*0.83);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 40px Roboto,"Noto Sans SC",sans-serif';
    ctx.fillText(`第 ${Math.floor(animT / period) + 1} 次重启`, W/2, H*0.885);
  } else {
    drawBlack(ctx);
  }
}
/* dm-verity / 系统分区校验失败（只红/白） */
function drawVerity(ctx){
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.save();
  ctx.shadowColor = 'rgba(255,60,60,.85)';
  ctx.shadowBlur = 26;
  ctx.fillStyle = '#ff3b3b';
  ctx.font = '800 64px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('dm-verity 校验失败', W/2, H*0.38);
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 46px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('/system 哈希树不匹配 — 系统分区被改过', W/2, H*0.47);
  ctx.fillText('verity: device-mapper target corrupted', W/2, H*0.535);
  ctx.fillText('init: refusing to mount corrupt rootfs', W/2, H*0.585);
  ctx.fillStyle = '#ff3b3b';
  ctx.font = '700 46px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('重新挂载 /system 让 dm-verity 重新校验', W/2, H*0.68);
}
/* 硬件烧毁：PMIC 冒烟（只红/白） */
function drawDeath(ctx){
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const t = animT;
  const g = ctx.createRadialGradient(W/2, H*0.5, 60, W/2, H*0.5, 720);
  const a = 0.14 + 0.06 * Math.sin(t * 2.2);
  g.addColorStop(0, `rgba(255,90,40,${a})`);
  g.addColorStop(0.6, `rgba(120,30,10,${a * 0.5})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.save();
  ctx.shadowColor = 'rgba(255,70,40,.9)';
  ctx.shadowBlur = 34;
  ctx.fillStyle = '#ff5a3c';
  ctx.font = '800 86px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('PMIC 烧了', W/2, H*0.40);
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 50px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('电源轨短路 · 过流保护 (OCP) 触发', W/2, H*0.49);
  ctx.font = '500 44px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('VDD_CORE 对地短路，电流 > 3.2 A', W/2, H*0.555);
  ctx.fillText('芯片结温 118 ℃ —— 硬件物理损坏', W/2, H*0.605);
  ctx.fillText('软件救不回来了，只能换一台机器重来', W/2, H*0.655);
  ctx.fillStyle = '#ff3b3b';
  ctx.font = '700 44px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('只能点「重来」', W/2, H*0.76);
}

/* ---------- 锁屏键盘点击区域 ----------
   注意：kw=100，命中半径必须 < 50，否则相邻键的圆会重叠，
   点右的键可能命中左的键（输入 123456 会变样）。这里用方格命中区，
   先按行列算最近格，再校验是否在按键半径内。 */
export function lockKeyAt(px, py){
  const kx0 = W/2 - 150, ky0 = 1050, kw = 100, kh = 110;
  const c = Math.floor((px - kx0) / kw);
  const r = Math.floor((py - ky0) / kh);
  if (c < 0 || c > 2 || r < 0 || r > 3) return null;
  const cx = kx0 + c*kw + kw/2;
  const cy = ky0 + r*kh;
  // 为了保留圆形手感，仍然要求落在按键半径内，但不能超过半格
  if (Math.hypot(px - cx, py - cy) > 46) return null;
  return ['1','2','3','4','5','6','7','8','9','*','0','#'][r*3 + c];
}

export function screenDims(){ return { W, H }; }