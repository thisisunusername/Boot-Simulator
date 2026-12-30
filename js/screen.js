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
      default:        drawBlack(ctx);
    }
  });
}

export function setScreenMode(m){ mode = m; animT = 0; }
export function getScreenMode(){ return mode; }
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