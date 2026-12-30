/* =========================================================
   model.js — three.js 建模一台「没有后盖」的手机
   屏幕面 + 主板面（可从背后看到 SoC / PMIC / 电池 / 接口）
   ========================================================= */
import * as THREE from '../lib/three.module.js';
import { POWER_PARTS } from './state.js';

export const VIEW = {
  renderer:null, scene:null, camera:null,
  phone:null, screenMesh:null, screenTex:null, screenCanvas:null,
  parts:{},        // partId -> { group, glow, label }
  powerLights:{},  // partId -> { mesh, on }
  controls:null
};

/* --------- 屏幕纹理：由 2D canvas 驱动 --------- */
function makeScreenCanvas(w=1024, h=2048){
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function initThree(canvasEl){
  const R = new THREE.WebGLRenderer({ canvas: canvasEl, antialias:true, alpha:true });
  R.setPixelRatio(Math.min(devicePixelRatio, 2));
  // 布局还没完成时 clientWidth 可能是 0，先兜底一个尺寸，resize 时会再校正
  let cw = canvasEl.clientWidth || 800;
  let ch = canvasEl.clientHeight || 600;
  R.setSize(cw, ch, false);
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.toneMappingExposure = 1.18;
  VIEW.renderer = R;

  const scene = new THREE.Scene();
  VIEW.scene = scene;

  const cam = new THREE.PerspectiveCamera(38, cw/ch, 0.1, 100);
  cam.position.set(0, 0.35, 7.6);
  VIEW.camera = cam;

  /* ---- 灯光 ---- */
  scene.add(new THREE.AmbientLight(0x8fb4d8, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(4, 7, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0x4a86c8, 1.0);
  rim.position.set(-6, 2, -4); scene.add(rim);
  const warm = new THREE.PointLight(0xffb070, 1.2, 12);
  warm.position.set(-3, -2, 4); scene.add(warm);

  /* ---- 有反射感的环境贴图（部分设备 PMREM 会失败，用 try/catch 兜底） ---- */
  try {
    const pmrem = new THREE.PMREMGenerator(R);
    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(18, 24, 16);
    const envMat = new THREE.MeshBasicMaterial({ side:THREE.BackSide });
    const envCanvas = document.createElement('canvas');
    envCanvas.width = 64; envCanvas.height = 128;
    const ec = envCanvas.getContext('2d');
    const grd = ec.createLinearGradient(0,0,0,128);
    grd.addColorStop(0, '#24405a'); grd.addColorStop(0.5, '#0d1621'); grd.addColorStop(1, '#05080c');
    ec.fillStyle = grd; ec.fillRect(0,0,64,128);
    const envTex = new THREE.CanvasTexture(envCanvas);
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    envMat.map = envTex;
    envScene.add(new THREE.Mesh(envGeo, envMat));
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  } catch (e) {
    console.warn('[model] PMREM env 生成失败，退回无反射环境：', e);
  }

  buildPhone();
  buildControls(canvasEl);
  window.addEventListener('resize', onResize);
  animate();
}

/* =========================================================
   手机建模
   ========================================================= */
function buildPhone(){
  const scene = VIEW.scene;
  const phone = new THREE.Group();
  VIEW.phone = phone;
  scene.add(phone);

  const PW = 2 * 0.92;   // 宽
  const PH = 4.06;       // 高
  const PD = 0.30;       // 厚

  /* ---- 中框（金属） ---- */
  const frameGeo = new THREE.BoxGeometry(PW + 0.10, PH + 0.10, PD);
  const frameMat = new THREE.MeshStandardMaterial({
    color:0x1b2430, metalness:0.92, roughness:0.24, envMapIntensity:1.1
  });
  const frame = new THREE.Mesh(frameGeo, frameMat);
  phone.add(frame);

  // 中框倒角外沿（一圈细亮线）
  const edgeMat = new THREE.MeshStandardMaterial({
    color:0x536b84, metalness:1.0, roughness:0.16, envMapIntensity:1.4
  });
  const edgeW = new THREE.Mesh(new THREE.BoxGeometry(PW+0.115, PH+0.115, PD*0.2), edgeMat);
  edgeW.position.z = PD*0.42; phone.add(edgeW);
  const edgeW2 = edgeW.clone(); edgeW2.position.z = -PD*0.42; phone.add(edgeW2);

  /* ---- 前面板（黑） ---- */
  const frontMat = new THREE.MeshStandardMaterial({ color:0x05070a, roughness:0.42, metalness:0.2 });
  const front = new THREE.Mesh(new THREE.BoxGeometry(PW+0.02, PH+0.02, 0.02), frontMat);
  front.position.z = PD/2 + 0.005; phone.add(front);

  /* ---- 屏幕 ---- */
  const sc = makeScreenCanvas();
  VIEW.screenCanvas = sc;
  const tex = new THREE.CanvasTexture(sc);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = R_MAX();
  VIEW.screenTex = tex;

  const scrGeo = new THREE.PlaneGeometry(PW - 0.10, PH - 0.10);
  const scrMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped:false });
  const scr = new THREE.Mesh(scrGeo, scrMat);
  scr.position.z = PD/2 + 0.020;
  scr.renderOrder = 2;
  phone.add(scr);
  VIEW.screenMesh = scr;

  // 屏幕玻璃高光
  const glassMat = new THREE.MeshPhysicalMaterial({
    color:0xffffff, transparent:true, opacity:0.05, roughness:0.05,
    metalness:0, transmission:0.6, clearcoat:1, clearcoatRoughness:0.05,
    reflectivity:0.5, side:THREE.DoubleSide
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(PW-0.10, PH-0.10), glassMat);
  glass.position.z = PD/2 + 0.022; phone.add(glass);

  /* ---- 后盖缺失：从背后看到内部 ---- */
  buildBackInternals(phone, PW, PH, PD);

  /* ---- 侧键 ---- */
  const sideMat = new THREE.MeshStandardMaterial({ color:0x2b3949, metalness:0.95, roughness:0.3 });
  // 电源键
  const pwrBtn = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.30, 0.09), sideMat);
  pwrBtn.position.set(PW/2 + 0.085, 0.42, 0); phone.add(pwrBtn);
  VIEW.powerBtn = pwrBtn;
  // 音量键
  const volBtn = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.46, 0.09), sideMat);
  volBtn.position.set(PW/2 + 0.085, 1.02, 0); phone.add(volBtn);
  VIEW.volBtn = volBtn;

  /* ---- 摄像头模组（在后背顶部，位于主板芯片之上，不与之重叠） ---- */
  const CAM_Y = 1.70;
  const camBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.66, 0.40, 0.012),
    new THREE.MeshStandardMaterial({ color:0x0c1016, roughness:0.35, metalness:0.4 })
  );
  camBase.position.set(-0.42, CAM_Y, -PD/2 - 0.008);
  phone.add(camBase);
  for (let i=0;i<3;i++){
    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048,0.048,0.02,24),
      new THREE.MeshStandardMaterial({ color:0x101a26, metalness:0.8, roughness:0.12,
        emissive:0x0a2038, emissiveIntensity:0.4 })
    );
    lens.rotation.x = Math.PI/2;
    lens.position.set(-0.60 + i*0.18, CAM_Y, -PD/2 - 0.016);
    phone.add(lens);
  }

  /* ---- 底部充电口 + 扬声器 ---- */
  const usbPort = new THREE.Mesh(
    new THREE.BoxGeometry(0.30,0.03,0.09),
    new THREE.MeshStandardMaterial({ color:0x0a0d12, roughness:0.6 })
  );
  usbPort.position.set(0, -PH/2 - 0.02, 0); phone.add(usbPort);

  /* ---- 背面内部件的「供电指示灯」 ---- */
  for (const p of POWER_PARTS){
    const g = new THREE.Group();
    const pos = partPos(p.pos, PH, PD);
    g.position.copy(pos);
    g.position.z = -PD/2 - 0.055;
    // 用 MeshStandardMaterial：它才有 emissive 属性（Basic 材质没有，给了会坏掉渲染）
    const light = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 12, 10),
      new THREE.MeshStandardMaterial({
        color:0x334454, metalness:0.2, roughness:0.55,
        emissive:0x000000, emissiveIntensity:0
      })
    );
    g.add(light);
    phone.add(g);
    VIEW.powerLights[p.id] = { mesh:light, on:false };
  }
}

function R_MAX(){
  try { return VIEW.renderer.capabilities.getMaxAnisotropy(); } catch(e){ return 1; }
}

/* --------- 各部件在主板面上的位置 ---------
   手机：宽 1.84、高 4.06、厚 0.30（单位约 = 每单位 50mm）
   主板占上半部分（y 从 -0.30 到 1.92），电池占下半部分（y 从 -1.90 到 -0.40）
   所有芯片必须落在主板方形范围内，否则会「悬空」在最上面。 */
function partPos(name, PH, PD){
  const z = -PD/2 - 0.02;
  const map = {
    cam:    new THREE.Vector3(-0.50,  1.50, z),   // 摄像头模组（主板最上的左上角）
    charger:new THREE.Vector3( 0.50,  1.50, z),   // 充电 IC（右上角）
    pmic:   new THREE.Vector3(-0.50,  0.78, z),   // PMIC
    soc:    new THREE.Vector3( 0.48,  0.78, z),   // SoC
    ram:    new THREE.Vector3(-0.50,  0.10, z),   // DRAM
    ufs:    new THREE.Vector3( 0.48,  0.10, z),   // UFS 存储
    audio:  new THREE.Vector3(-0.50, -0.28, z),   // 音频 Codec
    pa:     new THREE.Vector3( 0.48, -0.28, z)    // RF / PA
  };
  return (map[name] || new THREE.Vector3(0,0,z)).clone();
}

/* =========================================================
   背面内部结构：主板 / SoC / PMIC / DRAM / UFS / 电池 / 排线
   ========================================================= */
function buildBackInternals(phone, PW, PH, PD){
  const backZ = -PD/2;

  /* ---- 主板PCB：上半部分，覆盖所有芯片（y: -0.50 ~ 1.78） ---- */
  const PCB_TOP = 1.78, PCB_BOT = -0.50;
  const pcbH = PCB_TOP - PCB_BOT;
  const pcbCY = (PCB_TOP + PCB_BOT) / 2;
  const pcbMat = new THREE.MeshStandardMaterial({
    color:0x0e2a1e, roughness:0.72, metalness:0.18
  });
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(PW-0.10, pcbH, 0.03), pcbMat);
  pcb.position.set(0, pcbCY, backZ - 0.012);
  phone.add(pcb);
  VIEW.pcb = pcb;

  // PCB 走线（细条，铺满主板区）
  const traceMat = new THREE.MeshStandardMaterial({
    color:0x1c6a45, metalness:0.6, roughness:0.45, emissive:0x0a2a1c, emissiveIntensity:0.2
  });
  const nTrace = 11;
  for (let i=0;i<nTrace;i++){
    const t = new THREE.Mesh(new THREE.BoxGeometry(PW*0.78, 0.008, 0.004), traceMat);
    t.position.set(0, PCB_BOT + 0.18 + i * ((pcbH - 0.30) / (nTrace - 1)), backZ - 0.026);
    phone.add(t);
  }

  /* ---- 电池：PCB 下面（y: -1.88 ~ -0.62），不与主板重叠 ---- */
  const batMat = new THREE.MeshStandardMaterial({
    color:0x1a2430, roughness:0.55, metalness:0.35
  });
  const batTop = -0.62, batBot = -1.88;
  const batH = batTop - batBot;
  const batCY = (batTop + batBot) / 2;
  const bat = new THREE.Mesh(new THREE.BoxGeometry(PW-0.26, batH, 0.075), batMat);
  bat.position.set(0, batCY, backZ - 0.028);
  phone.add(bat);
  // 电池标签
  const lbl = new THREE.Mesh(
    new THREE.BoxGeometry(PW-0.50, batH*0.30, 0.004),
    new THREE.MeshStandardMaterial({ color:0xc9c9c9, roughness:0.7 })
  );
  lbl.position.set(0, batCY, backZ - 0.068);
  phone.add(lbl);
  VIEW.battery = bat;

  /* ---- SoC ---- */
  const soc = new THREE.Mesh(
    new THREE.BoxGeometry(0.60, 0.60, 0.035),
    new THREE.MeshStandardMaterial({ color:0x232b36, metalness:0.75, roughness:0.28 })
  );
  soc.position.copy(partPos('soc', PH, PD)); soc.position.z = backZ - 0.030;
  phone.add(soc);
  VIEW.parts.soc = soc;
  addDie(soc, phone, 0x2c3a4a);

  /* ---- DRAM ---- */
  const ram = new THREE.Mesh(
    new THREE.BoxGeometry(0.40, 0.40, 0.022),
    new THREE.MeshStandardMaterial({ color:0x1b2330, metalness:0.7, roughness:0.3 })
  );
  ram.position.copy(partPos('ram', PH, PD)); ram.position.z = backZ - 0.036;
  phone.add(ram);
  VIEW.parts.ram = ram;

  /* ---- PMIC ---- */
  const pmic = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.36, 0.028),
    new THREE.MeshStandardMaterial({
      color:0x2a1f2a, metalness:0.75, roughness:0.3,
      emissive:0x3a1030, emissiveIntensity:0.25
    })
  );
  pmic.position.copy(partPos('pmic', PH, PD)); pmic.position.z = backZ - 0.034;
  phone.add(pmic);
  VIEW.parts.pmic = pmic;

  /* ---- UFS ---- */
  const ufs = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.28, 0.022),
    new THREE.MeshStandardMaterial({ color:0x26202e, metalness:0.7, roughness:0.35 })
  );
  ufs.position.copy(partPos('ufs', PH, PD)); ufs.position.z = backZ - 0.036;
  phone.add(ufs);
  VIEW.parts.ufs = ufs;

  /* ---- 其他供电点：充电 IC / audio / PA / cam ---- */
  const small = (name, w, h, col) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 0.018),
      new THREE.MeshStandardMaterial({ color:col, metalness:0.65, roughness:0.34 })
    );
    m.position.copy(partPos(name, PH, PD)); m.position.z = backZ - 0.032;
    phone.add(m);
    VIEW.parts[name] = m;
    return m;
  };
  small('charger', 0.30, 0.22, 0x2c2b1e);
  small('audio',   0.26, 0.20, 0x1e2a2c);
  small('pa',      0.26, 0.22, 0x2a1e1e);
  small('cam',     0.30, 0.30, 0x1d242c);

  /* ---- 排线（FPC）：贴在机身边缘，不压住芯片 ---- */
  const fpcMat = new THREE.MeshStandardMaterial({
    color:0xc98a2a, metalness:0.5, roughness:0.55, emissive:0x39260a, emissiveIntensity:0.25
  });
  for (const [x, y, w, h] of [
    [-0.765, 0.62, 0.05, 1.56],   // 左侧排线（沿板子左缘）
    [ 0.765, 0.62, 0.05, 1.56],   // 右侧排线
    [ 0.00,  -0.56, 0.72, 0.045]  // 板→电池的连接排线
  ]){
    const f = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.006), fpcMat);
    f.position.set(x, y, backZ - 0.075);
    phone.add(f);
  }

  /* ---- 螺丝 ---- */
  const screwMat = new THREE.MeshStandardMaterial({ color:0x7f8c9a, metalness:1, roughness:0.25 });
  for (const [x,y] of [[-0.80,1.86],[0.80,1.86],[-0.80,-1.86],[0.80,-1.86]]){
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.035,0.035,0.02,12), screwMat);
    s.rotation.x = Math.PI/2;
    s.position.set(x, y, backZ - 0.018);
    phone.add(s);
  }

  /* ---- 内部挡板边缘（显示后面是空的） ---- */
  const wallMat = new THREE.MeshStandardMaterial({
    color:0x0b1119, roughness:0.8, side:THREE.DoubleSide
  });
  const wall = new THREE.Mesh(new THREE.BoxGeometry(PW-0.02, PH-0.02, 0.004), wallMat);
  wall.position.z = backZ - 0.004; phone.add(wall);
}

function addDie(soc, parent, col){
  const die = new THREE.Mesh(
    new THREE.BoxGeometry(0.30, 0.30, 0.008),
    new THREE.MeshStandardMaterial({ color:col, metalness:0.9, roughness:0.18,
      emissive:0x0e1c2a, emissiveIntensity:0.5 })
  );
  die.position.copy(soc.position); die.position.z -= 0.022;
  parent.add(die);
  VIEW.socDie = die;
}

/* =========================================================
   相机控制（自写：拖拽旋转 + 双指/滚轮缩放）
   ========================================================= */
function buildControls(canvasEl){
  const cam = VIEW.camera;
  const state = {
    theta: Math.PI,      // 初始在屏幕面
    phi: Math.PI/2,
    radius: 8.6,
    dragging:false, lx:0, ly:0,
    vx:0, vy:0,
    pinch:0
  };
  VIEW.controls = state;

  const apply = () => {
    const { theta, phi, radius } = state;
    cam.position.set(
      radius * Math.sin(phi) * Math.cos(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.sin(theta)
    );
    cam.lookAt(0, 0, 0);
  };
  VIEW.applyCam = apply;
  apply();

  const down = e => {
    if (e.touches && e.touches.length === 2){
      state.pinch = dist2(e.touches);
      return;
    }
    state.dragging = true;
    window.__dragging = true;
    window.__dragMoved = 0;
    const p = e.touches ? e.touches[0] : e;
    state.lx = p.clientX; state.ly = p.clientY;
    state.vx = state.vy = 0;
  };
  const move = e => {
    if (e.touches && e.touches.length === 2){
      const d = dist2(e.touches);
      if (state.pinch) state.radius = clamp(state.radius * (state.pinch/d), 4.2, 15);
      state.pinch = d;
      apply();
      return;
    }
    if (!state.dragging) return;
    const p = e.touches ? e.touches[0] : e;
    const dx = p.clientX - state.lx, dy = p.clientY - state.ly;
    state.lx = p.clientX; state.ly = p.clientY;
    window.__dragMoved = (window.__dragMoved||0) + Math.hypot(dx, dy);
    state.theta -= dx * 0.0075;
    state.phi = clamp(state.phi - dy * 0.0060, 0.30, Math.PI - 0.30);
    state.vx = -dx * 0.0075; state.vy = -dy * 0.0060;
    apply();
  };
  const up = () => { state.dragging = false; state.pinch = 0; window.__dragging = false; };

  canvasEl.addEventListener('mousedown', down);
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
  canvasEl.addEventListener('wheel', e => {
    e.preventDefault();
    state.radius = clamp(state.radius + e.deltaY * 0.0022, 4.2, 15);
    apply();
  }, { passive:false });
  canvasEl.addEventListener('touchstart', down, { passive:true });
  canvasEl.addEventListener('touchmove', e => { e.preventDefault(); move(e); }, { passive:false });
  canvasEl.addEventListener('touchend', up);
  canvasEl.addEventListener('touchcancel', up);
  window.addEventListener('mouseup', up);
}

function dist2(t){ return Math.hypot(t[0].clientX-t[1].clientX, t[0].clientY-t[1].clientY); }
function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }

/* =========================================================
   动画循环
   ========================================================= */
function animate(){
  requestAnimationFrame(animate);
  const { renderer, scene, camera } = VIEW;
  if (!renderer || !scene || !camera) return;

  // 惯性
  if (VIEW.controls && !VIEW.controls.dragging){
    const c = VIEW.controls;
    if (Math.abs(c.vx) > 0.0001 || Math.abs(c.vy) > 0.0001){
      c.theta += c.vx; c.phi = clamp(c.phi + c.vy, 0.30, Math.PI - 0.30);
      c.vx *= 0.94; c.vy *= 0.94;
      VIEW.applyCam();
    }
  }

  // 屏幕发光（部分屏幕状态自发光）
  if (VIEW.screenMesh){
    const m = VIEW.screenMesh.material;
    m.toneMapped = false;
  }

  try { renderer.render(scene, camera); }
  catch (e) {
    if (!window.__renderErrShown){ window.__renderErrShown = true; console.error('[render]', e); }
  }
}

function onResize(){
  const cv = VIEW.renderer.domElement;
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  VIEW.camera.aspect = w/h;
  VIEW.camera.updateProjectionMatrix();
  VIEW.renderer.setSize(w, h, false);
}

/* =========================================================
   对外接口
   ========================================================= */
export function setViewFace(face){
  const c = VIEW.controls;
  if (!c) return;
  c.theta = face === 'back' ? -Math.PI/2 : Math.PI;
  c.phi = Math.PI/2;
  c.vx = c.vy = 0;
  VIEW.applyCam();
}

export function setPowerLight(partId, on){
  const L = VIEW.powerLights[partId];
  if (!L) return;
  L.on = on;
  const lm = L.mesh && L.mesh.material;
  if (lm){
    if (lm.color && lm.color.setHex) lm.color.setHex(on ? 0x4fe08a : 0x334454);
    // 只有带 emissive 的材质（MeshStandardMaterial / MeshPhysicalMaterial）才能这样改
    if (lm.emissive !== undefined){
      if (on){
        lm.emissive.setHex(0x4fe08a);
        lm.emissiveIntensity = 1.4;
      } else {
        lm.emissiveIntensity = 0;
      }
    }
  }
  // 部件本体也亮一点
  const p = VIEW.parts[partId];
  if (p && p.material && p.material.emissive !== undefined){
    if (on){
      p.material.emissive.setHex(0x0d4a2a);
      p.material.emissiveIntensity = 0.9;
    } else {
      p.material.emissiveIntensity = 0.15;
    }
  }
}

/* =========================================================
   把某个部件（parts/ powerLights）投影到画布像素坐标
   返回 {x,y}（画布 client 像素，基于 canvas 自身矩形），不可见返回 null
   ========================================================= */
export function projectPartToCanvas(partId){
  const R = VIEW.renderer, cam = VIEW.camera, phone = VIEW.phone;
  if (!R || !cam || !phone) return null;

  const target = VIEW.parts[partId] || (VIEW.powerLights[partId] && VIEW.powerLights[partId].mesh);
  if (!target || !target.position) return null;

  // 世界坐标：沿父链累加（避免依赖 matrixWorld 是否已刷新）
  const wp = new THREE.Vector3();
  let o = target;
  while (o){
    if (o.position) wp.add(o.position);
    o = o.parent;
  }

  cam.updateMatrixWorld();
  const p = wp.clone().project(cam);           // NDC
  if (!isFinite(p.x) || !isFinite(p.y) || p.z > 1 || p.z < -1) return null;

  const cv = R.domElement;
  const w = cv.clientWidth || 800, h = cv.clientHeight || 600;
  return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h };
}

/* =========================================================
   3D 物体点击命中测试：返回命中的命名物体 id（'powerBtn' / 'volBtn'），否则 null
   用真实 Raycaster，命中判定按包围盒距离（电源键做了略微放大，手机上更好点）
   ========================================================= */
export function pick3D(clientX, clientY){
  const R = VIEW.renderer, cam = VIEW.camera;
  if (!R || !cam || !VIEW.phone) return null;

  const cv = R.domElement;
  const rect = cv.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ndcY = -(((clientY - rect.top) / rect.height) * 2 - 1);

  cam.updateMatrixWorld(true);
  if (cam.updateProjectionMatrix) cam.updateProjectionMatrix();
  VIEW.phone.updateMatrixWorld(true);

  const ray = new THREE.Raycaster();
  ray.setFromCamera({ x: ndcX, y: ndcY }, cam);

  // 候选：电源键（放大一点的内联包围盒）、音量键
  const targets = [];
  if (VIEW.powerBtn) targets.push(VIEW.powerBtn);
  if (VIEW.volBtn) targets.push(VIEW.volBtn);

  const hits = ray.intersectObjects(targets, false);
  if (hits.length){
    const obj = hits[0].object;
    if (obj === VIEW.powerBtn) return 'powerBtn';
    if (obj === VIEW.volBtn) return 'volBtn';
    return null;
  }

  // 包围盒兜底（电源键在侧边，太细，精确相交容易点不中）
  let best = null, bestD = Infinity;
  for (const o of targets){
    if (!o.geometry) continue;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox.clone();
    // 侧边按键：在屏幕法线方向把它「撑厚」一点，方便手指点
    bb.min.x -= 0.02; bb.max.x += 0.02;
    bb.min.y -= 0.06; bb.max.y += 0.06;
    bb.min.z -= 0.06; bb.max.z += 0.06;

    const inv = new THREE.Matrix4().copy(o.matrixWorld).invert();
    // 【注意】three 的 Ray 没有 clone()，手写变换
    const lo = ray.ray.origin.clone().applyMatrix4(inv);
    const ld = ray.ray.direction.clone().transformDirection(inv);
    const localRay = new THREE.Ray(lo, ld);
    const p = new THREE.Vector3();
    if (localRay.intersectBox(bb, p)){
      const d = p.distanceTo(localRay.origin);
      if (d < bestD){ bestD = d; best = (o === VIEW.powerBtn ? 'powerBtn' : 'volBtn'); }
    }
  }
  return best;
}

/* =========================================================
   屏幕射线点击：把鼠标/触摸坐标 → 屏幕 canvas 像素坐标
   返回 {x,y}（canvas 像素），未击中屏幕返回 null
   ========================================================= */
export function pickScreenPixel(clientX, clientY){
  const R = VIEW.renderer, cam = VIEW.camera, mesh = VIEW.screenMesh;
  if (!R || !cam || !mesh) return null;
  const cv = R.domElement;
  const rect = cv.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ndcY = -(((clientY - rect.top) / rect.height) * 2 - 1);

  // unproject 需要 camera 的矩阵是最新的
  cam.updateMatrixWorld(true);
  if (cam.updateProjectionMatrix) cam.updateProjectionMatrix();

  // 用射线与屏幕平面求交（手写，避免依赖 Raycaster 的矩阵刷新）
  mesh.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
  const near = new THREE.Vector3(ndcX, ndcY, -1).unproject(cam).applyMatrix4(inv);
  const far  = new THREE.Vector3(ndcX, ndcY,  1).unproject(cam).applyMatrix4(inv);
  // 平面 z=0 求交
  if (Math.abs(far.z - near.z) < 1e-6) return null;
  const t = (0 - near.z) / (far.z - near.z);
  if (t < 0 || t > 1) return null;
  const hx = near.x + (far.x - near.x) * t;
  const hy = near.y + (far.y - near.y) * t;

  // 屏幕平面几何尺寸（创建时 PW-0.10 x PH-0.10）
  const g = mesh.geometry.parameters;
  const w = g.width, h = g.height;
  if (Math.abs(hx) > w/2 || Math.abs(hy) > h/2) return null;

  // 映射到 canvas 像素（canvas y 向下）
  const { w: cw, h: ch } = screenSize();
  const u = (hx + w/2) / w;         // 0..1
  const v = 1 - (hy + h/2) / h;     // 0..1，canvas 顶部为 0
  return { x: Math.round(u * cw), y: Math.round(v * ch) };
}

/* 屏幕绘制：外部传入绘制函数 */
export function drawScreen(drawFn){
  const cv = VIEW.screenCanvas;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.save();
  drawFn(ctx, cv.width, cv.height);
  ctx.restore();
  if (VIEW.screenTex) VIEW.screenTex.needsUpdate = true;
}

export function screenSize(){
  return VIEW.screenCanvas ? { w: VIEW.screenCanvas.width, h: VIEW.screenCanvas.height }
                           : { w:1024, h:2048 };
}

/* 把屏幕坐标换算成 canvas 像素（用于解锁键盘点击） */
export function screenToPixel(u, v){
  const { w, h } = screenSize();
  return { x: u * w, y: v * h };
}

/* 电源键按压动画 */
export function pulsePowerButton(){
  const b = VIEW.powerBtn;
  if (!b) return;
  const orig = b.position.x;
  let t = 0;
  const iv = setInterval(() => {
    t++;
    b.position.x = orig - (t % 4 < 2 ? 0.02 : 0);
    if (t > 8) { clearInterval(iv); b.position.x = orig; }
  }, 40);
}