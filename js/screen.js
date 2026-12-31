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

function drawLogo(ctx){
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#000'); g.addColorStop(1, '#02060a');
  ctx.fillStyle = g; ctx.fillRect(0,0,W,H);

  const cx = W/2, cy = H*0.46;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#2de28a';
  ctx.lineWidth = 6;
  ctx.shadowColor = '#2de28a';
  ctx.shadowBlur = 26;
  ctx.beginPath(); ctx.arc(0, 0, 130, 0, Math.PI*2); ctx.stroke();

  ctx.fillStyle = '#2de28a';
  ctx.shadowBlur = 18;
  ctx.beginPath(); ctx.roundRect(-52, -48, 104, 96, 16); ctx.fill();
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-34,-48); ctx.lineTo(-46,-76); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(34,-48); ctx.lineTo(46,-76); ctx.stroke();
  ctx.fillStyle = '#04140c';
  ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.arc(-26,-16,9,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(26,-16,9,0,Math.PI*2); ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#4a7a63';
  ctx.font = '600 26px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('Bootloader  ·  LK / ABL', cx, H*0.72);
  ctx.font = '20px monospace';
  ctx.fillStyle = '#25443a';
  ctx.fillText('verified · AVB 2.0', cx, H*0.76);
}

/* 内核阶段：真机上屏幕显示的还是开机画（logo），不是 dmesg 文本。
   这里画成一个「稍小一点、带呼吸感」的 logo，底部一行小字表示仍在引导。 */
function drawKernel(ctx){
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#000'); g.addColorStop(1, '#02060a');
  ctx.fillStyle = g; ctx.fillRect(0,0,W,H);

  const cx = W/2, cy = H*0.46;
  const pulse = 0.5 + 0.5*Math.sin(animT * 2.2);

  ctx.save();
  ctx.translate(cx, cy);

  // 外圈：轻微呼吸的圆环
  ctx.strokeStyle = '#2de28a';
  ctx.lineWidth = 6;
  ctx.shadowColor = '#2de28a';
  ctx.shadowBlur = 18 + pulse * 16;
  ctx.beginPath(); ctx.arc(0, 0, 116, 0, Math.PI*2); ctx.stroke();

  // 中心机器人
  ctx.fillStyle = '#2de28a';
  ctx.shadowBlur = 14;
  ctx.beginPath(); ctx.roundRect(-46, -42, 92, 84, 14); ctx.fill();
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-30,-42); ctx.lineTo(-42,-68); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(30,-42); ctx.lineTo(42,-68); ctx.stroke();
  ctx.fillStyle = '#04140c';
  ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.arc(-23,-14,8,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(23,-14,8,0,Math.PI*2); ctx.fill();
  ctx.fillStyle = `rgba(45,226,138,${0.45 + pulse*0.55})`;
  ctx.beginPath(); ctx.arc(-23,-14,3+pulse*2,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(23,-14,3+pulse*2,0,Math.PI*2); ctx.fill();
  ctx.restore();

  // 底部：一小段不确定进度的条（不显示任何内核日志）
  const barY = H*0.78, bw = W*0.46, bx = (W-bw)/2, bh = 6;
  ctx.fillStyle = 'rgba(60,100,140,.3)';
  ctx.fillRect(bx, barY, bw, bh);
  const seg = bw * 0.28;
  const off = ((animT * 0.35) % 1) * (bw - seg);
  ctx.fillStyle = 'rgba(45,226,138,.85)';
  ctx.fillRect(bx + off, barY, seg, bh);

  ctx.fillStyle = '#3d6b56';
  ctx.font = '18px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('Linux 6.1.25-android14-11', W/2, barY + 44);
}

function drawBootAnim(ctx){
  drawBlack(ctx);
  const cx = W/2, cy = H*0.44;
  const t = animT;
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, 700);
  bg.addColorStop(0, 'rgba(30,80,120,.22)');
  bg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bg; ctx.fillRect(0,0,W,H);

  ctx.save();
  ctx.translate(cx, cy);

  ctx.strokeStyle = '#2de28a';
  ctx.lineWidth = 8;
  ctx.shadowColor = '#2de28a'; ctx.shadowBlur = 30;
  const a0 = t * 1.6;
  ctx.beginPath(); ctx.arc(0, 0, 150, a0, a0 + Math.PI*1.3); ctx.stroke();
  ctx.strokeStyle = '#3aa0ff';
  ctx.beginPath(); ctx.arc(0, 0, 190, -a0*1.3, -a0*1.3 + Math.PI*0.7); ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#2de28a';
  ctx.beginPath(); ctx.roundRect(-46, -42, 92, 84, 14); ctx.fill();
  ctx.fillStyle = '#04140c';
  ctx.beginPath(); ctx.arc(-23,-14,8,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(23,-14,8,0,Math.PI*2); ctx.fill();
  const pulse = 0.5 + 0.5*Math.sin(t*5);
  ctx.fillStyle = `rgba(45,226,138,${0.5+pulse*0.5})`;
  ctx.beginPath(); ctx.arc(-23,-14,3+pulse*2,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(23,-14,3+pulse*2,0,Math.PI*2); ctx.fill();
  ctx.restore();

  const barY = H*0.80, bw = W*0.62, bx = (W-bw)/2;
  ctx.fillStyle = 'rgba(60,100,140,.35)';
  ctx.fillRect(bx, barY, bw, 8);
  ctx.fillStyle = '#2de28a';
  ctx.fillRect(bx, barY, bw * bootProgress, 8);

  ctx.fillStyle = '#4a8a6e';
  ctx.font = '18px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('Android 14  ·  booting', W/2, barY + 46);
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

/* 红屏 + 白色感叹号 + 下方白字：AVB 校验失败（bootloader 已解锁）
   真机上：黑底 → 中间一个红色三角/圆形感叹号 → 下方白字
   「Your device is unlocked and can't be trusted.」
   以及「Visit g.co/ABH」提示去别的设备打开。 */
function drawRedAvb(ctx){
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);

  const cx = W/2, cy = H*0.34;

  /* 红色感叹号（M3 的错误色，但这里按真实 Android 的红屏来） */
  ctx.save();
  ctx.shadowColor = 'rgba(255,60,60,.9)';
  ctx.shadowBlur = 40;
  ctx.fillStyle = '#ff2b2b';
  ctx.beginPath();
  ctx.roundRect(cx - 30, cy - 130, 60, 175, 22);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy + 92, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  /* 白字 */
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '600 44px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText("Your device is unlocked and can't be trusted.", cx, H*0.55);
  ctx.font = '400 34px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,.82)';
  ctx.fillText('boot / vbmeta 校验失败', cx, H*0.60);

  ctx.font = '600 40px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillStyle = '#ff9d9d';
  ctx.fillText('Visit g.co/ABH', cx, H*0.68);

  ctx.font = '400 28px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,.6)';
  ctx.fillText('在其他设备上打开 g.co/ABH 了解详情', cx, H*0.725);
  ctx.fillText('proceed with caution', cx, H*0.755);
}

/* bootloader 未解锁 + boot/recovery 镜像损坏：
   logo 阶段屏幕下方直接跳出红字（类似真机的
   "The current boot image (boot/recovery) is not verified ... 损坏"）*/
function drawBootLogoBad(ctx){
  /* 先画正常的 logo 背景 */
  drawLogo(ctx);

  /* 上面叠一层红色警告 */
  ctx.save();
  const y0 = H*0.80;
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  ctx.fillRect(0, y0 - 70, W, 220);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = '#ff3b3b';
  ctx.font = '700 40px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('LEGACY bootloader · 未解锁', W/2, y0 - 22);

  ctx.fillStyle = '#ffffff';
  ctx.font = '500 34px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('The current boot image (boot/recovery)', W/2, y0 + 30);
  ctx.fillText('is not verified and appears to be corrupt.', W/2, y0 + 76);
  ctx.fillText('当前的 boot / recovery 镜像校验失败 · 已损坏', W/2, y0 + 122);
  ctx.restore();
}

/* 红屏：BootROM 校验不通过 —— "SECURITY FAILURE ..." */
function drawRedUncaught(ctx){
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.shadowColor = 'rgba(255,60,60,.85)';
  ctx.shadowBlur = 30;
  ctx.fillStyle = '#ff2b2b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '700 60px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('SECURITY FAILURE', W/2, H*0.40);
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.font = '500 40px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('BL1 签名校验失败', W/2, H*0.46);

  ctx.fillStyle = 'rgba(255,255,255,.8)';
  ctx.font = '400 30px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('BootROM: SHA-256 不匹配 / root of trust 无法验证', W/2, H*0.52);
  ctx.fillText('引导已停止 —— 设备进入下载 / EDL 模式', W/2, H*0.56);

  ctx.fillStyle = '#ff9d9d';
  ctx.font = '500 34px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('请重新校验镜像（bootrom_verify）', W/2, H*0.64);
}

/* kernel panic */
function drawPanic(ctx){
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  /* 顶部日志块 */
  ctx.fillStyle = '#cfd8e3';
  ctx.font = '500 30px ui-monospace,Menlo,Consolas,monospace';
  const xs = 80;
  let y = 220;
  const L = [
    '[  0.004821] Kernel: Linux version 6.1.25-android14-11 (aarch64)',
    '[  0.118300] init: initramfs mounted at /',
    '[  0.992411] ------------[ cut here ]------------',
    '[  1.020118] Kernel panic - not syncing: VFS: Unable to mount root fs',
    '[  1.020118] CPU: 0 PID: 1 Comm: swapper/0 Not tainted 6.1.25',
    '[  1.020118] Call trace:',
    '[  1.020118]  dump_backtrace+0x1c/0x30',
    '[  1.020118]  panic+0x150/0x380',
    '[  1.020118]  mount_block_root+0x1a8/0x2b0',
    '[  1.020118]  kernel_init+0x2a/0x1d0',
    '[  1.020118] Kernel Offset: disabled',
    '[  1.020118] ---[ end Kernel panic - not syncing ]---',
  ];
  for (const ln of L){
    ctx.fillStyle = ln.includes('panic') ? '#ff5555' : '#cfd8e3';
    ctx.font = (ln.includes('panic')
      ? '700 30px ui-monospace,Menlo,Consolas,monospace'
      : '500 30px ui-monospace,Menlo,Consolas,monospace');
    ctx.fillText(ln, xs, y);
    y += 62;
  }

  /* 底部提示 */
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.font = '400 26px ui-monospace,Menlo,Consolas,monospace';
  ctx.fillText('// 屏幕不会再动了 —— 只能重新引导内核', W/2, H - 120);
}

/* 卡在开机动画：只画静态的一帧 + 底部一行说明 */
function drawAnimStuck(ctx){
  drawBlack(ctx);

  const cx = W/2, cy = H*0.44;
  const t = animT;

  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, 700);
  bg.addColorStop(0, 'rgba(30,80,120,.18)');
  bg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(cx, cy);

  /* 慢慢转的环（越来越慢 —— 看起来像卡住） */
  ctx.strokeStyle = '#2de28a';
  ctx.lineWidth = 8;
  ctx.shadowColor = '#2de28a'; ctx.shadowBlur = 30;
  const a0 = t * 0.35;
  ctx.beginPath(); ctx.arc(0, 0, 150, a0, a0 + Math.PI*1.3); ctx.stroke();
  ctx.strokeStyle = '#3aa0ff';
  ctx.beginPath(); ctx.arc(0, 0, 190, -a0*1.3, -a0*1.3 + Math.PI*0.7); ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#2de28a';
  ctx.beginPath(); ctx.roundRect(-46, -42, 92, 84, 14); ctx.fill();
  ctx.fillStyle = '#04140c';
  ctx.beginPath(); ctx.arc(-23,-14,8,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(23,-14,8,0,Math.PI*2); ctx.fill();
  ctx.restore();

  /* 停在 62% 的进度条 + 一直转的小点 */
  const barY = H*0.80, bw = W*0.62, bx = (W-bw)/2;
  ctx.fillStyle = 'rgba(60,100,140,.35)';
  ctx.fillRect(bx, barY, bw, 8);
  ctx.fillStyle = '#2de28a';
  ctx.fillRect(bx, barY, bw * 0.62, 8);

  ctx.fillStyle = '#4a8a6e';
  ctx.font = '18px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('Android 14  ·  booting  (stuck)', W/2, barY + 46);

  /* 底部说明 */
  ctx.fillStyle = 'rgba(255,255,255,.5)';
  ctx.font = '500 30px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('卡在开机动画 —— /data 解密 / 服务拒绝 / zygote 挂了', W/2, H - 150);
}

/* bootloop：屏幕在 logo 之间来回闪 */
function drawBootloop(ctx){
  /* 每 1.6 秒一个周期：0-0.9 亮 logo，0.9-1.6 黑屏 */
  const period = 1.6;
  const t = animT % period;
  if (t < 0.9){
    drawLogo(ctx);
    ctx.fillStyle = 'rgba(0,0,0,.5)';
    ctx.fillRect(0, H*0.80, W, 200);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff3b3b';
    ctx.font = '700 36px Roboto,"Noto Sans SC",sans-serif';
    ctx.fillText('BOOTLOOP — 反复重启中', W/2, H*0.86);
    ctx.fillStyle = 'rgba(255,255,255,.65)';
    ctx.font = '400 26px Roboto,"Noto Sans SC",sans-serif';
    ctx.fillText(`第 ${Math.floor(animT / period) + 1} 次重启`, W/2, H*0.90);
  } else {
    drawBlack(ctx);
  }
}

/* dm-verity / 系统分区校验失败 */
function drawVerity(ctx){
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  ctx.save();
  ctx.shadowColor = 'rgba(255,80,80,.8)';
  ctx.shadowBlur = 26;
  ctx.fillStyle = '#ff3b3b';
  ctx.font = '700 52px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('dm-verity 校验失败', W/2, H*0.40);
  ctx.restore();

  ctx.fillStyle = '#fff';
  ctx.font = '500 34px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('/system 哈希树不匹配 — 系统分区被改过', W/2, H*0.47);

  ctx.fillStyle = 'rgba(255,255,255,.72)';
  ctx.font = '400 28px ui-monospace,Menlo,Consolas,monospace';
  ctx.fillText('verity: device-mapper target corrupted', W/2, H*0.53);
  ctx.fillText('init: refusing to mount corrupt rootfs', W/2, H*0.56);

  ctx.fillStyle = '#ff9d9d';
  ctx.font = '500 32px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('重新挂载 /system 让 dm-verity 重新校验', W/2, H*0.64);
}

/* 硬件烧毁：PMIC 冒烟 */
function drawDeath(ctx){
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);

  /* 一点烟 / 热的感觉 */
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
  ctx.font = '700 62px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('PMIC 烧了', W/2, H*0.42);
  ctx.restore();

  ctx.fillStyle = '#fff';
  ctx.font = '500 36px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('电源轨短路 · 过流保护 (OCP) 触发', W/2, H*0.49);

  ctx.fillStyle = 'rgba(255,255,255,.7)';
  ctx.font = '400 30px Roboto,"Noto Sans SC",sans-serif';
  ctx.fillText('VDD_CORE 对地短路，电流 > 3.2 A', W/2, H*0.55);
  ctx.fillText('芯片结温 118 ℃ —— 硬件物理损坏', W/2, H*0.59);
  ctx.fillText('软件救不回来了，只能换一台机器重来', W/2, H*0.63);

  ctx.fillStyle = 'rgba(255,255,255,.45)';
  ctx.font = '400 26px ui-monospace,Menlo,Consolas,monospace';
  ctx.fillText('// no rescue — click 「重来」', W/2, H*0.72);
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