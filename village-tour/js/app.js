/* ============================================================
 *  暮村漫游 · 交互与渲染
 *  第一人称拖动环视 / WASD 漫游 / 触屏摇杆 / 导览标记 / 小地图
 * ============================================================ */
(function () {
  'use strict';

  const doc = document;
  const body = doc.body;
  const PI = Math.PI;

  const canvas = doc.getElementById('scene');
  const loader = doc.getElementById('loader');
  const loaderText = doc.getElementById('loaderText');
  const fallback = doc.getElementById('fallback');
  const fallbackMsg = doc.getElementById('fallbackMsg');
  const toastEl = doc.getElementById('toast');
  const zoneEl = doc.getElementById('zoneName');
  const progressEl = doc.getElementById('progress');
  const mapProgressEl = doc.getElementById('mapProgress');
  const stopListEl = doc.getElementById('stopList');
  const guideEl = doc.getElementById('guide');
  const btnReset = doc.getElementById('btnReset');
  const btnGuide = doc.getElementById('btnGuide');
  const btnFull = doc.getElementById('btnFull');
  const fullLabel = doc.getElementById('fullLabel');
  const guideClose = doc.getElementById('guideClose');
  const hintbar = doc.getElementById('hintbar');
  const joyEl = doc.getElementById('joystick');
  const knobEl = doc.getElementById('joystickKnob');
  const mapCanvas = doc.getElementById('minimap');
  const mapCtx = mapCanvas.getContext('2d');

  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  /* ---------------- 设备与屏幕判断 ---------------- */
  let isTouch = false;
  try {
    isTouch = (window.matchMedia && window.matchMedia('(pointer: coarse), (hover: none)').matches) ||
      (('ontouchstart' in window) && Math.min(window.innerWidth, window.innerHeight) < 820);
  } catch (e) { isTouch = false; }
  if (isTouch) body.classList.add('is-touch');

  /* ---------------- 基础状态 ---------------- */
  let renderer, scene, camera, world;
  let inited = false;
  let startPose = { x: 0.25, z: 27.2, yaw: 0, pitch: 0.035 };
  let bounds = { minX: -39.22, maxX: 8.9, minZ: -8.15, maxZ: 31.05 };
  let curb = [];
  let stops = [];
  let mapData = null;
  let boxes = [], circles = [];
  const RADIUS = 0.38;
  const PITCH_MIN = -0.92, PITCH_MAX = 1.18;
  const EYE_HEIGHT = 1.65;

  const state = {
    x: 0.25, z: 27.2, yaw: 0, pitch: 0.035,
    targetYaw: 0, targetPitch: 0.035,
    vx: 0, vz: 0, eyeY: EYE_HEIGHT, bob: 0, speedNow: 0
  };
  let resetAnim = null;

  /* 输入状态 */
  const keys = Object.create(null);
  const joy = { x: 0, y: 0, active: false, id: null };
  const look = { active: false, id: null, lastX: 0, lastY: 0 };
  let interacted = false;
  let hintTimer = 0;
  let toastTimer = 0;
  let lastBoundaryToast = -99999;
  let guideOpen = !isTouch;
  let elapsed = 0;
  let lastNow = 0;
  let lastMapDraw = 0;
  let firstFrame = true;
  let mapScale = 1;

  /* 导览点状态 */
  const visited = new Set();
  let activeStop = -1;
  let nextStop = -1;
  let lastStopSig = '';
  let stopAcc = 0;
  let stopEls = [];
  let lastZone = '';

  function showFallback(msg) {
    if (msg) fallbackMsg.textContent = msg;
    fallback.hidden = false;
    loader.classList.add('done');
  }

  /* ---------------- 提示与轻消息 ---------------- */
  function showToast(msg, dur) {
    if (!msg) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, dur || 2300);
  }

  function scheduleHintFade(ms) {
    if (!isTouch) return;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(function () { hintbar.classList.add('is-fading'); }, ms);
  }

  function markInteracted() {
    if (!isTouch || interacted) return;
    interacted = true;
    scheduleHintFade(1600);
  }

  function setGuide(open) {
    guideOpen = !!open;
    guideEl.classList.toggle('is-hidden', !guideOpen);
    btnGuide.classList.toggle('is-on', guideOpen);
    btnGuide.setAttribute('aria-expanded', guideOpen ? 'true' : 'false');
    if (isTouch && guideOpen) {
      clearTimeout(hintTimer);
      hintbar.classList.add('is-fading');
    }
  }

  /* ---------------- 导览路线 DOM ---------------- */
  function buildStopList() {
    stopListEl.innerHTML = '';
    stopEls = [];
    stops.forEach(function (s, i) {
      const li = doc.createElement('li');
      li.className = 'stop';
      li.dataset.stop = String(s.id);
      const no = doc.createElement('span');
      no.className = 'stop-no';
      no.textContent = '0' + (i + 1);
      const bodyEl = doc.createElement('div');
      bodyEl.className = 'stop-body';
      const top = doc.createElement('div');
      top.className = 'stop-top';
      const name = doc.createElement('b');
      name.className = 'stop-name';
      name.textContent = s.name;
      const st = doc.createElement('em');
      st.className = 'stop-state';
      top.appendChild(name); top.appendChild(st);
      const p = doc.createElement('p');
      p.textContent = s.short;
      bodyEl.appendChild(top); bodyEl.appendChild(p);
      li.appendChild(no); li.appendChild(bodyEl);
      stopListEl.appendChild(li);
      stopEls.push(li);
    });
  }

  function computeStops(force) {
    if (!stops.length) return;
    const newly = [];
    let active = -1, activeD = 1e9;
    const dists = [];
    for (let i = 0; i < stops.length; i++) {
      const s = stops[i];
      const d = Math.hypot(state.x - s.x, state.z - s.z);
      dists.push(d);
      if (d < s.radius) {
        if (!visited.has(s.id)) { visited.add(s.id); newly.push(s); }
        if (d < activeD) { activeD = d; active = s.id; }
      }
    }
    let next = -1, nd = 1e9;
    for (let i = 0; i < stops.length; i++) {
      const s = stops[i];
      if (visited.has(s.id)) continue;
      if (dists[i] < nd) { nd = dists[i]; next = s.id; }
    }
    const sig = Array.from(visited).sort().join(',') + '|' + active + '|' + next;
    if (!force && sig === lastStopSig) return;
    lastStopSig = sig;
    activeStop = active; nextStop = next;

    stopEls.forEach(function (el, i) {
      const s = stops[i];
      const isVisited = visited.has(s.id);
      const isActive = i === active;
      const isNext = i === next;
      el.classList.toggle('visited', isVisited);
      el.classList.toggle('active', isActive);
      el.classList.toggle('next', !isActive && isNext);
      const st = el.querySelector('.stop-state');
      if (isActive) st.textContent = '当前所在';
      else if (isNext) st.textContent = visited.size === 0 ? '先到这里' : '下一站';
      else st.textContent = '';
      if (isActive) el.setAttribute('aria-current', 'location'); else el.removeAttribute('aria-current');
    });
    progressEl.textContent = '已探访 ' + visited.size + ' / ' + stops.length;
    mapProgressEl.textContent = visited.size + ' / ' + stops.length;

    if (newly.length && performance.now() - lastBoundaryToast > 900) {
      const s = newly[0];
      if (s.id !== 0) showToast('已到访导览点 · ' + s.name, 1900);
    }
  }

  function updateZone() {
    let z;
    const x = state.x, zz = state.z;
    if (zz > -3.25 && x > -3.3) {
      if (zz > 19.8) z = '青砖老巷 · 入口';
      else if (zz > 8.0) z = '青砖老巷 · 黄墙弯道';
      else z = '青砖老巷 · 深处';
    } else if (zz < -2.6) {
      if (x > -4.0) z = '横巷 · 巷口';
      else if (x > -23.0) z = '横巷 · 火场外沿';
      else z = '横巷 · 田埂路口';
    } else if (x > -8.6) {
      z = '田埂边';
    } else {
      z = zz > 12.0 ? '稻田 · 观烟处' : '收割后的稻田';
    }
    if (z !== lastZone) { lastZone = z; zoneEl.textContent = z; }
  }

  /* ---------------- 碰撞与边界 ---------------- */
  function hitBox(x, z) {
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (x > b.x0 - RADIUS && x < b.x1 + RADIUS && z > b.z0 - RADIUS && z < b.z1 + RADIUS) return true;
    }
    return false;
  }
  function hitCircle(x, z) {
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i];
      const dx = x - c.x, dz = z - c.z, r = c.r + RADIUS;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  }
  function blocked(x, z) { return hitBox(x, z) || hitCircle(x, z); }

  function hitBounds(side) {
    const now = performance.now();
    if (now - lastBoundaryToast < 2600) return;
    let msg = '';
    if (side === 'minZ') msg = '前面是火场外沿与老屋，请留在横巷以内';
    else if (side === 'maxZ') msg = '木篱笆外不在导览范围内，沿原路可返回老巷';
    else if (side === 'minX') msg = state.z > -3.0 ? '前面是灌溉水渠与芦苇，已到田块边界' : '竹篱外是出村的土路，本次导览到此为止';
    else if (side === 'maxX') msg = state.z > 21.0 ? '黄墙老屋不可通行，沿村道调头吧' : '黄墙老屋不可通行，回到路中间再走';
    if (!msg) return;
    lastBoundaryToast = now;
    showToast(msg, 2400);
  }

  function applyBoundsClamp() {
    if (state.x < bounds.minX) { state.x = bounds.minX; hitBounds('minX'); }
    if (state.x > bounds.maxX) { state.x = bounds.maxX; hitBounds('maxX'); }
    if (state.z < bounds.minZ) { state.z = bounds.minZ; hitBounds('minZ'); }
    if (state.z > bounds.maxZ) { state.z = bounds.maxZ; hitBounds('maxZ'); }
  }

  function moveWithCollisions(dx, dz) {
    // X 轴
    if (dx !== 0) {
      let nx = state.x + dx;
      if (nx < bounds.minX) { nx = bounds.minX; hitBounds('minX'); }
      if (nx > bounds.maxX) { nx = bounds.maxX; hitBounds('maxX'); }
      if (!blocked(nx, state.z)) state.x = nx; else state.vx = 0;
    }
    // Z 轴
    if (dz !== 0) {
      let nz = state.z + dz;
      if (nz < bounds.minZ) { nz = bounds.minZ; hitBounds('minZ'); }
      if (nz > bounds.maxZ) { nz = bounds.maxZ; hitBounds('maxZ'); }
      if (!blocked(state.x, nz)) state.z = nz; else state.vz = 0;
    }
    // 圆形障碍：轻轻推出，绕过人物与碎石堆更顺滑
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i];
      const dx2 = state.x - c.x, dz2 = state.z - c.z;
      const minD = c.r + RADIUS;
      const d2 = dx2 * dx2 + dz2 * dz2;
      if (d2 < minD * minD && d2 > 1e-8) {
        const d = Math.sqrt(d2), push = minD - d;
        const nx = clamp(state.x + (dx2 / d) * push, bounds.minX, bounds.maxX);
        const nz = clamp(state.z + (dz2 / d) * push, bounds.minZ, bounds.maxZ);
        if (!blocked(nx, nz)) { state.x = nx; state.z = nz; }
      }
    }
  }

  /* 路缘石高度：走过时视点平滑抬高一点 */
  function curbHeightAt(x, z) {
    if (!curb.length) return 0;
    let best = 1e9;
    for (let i = 0; i < curb.length - 1; i++) {
      const ax = curb[i][0], az = curb[i][1], bx = curb[i + 1][0], bz = curb[i + 1][1];
      const vx = bx - ax, vz = bz - az;
      const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
      const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t));
      if (d < best) best = d;
    }
    if (best >= 0.32) return 0;
    return 0.27 * (1 - smoothstep(0.12, 0.32, best));
  }

  /* ---------------- 视角复位 ---------------- */
  function clearInputs() {
    for (const k in keys) keys[k] = false;
    joy.active = false; joy.id = null; joy.x = 0; joy.y = 0;
    joyEl.classList.remove('is-active');
    knobEl.style.transform = 'translate(0px, 0px)';
    look.active = false; look.id = null;
    canvas.classList.remove('is-dragging');
    state.vx = 0; state.vz = 0;
  }

  function resetView(instant) {
    clearInputs();
    if (instant || reduceMotion) {
      resetAnim = null;
      state.x = startPose.x; state.z = startPose.z;
      state.yaw = startPose.yaw; state.pitch = startPose.pitch;
      state.targetYaw = startPose.yaw; state.targetPitch = startPose.pitch;
      state.eyeY = EYE_HEIGHT + curbHeightAt(state.x, state.z);
      return;
    }
    // 把当前朝向折算到 [-PI, PI]，避免复位时多转好几圈
    let fy = state.targetYaw % (PI * 2);
    if (fy > PI) fy -= PI * 2;
    if (fy < -PI) fy += PI * 2;
    resetAnim = {
      t: 0, dur: 0.95,
      from: { x: state.x, z: state.z, yaw: fy, pitch: state.targetPitch }
    };
    showToast('正在回到老巷入口…', 1150);
  }

  /* ---------------- 每帧更新玩家 ---------------- */
  function updatePlayer(dt) {
    if (resetAnim) {
      resetAnim.t += dt;
      const p = clamp(resetAnim.t / resetAnim.dur, 0, 1);
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      const f = resetAnim.from;
      state.x = lerp(f.x, startPose.x, e);
      state.z = lerp(f.z, startPose.z, e);
      state.yaw = lerp(f.yaw, startPose.yaw, e);
      state.pitch = lerp(f.pitch, startPose.pitch, e);
      state.targetYaw = state.yaw; state.targetPitch = state.pitch;
      state.vx = 0; state.vz = 0; state.speedNow = 0;
      state.bob = 0;
      const ty = EYE_HEIGHT + curbHeightAt(state.x, state.z);
      state.eyeY += (ty - state.eyeY) * (1 - Math.exp(-dt * 14));
      if (p >= 1) {
        resetAnim = null;
        state.x = startPose.x; state.z = startPose.z;
        state.yaw = startPose.yaw; state.pitch = startPose.pitch;
        state.targetYaw = startPose.yaw; state.targetPitch = startPose.pitch;
        showToast('已回到老巷入口，可以重新出发', 1900);
      }
      camera.position.set(state.x, state.eyeY, state.z);
      camera.rotation.set(state.pitch, state.yaw, 0);
      return;
    }

    // 键盘 Q / E 也可左右转身（不依赖鼠标）
    if (keys.KeyQ) state.targetYaw += dt * 1.75;
    if (keys.KeyE) state.targetYaw -= dt * 1.75;

    // 平滑视角
    const lk = 1 - Math.exp(-dt * 24);
    state.yaw += (state.targetYaw - state.yaw) * lk;
    state.pitch += (state.targetPitch - state.pitch) * lk;

    // 输入：键盘 + 摇杆
    let fwd = ((keys.KeyW || keys.ArrowUp) ? 1 : 0) - ((keys.KeyS || keys.ArrowDown) ? 1 : 0);
    let str = ((keys.KeyD || keys.ArrowRight) ? 1 : 0) - ((keys.KeyA || keys.ArrowLeft) ? 1 : 0);
    if (Math.abs(joy.x) > 0.08 || Math.abs(joy.y) > 0.08) {
      fwd += -joy.y;
      str += joy.x;
      const jl = Math.hypot(fwd, str);
      if (jl > 1) { fwd /= jl; str /= jl; }
    }
    fwd = clamp(fwd, -1, 1); str = clamp(str, -1, 1);

    const running = !!(keys.ShiftLeft || keys.ShiftRight);
    const maxSpeed = running ? 5.5 : 3.35;
    const sy = Math.sin(state.yaw), cy = Math.cos(state.yaw);
    // 朝向：(-sin, -cos)；右手：r = (cos, -sin)
    let wishX = -sy * fwd + cy * str;
    let wishZ = -cy * fwd - sy * str;
    const wl = Math.hypot(wishX, wishZ);
    if (wl > 1) { wishX /= wl; wishZ /= wl; }

    const wantVX = wishX * maxSpeed, wantVZ = wishZ * maxSpeed;
    const accel = 1 - Math.exp(-dt * ((wl > 0.04) ? 10.5 : 14));
    state.vx += (wantVX - state.vx) * accel;
    state.vz += (wantVZ - state.vz) * accel;

    moveWithCollisions(state.vx * dt, state.vz * dt);
    applyBoundsClamp();

    const sp = Math.hypot(state.vx, state.vz);
    state.speedNow = sp;
    if (wl > 0.1) markInteracted();

    // 轻微的步伐起伏
    if (!reduceMotion && sp > 0.25) state.bob += dt * (4.7 + sp * 1.05);
    else state.bob *= Math.exp(-dt * 6);
    const bobAmp = reduceMotion ? 0 : Math.min(0.03, sp * 0.0085);
    const bobY = Math.sin(state.bob * 2) * bobAmp;
    const targetEye = EYE_HEIGHT + curbHeightAt(state.x, state.z) + bobY;
    state.eyeY += (targetEye - state.eyeY) * (1 - Math.exp(-dt * 11));

    camera.position.set(state.x, state.eyeY, state.z);
    camera.rotation.set(state.pitch, state.yaw, 0);
  }

  /* ---------------- 小地图 ---------------- */
  const MAP = { W: 400, H: 392, x0: -48.5, x1: 17.0, z0: -31.5, z1: 36.5 };
  function mx(x) { return (x - MAP.x0) / (MAP.x1 - MAP.x0) * MAP.W; }
  function mz(z) { return (z - MAP.z0) / (MAP.z1 - MAP.z0) * MAP.H; }

  function setupMinimapCanvas() {
    const dpr = window.devicePixelRatio || 1;
    mapScale = Math.min(2, Math.max(1, dpr));
    mapCanvas.width = Math.round(MAP.W * mapScale);
    mapCanvas.height = Math.round(MAP.H * mapScale);
    mapCtx.setTransform(mapScale, 0, 0, mapScale, 0, 0);
  }

  function drawMinimap() {
    if (!mapData) return;
    const g = mapCtx;
    g.clearRect(0, 0, MAP.W, MAP.H);

    function rect(x0, z0, x1, z1, fill) {
      g.fillStyle = fill; g.fillRect(mx(x0), mz(z0), mx(x1) - mx(x0), mz(z1) - mz(z0));
    }
    function poly(pts, fill, stroke, lw) {
      g.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const x = mx(pts[i][0]), y = mz(pts[i][1]);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
      if (fill) { g.fillStyle = fill; g.fill(); }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 1; g.stroke(); }
    }
    function line(x0, z0, x1, z1) { g.beginPath(); g.moveTo(mx(x0), mz(z0)); g.lineTo(mx(x1), mz(z1)); g.stroke(); }

    // 稻田
    const f = mapData.field;
    rect(f.x0, f.z0, f.x1, f.z1, 'rgba(208,172,108,0.16)');
    g.strokeStyle = 'rgba(232,196,132,0.08)';
    g.lineWidth = 1;
    for (let x = -39.4; x <= -9.4; x += 2) line(x, f.z0 + 0.4, x, f.z1 - 0.4);
    // 水渠
    rect(-43.2, -3.0, -40.4, 36.2, 'rgba(104,140,148,0.5)');
    // 横巷向西延伸的一小段（栅栏外）
    rect(-48.2, -9.45, -39.72, -3.0, 'rgba(160,155,142,0.12)');
    // 横巷
    rect(-39.72, -9.45, 9.3, -3.0, 'rgba(186,178,160,0.25)');
    // 村道与水泥板路
    poly(mapData.laneLeft.concat(mapData.laneRight.slice().reverse()), 'rgba(214,208,196,0.17)');
    const slabPts = [[-3.28, 34.0]].concat(mapData.laneLeft, [[-3.28, -4.2]]);
    poly(slabPts, 'rgba(208,203,192,0.22)');
    // 路缘石
    g.beginPath();
    for (let i = 0; i < mapData.laneLeft.length; i++) {
      const p = mapData.laneLeft[i];
      if (i === 0) g.moveTo(mx(p[0]), mz(p[1])); else g.lineTo(mx(p[0]), mz(p[1]));
    }
    g.strokeStyle = 'rgba(240,212,172,0.38)'; g.lineWidth = 1.6; g.stroke();
    // 竹木篱笆
    g.save();
    g.setLineDash([4, 4]);
    g.strokeStyle = 'rgba(232,205,165,0.42)'; g.lineWidth = 2;
    line(-40.2, 32.15, 9.75, 32.15);
    line(-39.72, -9.25, -39.72, -3.15);
    g.restore();
    // 房屋与道具
    for (let i = 0; i < mapData.houses.length; i++) {
      const h = mapData.houses[i];
      const x = mx(h.x0), z = mz(h.z0), w = mx(h.x1) - x, d = mz(h.z1) - z;
      if (h.kind === 'rubble') {
        g.fillStyle = 'rgba(198,181,154,0.68)';
        g.beginPath(); g.arc(x + w / 2, z + d / 2, Math.max(2.6, Math.min(w, d) / 2), 0, PI * 2); g.fill();
        continue;
      }
      if (h.kind === 'bike') {
        g.fillStyle = 'rgba(150,180,196,0.7)';
        g.beginPath(); g.arc(x + w / 2, z + d / 2, 2.2, 0, PI * 2); g.fill();
        continue;
      }
      let fill = 'rgba(160,164,158,0.74)';
      if (h.kind === 'yellow') fill = 'rgba(206,158,82,0.82)';
      else if (h.kind === 'red') fill = 'rgba(168,92,72,0.82)';
      else if (h.kind === 'white') fill = 'rgba(222,216,202,0.84)';
      g.fillStyle = fill;
      g.fillRect(x, z, Math.max(2, w), Math.max(2, d));
      g.strokeStyle = 'rgba(238,230,214,0.14)';
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, z + 0.5, Math.max(2, w) - 1, Math.max(2, d) - 1);
    }
    // 浓烟标记
    const sx = mx(mapData.smoke.x), sz = mz(mapData.smoke.z);
    const puffs = [[1, 0, 15, 0.15], [10, -7, 13, 0.19], [19, -16, 14, 0.22], [29, -26, 12, 0.17]];
    for (let i = 0; i < puffs.length; i++) {
      const p = puffs[i];
      g.fillStyle = 'rgba(232,228,218,' + p[3] + ')';
      g.beginPath(); g.ellipse(sx + p[0], sz + p[1], p[2], p[2] * 0.82, 0.5, 0, PI * 2); g.fill();
    }
    // 导览点
    for (let i = 0; i < stops.length; i++) {
      const s = stops[i];
      const x = mx(s.x), z = mz(s.z), r = 14;
      const isVisited = visited.has(s.id), isActive = i === activeStop;
      if (isActive) {
        g.beginPath(); g.arc(x, z, r + 5.5, 0, PI * 2);
        g.strokeStyle = 'rgba(232,148,82,0.48)'; g.lineWidth = 2.2; g.stroke();
      }
      g.beginPath(); g.arc(x, z, r, 0, PI * 2);
      g.fillStyle = isVisited ? 'rgba(232,148,82,0.96)' : 'rgba(21,27,25,0.94)';
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = isVisited ? 'rgba(255,228,195,0.9)' : 'rgba(245,235,217,0.62)';
      g.stroke();
      g.fillStyle = isVisited ? '#1c1b17' : 'rgba(245,235,217,0.92)';
      g.font = '700 16px "PingFang SC","Microsoft YaHei",sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(i + 1), x, z + 1);
    }
    // 玩家位置与朝向
    const px = mx(state.x), pz = mz(state.z);
    const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
    const ang = Math.atan2(fz, fx);
    const grad = g.createRadialGradient(px, pz, 0, px, pz, 26);
    grad.addColorStop(0, 'rgba(255,236,208,0.32)');
    grad.addColorStop(1, 'rgba(255,236,208,0)');
    g.fillStyle = grad; g.beginPath(); g.arc(px, pz, 26, 0, PI * 2); g.fill();
    g.save();
    g.translate(px, pz); g.rotate(ang);
    g.beginPath();
    g.moveTo(17, 0); g.lineTo(-10, -9.5); g.lineTo(-5, 0); g.lineTo(-10, 9.5); g.closePath();
    g.fillStyle = '#fff6e7';
    g.strokeStyle = 'rgba(22,27,25,0.88)';
    g.lineWidth = 2.4; g.lineJoin = 'round';
    g.stroke(); g.fill();
    g.restore();
  }

  /* ---------------- 输入绑定 ---------------- */
  function bindLook() {
    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (look.active) return;
      look.active = true; look.id = e.pointerId;
      look.lastX = e.clientX; look.lastY = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      canvas.classList.add('is-dragging');
      if (resetAnim) {
        // 玩家接管视角，停止复位动画
        resetAnim = null;
        state.targetYaw = state.yaw;
        state.targetPitch = state.pitch;
      }
      if (e.pointerType !== 'mouse') markInteracted();
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!look.active || e.pointerId !== look.id) return;
      const dx = e.clientX - look.lastX, dy = e.clientY - look.lastY;
      look.lastX = e.clientX; look.lastY = e.clientY;
      const sens = e.pointerType === 'mouse' ? 0.0030 : 0.0042;
      // “抓住场景拖动”的手感（与街景/全景一致）：向右拖，场景跟着右移，视线向左转
      state.targetYaw += dx * sens;
      state.targetPitch += dy * sens;
      state.targetPitch = clamp(state.targetPitch, PITCH_MIN, PITCH_MAX);
    });
    function endLook(e) {
      if (!look.active) return;
      if (e && e.pointerId !== undefined && e.pointerId !== look.id) return;
      look.active = false; look.id = null;
      canvas.classList.remove('is-dragging');
    }
    canvas.addEventListener('pointerup', endLook);
    canvas.addEventListener('pointercancel', endLook);
    canvas.addEventListener('lostpointercapture', endLook);
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('dragstart', function (e) { e.preventDefault(); });
    doc.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  }

  function bindJoystick() {
    function applyJoy(e) {
      const r = joyEl.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const max = r.width * 0.34;
      const len = Math.hypot(dx, dy);
      if (len > max) { dx = dx / len * max; dy = dy / len * max; }
      joy.x = dx / max; joy.y = dy / max;
      knobEl.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
    }
    joyEl.addEventListener('pointerdown', function (e) {
      if (joy.active) return;
      joy.active = true; joy.id = e.pointerId;
      joyEl.classList.add('is-active');
      try { joyEl.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      applyJoy(e);
      markInteracted();
      e.preventDefault();
    });
    joyEl.addEventListener('pointermove', function (e) {
      if (!joy.active || e.pointerId !== joy.id) return;
      applyJoy(e);
      e.preventDefault();
    });
    function endJoy(e) {
      if (!joy.active) return;
      if (e && e.pointerId !== undefined && e.pointerId !== joy.id) return;
      joy.active = false; joy.id = null; joy.x = 0; joy.y = 0;
      joyEl.classList.remove('is-active');
      knobEl.style.transform = 'translate(0px, 0px)';
    }
    joyEl.addEventListener('pointerup', endJoy);
    joyEl.addEventListener('pointercancel', endJoy);
    joyEl.addEventListener('lostpointercapture', endJoy);
  }

  const MOVE_KEYS = {
    KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, KeyQ: 1, KeyE: 1,
    ShiftLeft: 1, ShiftRight: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1
  };

  function bindKeyboard() {
    window.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const code = e.code;
      if (MOVE_KEYS[code]) {
        keys[code] = true;
        markInteracted();
        if (code.indexOf('Arrow') === 0) e.preventDefault();
        return;
      }
      if (code === 'KeyR' && !e.repeat) {
        resetView(false);
        e.preventDefault();
      } else if (code === 'KeyH' && !e.repeat) {
        setGuide(!guideOpen);
        e.preventDefault();
      } else if (code === 'Escape' && !e.repeat) {
        if (guideOpen) setGuide(false);
      }
    });
    window.addEventListener('keyup', function (e) {
      if (MOVE_KEYS[e.code]) keys[e.code] = false;
    });
    window.addEventListener('blur', function () {
      for (const k in keys) keys[k] = false;
    });
  }

  function bindUI() {
    btnReset.addEventListener('click', function () { resetView(false); });
    btnGuide.addEventListener('click', function () { setGuide(!guideOpen); });
    guideClose.addEventListener('click', function () { setGuide(false); });

    // 全屏
    const rootEl = doc.documentElement;
    const reqFull = rootEl.requestFullscreen || rootEl.webkitRequestFullscreen;
    const exitFull = doc.exitFullscreen || doc.webkitExitFullscreen;
    if (!reqFull) {
      btnFull.style.display = 'none';
    } else {
      btnFull.addEventListener('click', function () {
        const active = doc.fullscreenElement || doc.webkitFullscreenElement;
        if (!active) {
          const r = reqFull.call(rootEl);
          if (r && r.catch) r.catch(function () { showToast('当前浏览器未允许全屏', 1800); });
        } else if (exitFull) {
          const r2 = exitFull.call(doc);
          if (r2 && r2.catch) r2.catch(function () {});
        }
      });
      const onFsChange = function () {
        const on = !!(doc.fullscreenElement || doc.webkitFullscreenElement);
        fullLabel.textContent = on ? '退出' : '全屏';
        btnFull.title = on ? '退出全屏' : '切换全屏';
        btnFull.setAttribute('aria-label', on ? '退出全屏' : '切换全屏');
        scheduleResize();
      };
      doc.addEventListener('fullscreenchange', onFsChange);
      doc.addEventListener('webkitfullscreenchange', onFsChange);
    }

    // 触屏设备如果一开始没被识别出来，第一次触摸时补上
    window.addEventListener('touchstart', function () {
      if (!isTouch) {
        isTouch = true;
        body.classList.add('is-touch');
        if (window.innerWidth <= 900) {
          resize();
        }
        setGuide(false);
        scheduleHintFade(9000);
        showToast('已切换为触屏操作：左下摇杆移动，右侧滑动环视', 2800);
      }
    }, { passive: true, once: true });

    // 首次加载后，触屏提示条一段时间后自动隐去
    scheduleHintFade(9000);
  }

  /* ---------------- 尺寸与渲染 ---------------- */
  let resizePending = false;
  function scheduleResize() {
    if (resizePending) return;
    resizePending = true;
    requestAnimationFrame(function () { resizePending = false; resize(); });
  }

  function resize() {
    if (!renderer || !camera) return;
    const w = Math.max(320, window.innerWidth || doc.documentElement.clientWidth);
    const h = Math.max(320, window.innerHeight || doc.documentElement.clientHeight);
    const dpr = window.devicePixelRatio || 1;
    let pr = Math.min(dpr, isTouch ? 1.55 : 1.9);
    const maxPixels = 3600000;
    if (w * h * pr * pr > maxPixels) pr = Math.sqrt(maxPixels / (w * h));
    pr = Math.max(1, pr);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    // 竖屏时略放宽视角，保证巷子两侧与屋檐都能入画
    camera.fov = aspect < 0.72 ? 74 : (aspect < 1.05 ? 67 : 62);
    camera.updateProjectionMatrix();
  }

  function init() {
    if (typeof THREE === 'undefined') {
      showFallback('3D 引擎文件未能加载。请确认 js/three.min.js 与页面放在一起，或重新解压后再打开。');
      return;
    }
    if (typeof window.VillageWorld === 'undefined' || typeof window.VillageTextures === 'undefined') {
      showFallback('场景脚本未能加载，请确认 js 目录下的文件完整。');
      return;
    }

    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas, antialias: true, alpha: false, powerPreference: 'high-performance'
      });
    } catch (err) {
      console.error(err);
      showFallback('当前浏览器未能启用 WebGL。请尝试在较新的 Chrome、Edge、Safari 或 Firefox 中打开，并在浏览器设置中开启硬件加速。');
      return;
    }

    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0xc8bfae, 1);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.08, 520);
    camera.rotation.order = 'YXZ';

    try {
      loaderText.textContent = '正在搭建老屋、田埂与炊烟……';
      const lowPower = isTouch && Math.min(window.screen.width || 390, window.screen.height || 844) < 900;
      world = window.VillageWorld.build(scene, renderer, { mobile: lowPower });
    } catch (err) {
      console.error('world build failed', err);
      showFallback('场景搭建时遇到了问题。请刷新页面重试；若仍无法打开，可换用较新的浏览器。');
      return;
    }

    startPose = { x: world.start.x, z: world.start.z, yaw: world.start.yaw, pitch: world.start.pitch };
    bounds = world.bounds;
    curb = world.curb;
    stops = world.stops;
    mapData = world.mapData;
    boxes = world.colliders.boxes;
    circles = world.colliders.circles;

    state.x = startPose.x; state.z = startPose.z;
    state.yaw = state.targetYaw = startPose.yaw;
    state.pitch = state.targetPitch = startPose.pitch;
    state.eyeY = EYE_HEIGHT + curbHeightAt(state.x, state.z);

    setupMinimapCanvas();
    buildStopList();
    visited.clear(); visited.add(0);
    setGuide(guideOpen);
    bindLook();
    bindJoystick();
    bindKeyboard();
    bindUI();

    window.addEventListener('resize', scheduleResize);
    window.addEventListener('orientationchange', function () { setTimeout(scheduleResize, 220); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', scheduleResize);
    doc.addEventListener('visibilitychange', function () { lastNow = 0; });

    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      showToast('图形渲染暂时中断，请刷新页面重试', 5000);
    });
    canvas.addEventListener('webglcontextrestored', function () {
      showToast('图形渲染已恢复', 1800);
    });

    resize();
    computeStops(true);
    updateZone();
    updatePlayer(0.016);
    drawMinimap();

    // 预热着色器，避免第一次转头或靠近烟气时卡顿
    try {
      if (renderer.compile) renderer.compile(scene, camera);
    } catch (err) { console.warn('shader precompile skipped', err); }
    renderer.render(scene, camera);

    inited = true;
    window.__tour = {
      get state() { return state; },
      get visited() { return visited; },
      get activeStop() { return activeStop; },
      get nextStop() { return nextStop; },
      world: world, scene: scene, camera: camera, renderer: renderer,
      bounds: bounds, stops: stops,
      reset: function () { resetView(false); },
      setGuide: setGuide,
      teleport: function (x, z, yaw, pitch) {
        resetAnim = null;
        state.x = x; state.z = z;
        state.yaw = state.targetYaw = yaw || 0;
        state.pitch = state.targetPitch = pitch || 0;
        state.vx = 0; state.vz = 0;
        state.eyeY = EYE_HEIGHT + curbHeightAt(x, z);
        updatePlayer(0.001);
        computeStops(true);
        updateZone();
        drawMinimap();
      },
      pressKey: function (code, down) {
        if (MOVE_KEYS[code]) keys[code] = !!down;
        if (code === 'KeyR' && down) resetView(false);
      },
      views: {
        start: { x: 0.25, z: 27.2, yaw: 0.0, pitch: 0.035 },
        bend: { x: 4.85, z: 13.8, yaw: -0.08, pitch: 0.03 },
        mouth: { x: 0.5, z: -1.8, yaw: 0.08, pitch: 0.04 },
        lane: { x: -5.4, z: -4.75, yaw: 1.22, pitch: 0.05 },
        field: { x: -25.0, z: 21.5, yaw: -0.30, pitch: 0.2 },
        fire: { x: -11.4, z: -3.75, yaw: 0.99, pitch: 0.05 },
        west: { x: -34.5, z: 6.5, yaw: -0.95, pitch: 0.12 },
        burn: { x: -4.4, z: -3.3, yaw: 0.42, pitch: 0.05 }
      }
    };
    const qs = new URLSearchParams(location.search);
    if (qs.get('v') && window.__tour.views[qs.get('v')]) {
      const v = window.__tour.views[qs.get('v')];
      window.__tour.teleport(v.x, v.z, v.yaw, v.pitch);
    }

    requestAnimationFrame(frame);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!inited) return;
    if (!lastNow) lastNow = now;
    let dt = (now - lastNow) / 1000;
    lastNow = now;
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(dt, 0.05);
    elapsed += dt;

    updatePlayer(dt);
    stopAcc += dt;
    if (stopAcc > 0.16) { stopAcc = 0; computeStops(false); }
    updateZone();
    world.update(dt, elapsed);

    if (now - lastMapDraw > 55) {
      lastMapDraw = now;
      drawMinimap();
    }
    renderer.render(scene, camera);

    if (firstFrame) {
      firstFrame = false;
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { loader.classList.add('done'); });
      });
    }
  }

  /* 启动 */
  try {
    init();
  } catch (err) {
    console.error(err);
    showFallback('页面初始化时遇到问题。请刷新重试；若仍无法打开，可换用较新的浏览器。');
  }
})();
