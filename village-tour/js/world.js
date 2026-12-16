/* ============================================================
 *  暮村漫游 · 场景搭建
 *  一条青砖老巷 + 黄墙弯道 + 收割后的稻田 + 远处升起的浓烟
 *  所有建筑、道具均由 Three.js 几何体与程序化贴图即时生成
 * ============================================================ */
(function (global) {
  'use strict';

  const PI = Math.PI;

  /* 导览布局常量（同时供 UI、小地图与碰撞使用） */
  const LAYOUT = {
    start: { x: 0.25, z: 27.2, yaw: 0.0, pitch: 0.035 },
    bounds: { minX: -39.22, maxX: 8.9, minZ: -8.15, maxZ: 31.05 },
    playerRadius: 0.38,
    curb: [
      [3.15, 34.0], [3.30, 30.5], [3.42, 27.0], [3.55, 23.5], [3.66, 20.0],
      [3.73, 16.5], [3.72, 13.0], [3.60, 9.8], [3.33, 7.0], [2.86, 4.6],
      [2.22, 2.3], [1.45, 0.2], [0.65, -1.8], [-0.15, -4.2]
    ],
    roadLeft: [
      [3.15, 34.0], [3.30, 30.5], [3.42, 27.0], [3.55, 23.5], [3.66, 20.0],
      [3.73, 16.5], [3.72, 13.0], [3.60, 9.8], [3.33, 7.0], [2.86, 4.6],
      [2.22, 2.3], [1.45, 0.2], [0.65, -1.8], [-0.15, -4.2], [-0.55, -5.4],
      [-1.05, -7.4], [-1.55, -9.45]
    ],
    roadRight: [
      [9.52, 34.0], [9.52, 30.5], [9.50, 27.0], [9.46, 23.5], [9.38, 20.0],
      [9.24, 16.5], [9.04, 13.0], [8.78, 9.8], [8.46, 7.0], [8.06, 4.6],
      [7.56, 2.3], [7.04, 0.2], [6.55, -1.8], [6.05, -4.2], [5.72, -5.4],
      [5.48, -7.4], [5.30, -9.45]
    ],
    field: { x0: -40.4, x1: -3.3, z0: -2.2, z1: 38.2, playX0: -40.4, playX1: -8.0 },
    crossLane: { x0: -47.2, x1: 9.3, z0: -9.45, z1: -3.0 },
    stops: [
      { id: 0, x: 0.25, z: 27.2, name: '老巷入口', short: '青砖、黄墙与碎石堆，暮色里的旧村入口。', radius: 4.2 },
      { id: 1, x: 5.1, z: 10.2, name: '黄墙弯道', short: '弧形村道绕过黄泥墙屋，瓦檐低低压在路边。', radius: 6.0 },
      { id: 2, x: -2.4, z: -5.1, name: '横巷路口', short: '出巷左转，沿田埂走向烟火升起的地方。', radius: 5.2 },
      { id: 3, x: -25.0, z: 21.5, name: '稻田观烟点', short: '稻茬金黄，浓烟越过屋脊，直直涌上半空。', radius: 7.5 }
    ]
  };

  /* ---------------- 小工具 ---------------- */
  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function dist2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }

  /* 根据折线（z 从大到小）插值 x */
  function lerpPolyline(points, z) {
    if (z >= points[0][1]) return points[0][0];
    const last = points[points.length - 1];
    if (z <= last[1]) return last[0];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      if (z <= a[1] && z >= b[1]) {
        const t = (a[1] - z) / (a[1] - b[1]);
        return lerp(a[0], b[0], t);
      }
    }
    return last[0];
  }

  /* ---------------- 几何辅助 ---------------- */
  function scaleUV(geom, su, sv) {
    const uv = geom.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    uv.needsUpdate = true;
    return geom;
  }

  /* 沿两条等长折线生成带状地面。ptsA / ptsB 为 [x,z] */
  function bandGeometry(ptsA, ptsB, y, vScale, uScale) {
    const n = ptsA.length;
    const pos = new Float32Array(n * 2 * 3);
    const uv = new Float32Array(n * 2 * 2);
    const idx = [];
    let len = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) len += dist2(ptsA[i - 1][0], ptsA[i - 1][1], ptsA[i][0], ptsA[i][1]);
      const a = ptsA[i], b = ptsB[i];
      pos[i * 6 + 0] = a[0]; pos[i * 6 + 1] = y; pos[i * 6 + 2] = a[1];
      pos[i * 6 + 3] = b[0]; pos[i * 6 + 4] = y; pos[i * 6 + 5] = b[1];
      uv[i * 4 + 0] = 0; uv[i * 4 + 1] = len / vScale;
      uv[i * 4 + 2] = (uScale || 1); uv[i * 4 + 3] = len / vScale;
      if (i < n - 1) {
        const p = i * 2;
        idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  /* 沿中心线生成带截面的长条（路缘石、竹篱等） */
  function profileStripGeometry(points, profile, yBase, uScale, vScale) {
    const n = points.length, m = profile.length;
    const pos = new Float32Array(n * m * 3);
    const uv = new Float32Array(n * m * 2);
    const idx = [];
    // 截面累计长度
    const profLen = [0];
    for (let j = 1; j < m; j++) {
      profLen[j] = profLen[j - 1] + Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]);
    }
    let arc = 0;
    for (let i = 0; i < n; i++) {
      const prev = points[Math.max(0, i - 1)], next = points[Math.min(n - 1, i + 1)];
      let tx = next[0] - prev[0], tz = next[1] - prev[1];
      const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      // 朝北行进时的右手方向（+x 为路东）
      const px = -tz, pz = tx;
      if (i > 0) arc += dist2(points[i - 1][0], points[i - 1][1], points[i][0], points[i][1]);
      for (let j = 0; j < m; j++) {
        const o = profile[j][0], h = profile[j][1];
        const k = (i * m + j) * 3;
        pos[k] = points[i][0] + px * o;
        pos[k + 1] = yBase + h;
        pos[k + 2] = points[i][1] + pz * o;
        const q = (i * m + j) * 2;
        uv[q] = arc / uScale;
        uv[q + 1] = profLen[j] / vScale;
      }
    }
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < m - 1; j++) {
        const a = i * m + j, b = a + 1, c = a + m, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  /* 两条空间曲线之间的带状面（水渠斜坡） */
  function stripEdgesGeometry(edgeA, edgeB, uScale, vScale) {
    const n = edgeA.length;
    const pos = new Float32Array(n * 2 * 3);
    const uv = new Float32Array(n * 2 * 2);
    const idx = [];
    let len = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) len += Math.hypot(edgeA[i][0] - edgeA[i - 1][0], edgeA[i][1] - edgeA[i - 1][1], edgeA[i][2] - edgeA[i - 1][2]);
      pos[i * 6 + 0] = edgeA[i][0]; pos[i * 6 + 1] = edgeA[i][1]; pos[i * 6 + 2] = edgeA[i][2];
      pos[i * 6 + 3] = edgeB[i][0]; pos[i * 6 + 4] = edgeB[i][1]; pos[i * 6 + 5] = edgeB[i][2];
      uv[i * 4 + 0] = len / uScale; uv[i * 4 + 1] = 0;
      uv[i * 4 + 2] = len / uScale; uv[i * 4 + 3] = vScale;
      if (i < n - 1) { const p = i * 2; idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  /* 四点面片（自动算 UV 依据传入值） */
  function quadGeometry(p0, p1, p2, p3, uvs) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array([
      p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z
    ]);
    const uv = new Float32Array([
      uvs[0][0], uvs[0][1], uvs[1][0], uvs[1][1], uvs[2][0], uvs[2][1], uvs[3][0], uvs[3][1]
    ]);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    return g;
  }

  /* ============================================================
   *  主构建函数
   * ============================================================ */
  function build(scene, renderer, opts) {
    opts = opts || {};
    const T = global.VillageTextures;
    const isMobile = !!opts.mobile;
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const rand = mulberry(20251216);

    const colliders = { boxes: [], circles: [] };
    const mapHouses = [];
    function addBoxCollider(x0, x1, z0, z1) { colliders.boxes.push({ x0: x0, x1: x1, z0: z0, z1: z1 }); }
    function addCircleCollider(x, z, r) { colliders.circles.push({ x: x, z: z, r: r }); }

    /* ---------------- 贴图与材质 ---------------- */
    function tx(canvas, opt) {
      opt = opt || {};
      const t = new THREE.CanvasTexture(canvas);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.encoding = THREE.sRGBEncoding;
      t.anisotropy = maxAniso;
      if (opt.repeat) t.repeat.set(opt.repeat[0], opt.repeat[1]);
      if (opt.offset) t.offset.set(opt.offset[0], opt.offset[1]);
      t.needsUpdate = true;
      return t;
    }

    const C = {
      brickGrey: T.makeBrickTexture({ seed: 11 }),
      brickGrey2: T.makeBrickTexture({ seed: 47, rows: 28, cols: 7, grimeCount: 44 }),
      brickWarm: T.makeBrickTexture({
        seed: 61, rows: 27, cols: 7,
        palette: [[104, 98, 88], [122, 112, 96], [92, 90, 84], [134, 120, 100], [110, 102, 92], [96, 94, 90]], mortar: [158, 146, 126], grimeCount: 42
      }),
      brickRed: T.makeBrickTexture({
        seed: 83, rows: 26, cols: 7,
        palette: [[152, 82, 62], [168, 98, 76], [132, 72, 58], [180, 108, 82], [146, 88, 68], [120, 72, 62]], mortar: [190, 176, 158], grimeCount: 34,
        grime: [[52, 42, 38], [88, 76, 62], [56, 50, 44]]
      }),
      masonry: T.makeMasonryTexture({ seed: 23 }),
      masonryWarm: T.makeMasonryTexture({
        seed: 29, rows: 8, palette: [[134, 122, 102], [152, 134, 108], [112, 108, 98], [164, 146, 118], [128, 112, 92], [100, 100, 94]]
      }),
      plasterYellow: T.makePlasterTexture({
        seed: 37, base: [196, 168, 112], light: [218, 194, 142], dark: [164, 138, 92], blobs: 52, strokes: 430, streaks: 26,
        streakColor: [110, 96, 74], cracks: true
      }),
      plasterOchre: T.makePlasterTexture({
        seed: 43, base: [180, 152, 104], light: [206, 180, 132], dark: [148, 122, 86], blobs: 46, strokes: 320, streaks: 24,
        streakColor: [100, 88, 68], cracks: true
      }),
      plasterWhite: T.makePlasterTexture({
        seed: 59, base: [202, 197, 186], light: [223, 219, 208], dark: [172, 166, 154], blobs: 36, strokes: 220, streaks: 26,
        streakColor: [86, 76, 62], peeling: true, patches: 6, cracks: true
      }),
      plasterPale: T.makePlasterTexture({
        seed: 67, base: [212, 205, 188], light: [232, 226, 212], dark: [188, 180, 164], blobs: 26, strokes: 120, streaks: 12,
        streakColor: [112, 102, 86], cracks: false
      }),
      roof: T.makeRoofTexture({ seed: 53 }),
      roof2: T.makeRoofTexture({ seed: 97, base: [64, 66, 64] }),
      concrete: T.makeConcreteTexture({ seed: 71 }),
      road: T.makeRoadTexture({ seed: 89 }),
      field: T.makeFieldTexture({ seed: 101 }),
      earth: T.makeEarthTexture({ seed: 127 }),
      gravel: T.makeEarthTexture({ seed: 131, base: [140, 134, 120], grass: 0.18, pebbles: 2000 }),
      bank: T.makeEarthTexture({ seed: 137, base: [102, 96, 72], grass: 0.72, pebbles: 420 }),
      wood: T.makeWoodTexture({ seed: 151 }),
      woodGrey: T.makeWoodTexture({ seed: 157, base: [86, 78, 68], planks: 3 }),
      grime: T.makeGrimeTexture(),
      water: T.makeWaterTexture(),
      stone: T.makeStoneTexture({ seed: 613 }),
      ground: T.makeGroundTexture()
    };

    const smokeCanvases = [
      T.makeSmokeTexture({ seed: 503 }), T.makeSmokeTexture({ seed: 509 }),
      T.makeSmokeTexture({ seed: 521 }), T.makeSmokeTexture({ seed: 541 }), T.makeSmokeTexture({ seed: 557 })
    ];
    const glowCanvas = T.makeGlowTexture();

    // 墙脚污渍渐变叠层（可染色）
    const grimeTex = tx(C.grime);
    const matGrime = new THREE.MeshBasicMaterial({
      map: grimeTex, transparent: true, opacity: 0.92, depthWrite: false, color: 0xffffff,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    const matGrimeDark = new THREE.MeshBasicMaterial({
      map: grimeTex, transparent: true, opacity: 0.95, depthWrite: false, color: 0x9a9c8c,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });

    function std(texCanvas, extra) {
      const m = new THREE.MeshStandardMaterial(Object.assign({ map: tx(texCanvas), roughness: 0.94, metalness: 0.0 }, extra || {}));
      return m;
    }

    const matBrickGrey = std(C.brickGrey);
    const matBrickGrey2 = std(C.brickGrey2);
    const matBrickWarm = std(C.brickWarm);
    const matBrickRed = std(C.brickRed);
    const matMasonry = std(C.masonry);
    const matMasonryWarm = std(C.masonryWarm);
    const matPlasterYellow = std(C.plasterYellow);
    const matPlasterOchre = std(C.plasterOchre);
    const matPlasterWhite = std(C.plasterWhite);
    const matPlasterPale = std(C.plasterPale);
    const matRoof = std(C.roof, { roughness: 0.88, bumpMap: tx(C.roof), bumpScale: 0.035 });
    const matRoof2 = std(C.roof2, { roughness: 0.88, bumpMap: tx(C.roof2), bumpScale: 0.035 });
    const matRoofUnder = new THREE.MeshStandardMaterial({ color: 0x2b231b, roughness: 1, side: THREE.DoubleSide });
    const matWood = std(C.wood, { roughness: 0.85 });
    const matWoodGrey = std(C.woodGrey, { roughness: 0.95 });
    const matWoodDoor = std(C.wood, { color: 0xb9ad9d, roughness: 0.82 });
    const matWoodDoorDark = std(C.wood, { color: 0x8f8578, roughness: 0.88 });
    const matBeam = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.96 });
    const matBeamGrey = new THREE.MeshStandardMaterial({ color: 0x74695b, roughness: 0.96 });
    const matFrame = new THREE.MeshStandardMaterial({ color: 0x9b9586, roughness: 0.95 });
    const matFrameWhite = new THREE.MeshStandardMaterial({ color: 0xbdb6a6, roughness: 0.95 });
    const matRecess = new THREE.MeshStandardMaterial({ color: 0x17191a, roughness: 0.5, metalness: 0.05 });
    const matBlueTarp = new THREE.MeshStandardMaterial({ color: 0x2a6aa0, roughness: 0.52, metalness: 0.05, side: THREE.DoubleSide });
    const matRock1 = new THREE.MeshStandardMaterial({ color: 0xaaa396, roughness: 0.97, flatShading: true });
    const matRock2 = new THREE.MeshStandardMaterial({ color: 0x8b867d, roughness: 0.98, flatShading: true });
    const matRock3 = new THREE.MeshStandardMaterial({ color: 0x76726b, roughness: 0.98, flatShading: true });
    const matRock4 = new THREE.MeshStandardMaterial({ color: 0x96806b, roughness: 0.98, flatShading: true });
    const matRock5 = new THREE.MeshStandardMaterial({ color: 0xb9b1a0, roughness: 0.96, flatShading: true });
    const matBrickDebris = new THREE.MeshStandardMaterial({ color: 0x96543f, roughness: 0.98, flatShading: true });
    const matStone = std(C.stone, { roughness: 0.95 });
    const matFence = new THREE.MeshStandardMaterial({ color: 0x6d5d4a, roughness: 1.0 });
    const matFenceDark = new THREE.MeshStandardMaterial({ color: 0x594b3c, roughness: 1.0 });
    const matMetal = new THREE.MeshStandardMaterial({ color: 0x5d6468, roughness: 0.5, metalness: 0.55 });
    const matMetalDark = new THREE.MeshStandardMaterial({ color: 0x2c3134, roughness: 0.62, metalness: 0.4 });
    const matTire = new THREE.MeshStandardMaterial({ color: 0x1f2021, roughness: 0.92, metalness: 0.0 });
    const matBikeFrame = new THREE.MeshStandardMaterial({ color: 0x3a4a56, roughness: 0.58, metalness: 0.35 });
    const matHose = new THREE.MeshStandardMaterial({ color: 0xb23b2f, roughness: 0.58 });
    const matConcrete = new THREE.MeshStandardMaterial({ color: 0x93938a, roughness: 0.96 });
    const matDitch = new THREE.MeshStandardMaterial({ map: tx(C.stone), color: 0x9a9a8e, roughness: 0.96, side: THREE.DoubleSide });
    const matReflective = new THREE.MeshStandardMaterial({ color: 0xe7ecec, roughness: 0.4, metalness: 0.25, emissive: 0x303436, emissiveIntensity: 0.35 });

    /* ---------------- 灯光 ---------------- */
    const hemi = new THREE.HemisphereLight(0xb9c7da, 0x5a4d3c, 0.74);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffc994, 1.32);
    sun.position.set(-48, 36, 28);
    sun.target.position.set(-8, 0, 0);
    scene.add(sun); scene.add(sun.target);
    const mapSize = isMobile ? 1024 : 2048;
    sun.castShadow = true;
    sun.shadow.mapSize.set(mapSize, mapSize);
    sun.shadow.camera.left = -48; sun.shadow.camera.right = 48;
    sun.shadow.camera.top = 52; sun.shadow.camera.bottom = -46;
    sun.shadow.camera.near = 4; sun.shadow.camera.far = 170;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.035;
    const fill = new THREE.DirectionalLight(0xb6c6d8, 0.26);
    fill.position.set(32, 24, -26);
    scene.add(fill);
    const fireLight = new THREE.PointLight(0xff6a26, 1.5, 22, 2.0);
    fireLight.position.set(-7.15, 1.75, -9.55);
    scene.add(fireLight);

    /* ---------------- 天空穹顶 ---------------- */
    const skyUniforms = { uTime: { value: 0 } };
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
      vertexShader: [
        'varying vec3 vDir;',
        'void main(){',
        '  vDir = normalize(position);',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'varying vec3 vDir;',
        'uniform float uTime;',
        'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
        'float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
        '  float a = hash21(i); float b = hash21(i + vec2(1.0, 0.0)); float c = hash21(i + vec2(0.0, 1.0)); float d = hash21(i + vec2(1.0, 1.0));',
        '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }',
        'float fbm(vec2 p){ float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);',
        '  for(int i = 0; i < 5; i++){ v += a * vnoise(p); p = m * p + vec2(7.3, 3.1); a *= 0.5; } return v; }',
        'void main(){',
        '  vec3 d = normalize(vDir);',
        '  float h = d.y;',
        '  vec3 top = vec3(0.30, 0.39, 0.53);',
        '  vec3 mid = vec3(0.58, 0.65, 0.74);',
        '  vec3 hor = vec3(0.90, 0.83, 0.74);',
        '  vec3 col = mix(hor, mid, smoothstep(0.0, 0.20, h));',
        '  col = mix(col, top, smoothstep(0.12, 0.78, h));',
        '  // 西边云隙里的暖光',
        '  vec2 dirXZ = normalize(d.xz + vec2(0.0001));',
        '  float sunAmt = pow(max(dot(dirXZ, normalize(vec2(-0.80, 0.60))), 0.0), 1.9);',
        '  float low = 1.0 - smoothstep(0.0, 0.36, abs(h));',
        '  col = mix(col, vec3(0.99, 0.78, 0.55), sunAmt * low * 0.68);',
        '  // 低层薄云与高层卷云',
        '  float hh = max(h, 0.0);',
        '  vec2 p = d.xz / (hh + 0.30) * 1.15;',
        '  float n = fbm(p + vec2(uTime * 0.006, 0.0));',
        '  float n2 = fbm(p * 2.2 + vec2(4.1 - uTime * 0.004, 1.7));',
        '  float cover = smoothstep(0.34, 0.72, n) * 0.9 + smoothstep(0.55, 0.8, n2) * 0.25;',
        '  float band = smoothstep(0.015, 0.14, h) * (1.0 - smoothstep(0.58, 0.95, h));',
        '  float lit = smoothstep(0.38, 0.80, n2);',
        '  vec3 cloudCol = mix(vec3(0.47, 0.51, 0.59), vec3(0.97, 0.89, 0.80), lit * 0.82 + 0.08);',
        '  cloudCol = mix(cloudCol, vec3(1.0, 0.80, 0.62), sunAmt * 0.5);',
        '  col = mix(col, cloudCol, clamp(cover, 0.0, 1.0) * band * 0.72);',
        '  // 天际线处的灰白雾带',
        '  col = mix(col, vec3(0.86, 0.84, 0.79), (1.0 - smoothstep(-0.02, 0.10, h)) * 0.60);',
        '  // 轻微抖动，避免渐变色带',
        '  col += (hash21(gl_FragCoord.xy) - 0.5) * 0.012;',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(340, 32, 18), skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);

    scene.fog = new THREE.FogExp2(0xc8bfae, 0.0064);

    /* ---------------- 地面系统 ---------------- */
    function addGroundPlane(w, d, x, z, texCanvas, rx, rz, y, opt) {
      opt = opt || {};
      const material = new THREE.MeshStandardMaterial({
        map: tx(texCanvas, { repeat: [rx, rz], offset: opt.offset || [0, 0] }),
        roughness: opt.roughness === undefined ? 0.97 : opt.roughness,
        metalness: opt.metalness || 0,
        color: opt.color || 0xffffff
      });
      const g = new THREE.PlaneGeometry(w, d);
      const m = new THREE.Mesh(g, material);
      m.rotation.x = -PI / 2;
      m.position.set(x, y, z);
      m.receiveShadow = opt.receiveShadow !== false;
      scene.add(m);
      return m;
    }

    // 远处大地（低 6cm，托住所有场景）
    addGroundPlane(420, 420, -15, 5, C.ground, 52, 52, -0.07, { receiveShadow: false, roughness: 1 });

    // 田块：从水渠东岸一直铺到老屋背后
    addGroundPlane(37.1, 40.4, -21.85, 18.0, C.field, 37.1 / 8, 40.4 / 8, 0.002, { color: 0xfff0dc });
    // 田埂（横巷与稻田之间）
    addGroundPlane(37.1, 0.82, -21.85, -2.61, C.bank, 37.1 / 4, 0.82 / 4, 0.004);
    // 横巷：灰土、碎石与旧水泥
    addGroundPlane(56.5, 6.45, -18.95, -6.225, C.gravel, 56.5 / 4.2, 6.45 / 4.2, 0.006);

    // 老巷水泥板路（沿路缘石收窄）
    const slabLeft = LAYOUT.curb.map(function (p) { return [-3.28, p[1]]; });
    const slabMat = new THREE.MeshStandardMaterial({ map: tx(C.concrete), roughness: 0.95, side: THREE.DoubleSide });
    const slabMesh = new THREE.Mesh(bandGeometry(slabLeft, LAYOUT.curb, 0.02, 8.4, 1.0), slabMat);
    slabMesh.receiveShadow = true;
    scene.add(slabMesh);

    // 右侧较平整的村道
    const roadMat = new THREE.MeshStandardMaterial({ map: tx(C.road), roughness: 0.9, side: THREE.DoubleSide });
    const roadMesh = new THREE.Mesh(bandGeometry(LAYOUT.roadLeft, LAYOUT.roadRight, 0.008, 8.0, 1.0), roadMat);
    roadMesh.receiveShadow = true;
    scene.add(roadMesh);

    // 弧形路缘石
    const curbProfile = [[-0.14, 0.0], [-0.135, 0.255], [-0.09, 0.275], [0.09, 0.275], [0.135, 0.255], [0.14, 0.0]];
    const curbMat = new THREE.MeshStandardMaterial({ map: tx(C.stone), roughness: 0.95, side: THREE.DoubleSide });
    const curbMesh = new THREE.Mesh(profileStripGeometry(LAYOUT.curb, curbProfile, 0.02, 1.15, 0.62), curbMat);
    curbMesh.castShadow = true; curbMesh.receiveShadow = true;
    scene.add(curbMesh);

    // 水渠：远岸、水面、两侧斜坡
    addGroundPlane(4.4, 43.2, -45.32, 18.0, C.bank, 4.4 / 4.5, 43.2 / 4.5, 0.005); // 西岸
    const waterTex = tx(C.water, { repeat: [2.2, 28] });
    const waterMat = new THREE.MeshPhongMaterial({ map: waterTex, color: 0x8d9d98, specular: 0xaebfc6, shininess: 90, side: THREE.DoubleSide });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 43.2, 1, 1), waterMat);
    water.rotation.x = -PI / 2;
    water.position.set(-41.72, -0.42, 18.0);
    scene.add(water);
    (function buildDitchWalls() {
      const zs = [-3.46, 4, 12, 20, 28, 36, 39.63];
      const eastTop = [], eastBot = [], westTop = [], westBot = [];
      zs.forEach(function (z) {
        eastTop.push([-40.4, 0.002, z]); eastBot.push([-40.68, -0.42, z]);
        westTop.push([-43.16, 0.0, z]); westBot.push([-42.9, -0.42, z]);
      });
      const m1 = new THREE.Mesh(stripEdgesGeometry(eastTop, eastBot, 2.4, 0.55), matDitch);
      const m2 = new THREE.Mesh(stripEdgesGeometry(westBot, westTop, 2.4, 0.55), matDitch);
      m1.receiveShadow = true; m2.receiveShadow = true;
      scene.add(m1); scene.add(m2);
      // 横巷下过水暗涵的端头
      const head = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.5), matDitch);
      head.position.set(-41.7, -0.25, -3.455); head.rotation.y = 0; scene.add(head);
    })();

    // 巷子尽头的低矮土坎，让路与田之间过渡自然
    (function addBankLip() {
      const pts = [];
      const matBankLip = new THREE.MeshStandardMaterial({ color: 0x6f674f, roughness: 1.0 });
      for (let x = -40.3; x <= -3.4; x += 2.5) pts.push(x);
      for (let i = 0; i < pts.length - 1; i++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(pts[i + 1] - pts[i] + 0.15, 0.12 + rand() * 0.06, 0.44 + rand() * 0.18), matBankLip);
        m.position.set((pts[i] + pts[i + 1]) * 0.5, 0.035, -2.3 + (rand() - 0.5) * 0.12);
        m.rotation.y = (rand() - 0.5) * 0.06;
        m.receiveShadow = true; scene.add(m);
      }
    })();

    /* ---------------- 墙体、屋顶、门窗构件 ---------------- */
    function makeWallMesh(w, h, mat, tileW, tileH) {
      const g = new THREE.PlaneGeometry(w, h);
      scaleUV(g, w / tileW, h / tileH);
      const m = new THREE.Mesh(g, mat);
      m.castShadow = true; m.receiveShadow = true;
      return m;
    }

    function addWall(parent, face, ext, h, mat, tileW, tileH, yBase) {
      const w = ext.x1 - ext.x0, d = ext.z1 - ext.z0;
      const base = yBase || 0;
      let mesh, width;
      if (face === 'S' || face === 'N') width = w; else width = d;
      mesh = makeWallMesh(width, h, mat, tileW, tileH);
      if (face === 'S') { mesh.position.set((ext.x0 + ext.x1) / 2, base + h / 2, ext.z1 + 0.002); }
      else if (face === 'N') { mesh.position.set((ext.x0 + ext.x1) / 2, base + h / 2, ext.z0 - 0.002); mesh.rotation.y = PI; }
      else if (face === 'E') { mesh.position.set(ext.x1 + 0.002, base + h / 2, (ext.z0 + ext.z1) / 2); mesh.rotation.y = PI / 2; }
      else { mesh.position.set(ext.x0 - 0.002, base + h / 2, (ext.z0 + ext.z1) / 2); mesh.rotation.y = -PI / 2; }
      parent.add(mesh);
      return mesh;
    }

    function placeOnFace(mesh, face, ext, along, y, offset) {
      const off = offset === undefined ? 0.02 : offset;
      if (face === 'S') mesh.position.set(along, y, ext.z1 + off);
      else if (face === 'N') { mesh.position.set(along, y, ext.z0 - off); mesh.rotation.y = PI; }
      else if (face === 'E') { mesh.position.set(ext.x1 + off, y, along); mesh.rotation.y = PI / 2; }
      else { mesh.position.set(ext.x0 - off, y, along); mesh.rotation.y = -PI / 2; }
      return mesh;
    }

    /* 在墙面前添加一块带 UV 缩放的平面 */
    function addFacePlane(parent, face, ext, along, y, w, h, mat, uRep, vRep, offset) {
      const g = new THREE.PlaneGeometry(w, h);
      if (uRep && vRep) scaleUV(g, uRep, vRep);
      const mesh = new THREE.Mesh(g, mat);
      mesh.receiveShadow = true;
      placeOnFace(mesh, face, ext, along, y, offset === undefined ? 0.022 : offset);
      parent.add(mesh);
      return mesh;
    }

    /* 墙脚污渍层 */
    function addGrime(parent, face, ext, along, width, height, offset, dark) {
      const g = new THREE.PlaneGeometry(width, height);
      // UV 轻微错位，避免同一贴图重复感
      const uv = g.attributes.uv;
      const off = rand() * 0.5;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(0.65, width / 4.5) + off, uv.getY(i));
      const mesh = new THREE.Mesh(g, dark ? matGrimeDark : matGrime);
      placeOnFace(mesh, face, ext, along, height / 2, offset === undefined ? 0.014 : offset);
      mesh.renderOrder = 1;
      mesh.receiveShadow = false;
      parent.add(mesh);
      return mesh;
    }

    /* 门：木门扇 + 石/灰门框 + 门槛 */
    function addDoor(parent, face, ext, along, width, height, cfg) {
      cfg = cfg || {};
      const yC = (cfg.base || 0.08) + height / 2;
      const mat = cfg.dark ? matWoodDoorDark : matWoodDoor;
      const offset = cfg.offset || 0.032;
      const door = addFacePlane(parent, face, ext, along, yC, width, height, mat, cfg.uRep || 0.86, cfg.vRep || 0.95, offset + 0.012);
      door.castShadow = false;
      // 门缝
      const seam = addFacePlane(parent, face, ext, along + width * 0.03, yC, 0.03, height * 0.97, matRecess, 1, 1, offset + 0.02);
      seam.receiveShadow = false;
      // 门框
      const th = cfg.frameTh || 0.11, depth = 0.13;
      const frameMat = cfg.whiteFrame ? matFrameWhite : matFrame;
      const isX = (face === 'E' || face === 'W');
      const n = 1, dir = (face === 'E' || face === 'S') ? 1 : -1;
      for (let s = -1; s <= 1; s += 2) {
        const fb = new THREE.Mesh(new THREE.BoxGeometry(isX ? depth : th, height + th * 1.2, isX ? th : depth), frameMat);
        const al = along + s * (width / 2 + th / 2);
        if (isX) fb.position.set((face === 'E' ? ext.x1 + 0.055 : ext.x0 - 0.055), yC + th * 0.08, al);
        else fb.position.set(al, yC + th * 0.08, (face === 'S' ? ext.z1 + 0.055 : ext.z0 - 0.055));
        fb.castShadow = true; fb.receiveShadow = true; parent.add(fb);
      }
      const top = new THREE.Mesh(new THREE.BoxGeometry(isX ? depth + 0.03 : width + th * 2.2, th, isX ? width + th * 2.2 : depth + 0.03), frameMat);
      if (isX) top.position.set((face === 'E' ? ext.x1 + 0.06 : ext.x0 - 0.06), yC + height / 2 + th * 0.55, along);
      else top.position.set(along, yC + height / 2 + th * 0.55, (face === 'S' ? ext.z1 + 0.06 : ext.z0 - 0.06));
      top.castShadow = true; parent.add(top);
      // 门槛/台阶
      if (cfg.step !== false) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(isX ? 0.42 : width + 0.42, 0.12, isX ? width + 0.42 : 0.42), matConcrete);
        if (isX) step.position.set((face === 'E' ? ext.x1 + 0.18 : ext.x0 - 0.18), 0.06, along);
        else step.position.set(along, 0.06, (face === 'S' ? ext.z1 + 0.18 : ext.z0 - 0.18));
        step.receiveShadow = true; step.castShadow = true; parent.add(step);
      }
      // 门环
      if (cfg.ring !== false) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.014, 6, 14), matMetalDark);
        placeOnFace(ring, face, ext, along + width * 0.28, yC - 0.03, offset + 0.045);
        parent.add(ring);
      }
      return door;
    }

    /* 窗：石框 + 暗窗洞 + 木格栅（可选拱券） */
    function addWindow(parent, face, ext, along, yCenter, width, height, cfg) {
      cfg = cfg || {};
      const offset = cfg.offset || 0.026;
      const frameMat = cfg.frameMat || matFrame;
      const th = cfg.frameTh || 0.085, depth = 0.11;
      const isX = (face === 'E' || face === 'W');
      const fx = isX ? (face === 'E' ? ext.x1 + 0.05 : ext.x0 - 0.05) : 0;
      const fz = isX ? 0 : (face === 'S' ? ext.z1 + 0.05 : ext.z0 - 0.05);
      function addFrameBox(w, h, al, y) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(isX ? depth : w, h, isX ? w : depth), frameMat);
        if (isX) b.position.set(fx, y, al); else b.position.set(al, y, fz);
        b.castShadow = true; b.receiveShadow = true; parent.add(b);
      }
      addFrameBox(th, height + th * 2, along - width / 2 - th / 2, yCenter);
      addFrameBox(th, height + th * 2, along + width / 2 + th / 2, yCenter);
      addFrameBox(width + th * 2, th, along, yCenter + height / 2 + th / 2);
      if (!cfg.arch) addFrameBox(width + th * 2, th, along, yCenter - height / 2 - th / 2);
      // 窗洞
      const recess = addFacePlane(parent, face, ext, along, yCenter, width, height, matRecess, 1, 1, offset - 0.006);
      recess.receiveShadow = false;
      if (cfg.arch) {
        // 顶部半圆
        const arcG = new THREE.CircleGeometry(width / 2, 14, 0, PI);
        const arc = new THREE.Mesh(arcG, matRecess);
        placeOnFace(arc, face, ext, along, yCenter + height / 2, offset - 0.005);
        parent.add(arc);
        // 砖石拱圈
        const ringG = new THREE.TorusGeometry(width / 2 + 0.05, 0.045, 6, 18, PI);
        const ring = new THREE.Mesh(ringG, frameMat);
        placeOnFace(ring, face, ext, along, yCenter + height / 2, offset + 0.04);
        parent.add(ring);
      }
      // 木格栅 / 木板
      if (cfg.bars !== false) {
        const barMat = cfg.barMat || matBeam;
        const barOff = offset + 0.014;
        const nV = cfg.verticalBars === undefined ? 3 : cfg.verticalBars;
        for (let i = 1; i <= nV; i++) {
          const bx = -width / 2 + (width * i) / (nV + 1);
          const g = new THREE.BoxGeometry(0.045, height * 0.97, 0.045);
          const b = new THREE.Mesh(g, barMat);
          if (isX) { b.position.set((face === 'E' ? ext.x1 + barOff : ext.x0 - barOff), yCenter, along + bx); }
          else { b.position.set(along + bx, yCenter, (face === 'S' ? ext.z1 + barOff : ext.z0 - barOff)); }
          parent.add(b);
        }
        if (cfg.crossbar !== false) {
          const g2 = new THREE.BoxGeometry(isX ? 0.045 : width * 0.98, 0.045, isX ? width * 0.98 : 0.045);
          const b2 = new THREE.Mesh(g2, barMat);
          if (isX) b2.position.set((face === 'E' ? ext.x1 + barOff : ext.x0 - barOff), yCenter + height * 0.12, along);
          else b2.position.set(along, yCenter + height * 0.12, (face === 'S' ? ext.z1 + barOff : ext.z0 - barOff));
          parent.add(b2);
        }
      }
    }

    /* 山墙三角 */
    function addGableTriangle(parent, face, ext, eaveY, ridgeY, mat, tileW, tileH) {
      const isX = (face === 'E' || face === 'W');
      const baseW = isX ? (ext.z1 - ext.z0) : (ext.x1 - ext.x0);
      const rise = ridgeY - eaveY;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-baseW / 2, 0, 0, baseW / 2, 0, 0, 0, rise, 0]), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, baseW / tileW, 0, baseW / (2 * tileW), rise / tileH]), 2));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.castShadow = true; m.receiveShadow = true;
      if (face === 'S') { m.position.set((ext.x0 + ext.x1) / 2, eaveY, ext.z1 + 0.004); }
      else if (face === 'N') { m.position.set((ext.x0 + ext.x1) / 2, eaveY, ext.z0 - 0.004); m.rotation.y = PI; }
      else if (face === 'E') { m.position.set(ext.x1 + 0.004, eaveY, (ext.z0 + ext.z1) / 2); m.rotation.y = PI / 2; }
      else { m.position.set(ext.x0 - 0.004, eaveY, (ext.z0 + ext.z1) / 2); m.rotation.y = -PI / 2; }
      parent.add(m);
      return m;
    }

    /* 屋顶（局部坐标：屋脊沿 z 轴，原点为屋脊中点的地面投影） */
    function createRoof(cfg) {
      const group = new THREE.Group();
      const length = cfg.length, span = cfg.span, eaveY = cfg.eaveY, ridgeY = cfg.ridgeY;
      const overS = cfg.overhangSides === undefined ? 0.58 : cfg.overhangSides;
      const overE = cfg.overhangEnds === undefined ? 0.34 : cfg.overhangEnds;
      const matTop = cfg.matTop || matRoof;
      const matUnder = matRoofUnder;
      const half = span / 2;
      const xo = half + overS;
      const slope = (ridgeY - eaveY) / half;
      const yE = eaveY - slope * overS;
      const z0 = -length / 2 - overE, z1 = length / 2 + overE;
      const roofLen = z1 - z0;
      const slopeLen = Math.hypot(xo, ridgeY - yE);
      const uMax = slopeLen / 2.4, vMax = roofLen / 2.4;
      const drop = 0.16;

      function V(x, y, z) { return new THREE.Vector3(x, y, z); }

      // 东侧（局部 +x）坡面
      const eR1 = V(0, ridgeY, z0), eR2 = V(0, ridgeY, z1), eE2 = V(xo, yE, z1), eE1 = V(xo, yE, z0);
      const topEast = new THREE.Mesh(quadGeometry(eR1, eR2, eE2, eE1, [[0, 0], [0, vMax], [uMax, vMax], [uMax, 0]]), matTop);
      topEast.castShadow = true; topEast.receiveShadow = true; group.add(topEast);
      // 西侧（局部 -x）坡面
      const wW1 = V(-xo, yE, z0), wW2 = V(-xo, yE, z1);
      const topWest = new THREE.Mesh(quadGeometry(eR1, wW1, wW2, eR2, [[0, 0], [uMax, 0], [uMax, vMax], [0, vMax]]), matTop);
      topWest.castShadow = true; topWest.receiveShadow = true; group.add(topWest);

      // 屋面底板（从檐下看是木色）
      const uR1 = V(0, ridgeY - drop, z0), uR2 = V(0, ridgeY - drop, z1);
      const uE1 = V(xo, yE - drop, z0), uE2 = V(xo, yE - drop, z1);
      const uW1 = V(-xo, yE - drop, z0), uW2 = V(-xo, yE - drop, z1);
      const underEast = new THREE.Mesh(quadGeometry(uR1, uE1, uE2, uR2, [[0, 0], [1, 0], [1, 1], [0, 1]]), matUnder);
      const underWest = new THREE.Mesh(quadGeometry(uR1, uR2, uW2, uW1, [[0, 0], [0, 1], [1, 1], [1, 0]]), matUnder);
      underEast.receiveShadow = true; underWest.receiveShadow = true;
      group.add(underEast); group.add(underWest);

      // 檐口封檐木
      [xo, -xo].forEach(function (x) {
        const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.17, roofLen + 0.02), matBeam);
        fascia.position.set(x, yE - 0.075, (z0 + z1) / 2);
        fascia.castShadow = true; group.add(fascia);
      });
      // 山面封边
      [z0, z1].forEach(function (z) {
        const e1 = new THREE.Mesh(new THREE.BoxGeometry(xo, 0.1, 0.075), matBeam);
        e1.position.set(xo / 2, (ridgeY + yE) / 2 - 0.08, z);
        e1.rotation.z = -Math.atan2(ridgeY - yE, xo);
        group.add(e1);
        const e2 = new THREE.Mesh(new THREE.BoxGeometry(xo, 0.1, 0.075), matBeam);
        e2.position.set(-xo / 2, (ridgeY + yE) / 2 - 0.08, z);
        e2.rotation.z = Math.atan2(ridgeY - yE, xo);
        group.add(e2);
      });

      // 正脊：砖脊 + 圆瓦压顶
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, roofLen + 0.06), matTop);
      ridge.position.set(0, ridgeY + 0.055, (z0 + z1) / 2);
      ridge.castShadow = true; group.add(ridge);
      const ridgeCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, roofLen + 0.12, 8, 1), matTop);
      ridgeCyl.rotation.x = PI / 2; ridgeCyl.position.set(0, ridgeY + 0.135, (z0 + z1) / 2);
      ridgeCyl.castShadow = true; group.add(ridgeCyl);

      // 檐下椽子与檐檩
      if (cfg.rafterSides && cfg.rafterSides.length) {
        const spacing = cfg.rafterSpacing || 0.6;
        cfg.rafterSides.forEach(function (side) {
          const sign = side === '+x' ? 1 : -1;
          const count = Math.floor(length / spacing);
          for (let i = 0; i <= count; i++) {
            const z = -length / 2 + (length * i) / count;
            const rafLen = overS + 0.32;
            const raf = new THREE.Mesh(new THREE.BoxGeometry(rafLen, 0.075, 0.085), matBeam);
            // 椽子从墙内 0.25m 伸到檐口
            const xCenter = sign * (half - 0.22 + rafLen / 2 * Math.cos(Math.atan(slope)));
            const yCenter = eaveY + slope * 0.22 - slope * (rafLen / 2 * Math.cos(Math.atan(slope))) - drop - 0.055;
            raf.position.set(xCenter, yCenter, z);
            raf.rotation.z = -sign * Math.atan(slope);
            raf.castShadow = true; group.add(raf);
          }
          // 檐檩
          const purlin = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, length + overE * 1.2), matBeam);
          purlin.position.set(sign * (xo - 0.34), yE - drop - 0.13, 0);
          purlin.castShadow = true; group.add(purlin);
        });
      }
      return group;
    }

    /* 房屋：山墙朝南（ridge='z'，屋脊沿 z）或屋脊沿 x（ridge='x'，山墙朝东西） */
    function addGableHouse(cfg) {
      const g = new THREE.Group();
      const e = cfg.ext;
      const w = e.x1 - e.x0, d = e.z1 - e.z0;
      const cx = (e.x0 + e.x1) / 2, cz = (e.z0 + e.z1) / 2;
      const mat = cfg.mat;
      const tileW = cfg.tileW || 2.2, tileH = cfg.tileH || 2.2;
      const gableMat = cfg.gableMat || mat;
      ['S', 'N', 'E', 'W'].forEach(function (f) { if (!cfg.hideWalls || cfg.hideWalls.indexOf(f) < 0) addWall(g, f, e, cfg.eaveY, mat, tileW, tileH); });
      if (cfg.ridge === 'x') {
        addGableTriangle(g, 'E', e, cfg.eaveY, cfg.ridgeY, gableMat, tileW, tileH);
        addGableTriangle(g, 'W', e, cfg.eaveY, cfg.ridgeY, gableMat, tileW, tileH);
        const roof = createRoof({
          length: w, span: d, eaveY: cfg.eaveY, ridgeY: cfg.ridgeY,
          overhangSides: cfg.overhangSides === undefined ? 0.55 : cfg.overhangSides,
          overhangEnds: cfg.overhangEnds === undefined ? 0.34 : cfg.overhangEnds,
          matTop: cfg.roofMat || matRoof, rafterSides: cfg.rafterSides, rafterSpacing: cfg.rafterSpacing
        });
        roof.rotation.y = PI / 2;
        roof.position.set(cx, 0, cz);
        g.add(roof);
      } else {
        addGableTriangle(g, 'S', e, cfg.eaveY, cfg.ridgeY, gableMat, tileW, tileH);
        addGableTriangle(g, 'N', e, cfg.eaveY, cfg.ridgeY, gableMat, tileW, tileH);
        const roof = createRoof({
          length: d, span: w, eaveY: cfg.eaveY, ridgeY: cfg.ridgeY,
          overhangSides: cfg.overhangSides === undefined ? 0.55 : cfg.overhangSides,
          overhangEnds: cfg.overhangEnds === undefined ? 0.34 : cfg.overhangEnds,
          matTop: cfg.roofMat || matRoof, rafterSides: cfg.rafterSides, rafterSpacing: cfg.rafterSpacing
        });
        roof.position.set(cx, 0, cz);
        g.add(roof);
      }
      g.userData = { cx: cx, cz: cz, w: w, d: d, ext: e, eaveY: cfg.eaveY, ridgeY: cfg.ridgeY };
      scene.add(g);
      if (cfg.collide !== false) {
        addBoxCollider(e.x0 - 0.04, e.x1 + 0.04, e.z0 - 0.04, e.z1 + 0.04);
        mapHouses.push({ x0: e.x0, x1: e.x1, z0: e.z0, z1: e.z1, kind: cfg.mapKind || 'grey' });
      }
      return g;
    }

    /* ---------------- 老巷左侧：青砖屋列 ---------------- */
    // A：巷口左手边高大的青砖山墙，瓦檐探进巷子上空
    const houseA = addGableHouse({
      ext: { x0: -10.6, x1: -3.35, z0: 19.6, z1: 33.7 }, ridge: 'z', eaveY: 7.15, ridgeY: 9.75,
      mat: matBrickGrey, tileW: 2.2, tileH: 2.2, overhangSides: 1.22, overhangEnds: 0.38, rafterSides: ['+x'], rafterSpacing: 0.56, mapKind: 'grey'
    });
    (function detailHouseA() {
      const e = { x0: -10.6, x1: -3.35, z0: 19.6, z1: 33.7 };
      // 墙顶黄泥抹面与木枋
      addFacePlane(houseA, 'E', e, 27.3, 6.72, 12.6, 0.86, matPlasterOchre, 12.6 / 3.2, 0.86 / 3.2, 0.03);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 13.7), matBeam);
      beam.position.set(-3.28, 6.25, 26.65); beam.castShadow = true; houseA.add(beam);
      // 几个透风的墙洞
      [[22.6, 4.9], [29.2, 4.9], [25.6, 5.3]].forEach(function (p) {
        addFacePlane(houseA, 'E', e, p[0], p[1], 0.3, 0.42, matRecess, 1, 1, 0.012);
        const sill = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.46), matFrame);
        sill.position.set(-3.3, p[1] - 0.24, p[0]); houseA.add(sill);
      });
      // 墙脚潮渍
      addGrime(houseA, 'E', e, 26.6, 14.0, 1.05, 0.016, true);
      addGrime(houseA, 'E', e, 33.4, 0.6, 0.9, 0.016, true);
    })();

    // B：白灰抹面的单层小屋，木板门正对巷子
    const houseB = addGableHouse({
      ext: { x0: -9.7, x1: -3.35, z0: 14.85, z1: 19.6 }, ridge: 'z', eaveY: 3.05, ridgeY: 4.6,
      mat: matPlasterWhite, tileW: 2.7, tileH: 2.7, overhangSides: 0.58, overhangEnds: 0.3, rafterSides: ['+x'], rafterSpacing: 0.52, mapKind: 'white'
    });
    (function detailHouseB() {
      const e = { x0: -9.7, x1: -3.35, z0: 14.85, z1: 19.6 };
      // 白墙上方的一截黄泥墙与木枋
      addFacePlane(houseB, 'E', e, 17.22, 2.78, 4.5, 0.52, matPlasterOchre, 4.5 / 3.0, 0.52 / 3.0, 0.03);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 4.72), matBeam);
      beam.position.set(-3.29, 2.49, 17.225); beam.castShadow = true; houseB.add(beam);
      addDoor(houseB, 'E', e, 17.42, 1.02, 2.04, { whiteFrame: true, uRep: 0.86, vRep: 0.92, frameTh: 0.13 });
      // 门边褪色的红纸
      addFacePlane(houseB, 'E', e, 18.32, 1.72, 0.16, 0.52, new THREE.MeshStandardMaterial({ color: 0x9e3f32, roughness: 0.95 }), 1, 1, 0.02);
      // 门旁墙根的小陶罐
      const potMat = new THREE.MeshStandardMaterial({ color: 0x55473c, roughness: 0.85 });
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.34, 10), potMat);
      pot.position.set(-3.05, 0.17, 16.4); pot.castShadow = true; houseB.add(pot);
      addGrime(houseB, 'E', e, 17.2, 4.75, 0.95, 0.018, true);
    })();

    // C：两层的青砖老屋，南山墙带阶梯式封火墙
    const houseC = addGableHouse({
      ext: { x0: -10.7, x1: -3.45, z0: 5.2, z1: 14.85 }, ridge: 'z', eaveY: 4.55, ridgeY: 7.15,
      mat: matBrickGrey2, tileW: 2.2, tileH: 2.2, gableMat: matBrickGrey2, overhangSides: 0.72, overhangEnds: 0.36, rafterSides: ['+x'], rafterSpacing: 0.6, mapKind: 'grey'
    });
    (function detailHouseC() {
      const e = { x0: -10.7, x1: -3.45, z0: 5.2, z1: 14.85 };
      const cx = (e.x0 + e.x1) / 2;
      // 南面阶梯山墙（封火墙）轮廓
      const baseY = 4.45;
      const halfPts = [[3.74, 0], [3.74, 0.60], [3.30, 0.60], [3.26, 0.98], [2.62, 1.02], [2.50, 1.42], [1.86, 1.46], [1.72, 1.90], [1.12, 1.95], [0.98, 2.36], [0.34, 2.44], [0.0, 2.96]];
      const shape = new THREE.Shape();
      shape.moveTo(-halfPts[0][0], halfPts[0][1]);
      for (let i = 1; i < halfPts.length; i++) shape.lineTo(-halfPts[i][0], halfPts[i][1]);
      for (let i = halfPts.length - 2; i >= 0; i--) shape.lineTo(halfPts[i][0], halfPts[i][1]);
      shape.closePath();
      const sg = new THREE.ShapeGeometry(shape);
      scaleUV(sg, 1 / 2.2, 1 / 2.2);
      const parapet = new THREE.Mesh(sg, matBrickGrey2);
      parapet.position.set(cx, baseY, e.z1 + 0.035);
      parapet.castShadow = true; parapet.receiveShadow = true;
      houseC.add(parapet);
      // 轮廓压顶（细窄深色砖线，增强阶梯轮廓）
      const capMat = new THREE.MeshStandardMaterial({ color: 0x3f4445, roughness: 0.95 });
      function capSeg(x0, x1, y) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.085, 0.2), capMat);
        s.position.set(cx + (x0 + x1) / 2, baseY + y, e.z1 + 0.045); s.castShadow = true; houseC.add(s);
      }
      capSeg(-3.80, -3.28, 0.62); capSeg(3.28, 3.80, 0.62);
      capSeg(-3.32, -2.58, 1.04); capSeg(2.58, 3.32, 1.04);
      capSeg(-2.56, -1.82, 1.48); capSeg(1.82, 2.56, 1.48);
      capSeg(-1.78, -0.94, 1.97); capSeg(0.94, 1.78, 1.97);
      capSeg(-0.92, -0.28, 2.46); capSeg(0.28, 0.92, 2.46);
      capSeg(-0.34, 0.34, 2.98);
      // 山墙圆窗与竖缝
      const vent = new THREE.Mesh(new THREE.CircleGeometry(0.26, 18), matRecess);
      vent.position.set(cx, 6.25, e.z1 + 0.062); houseC.add(vent);
      const ventRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.055, 6, 20), matFrame);
      ventRing.position.set(cx, 6.25, e.z1 + 0.075); houseC.add(ventRing);
      [-1.15, 1.15].forEach(function (dx) {
        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.04), matRecess);
        slit.position.set(cx + dx, 5.72, e.z1 + 0.06); houseC.add(slit);
      });
      // 东侧临巷立面：一扇木门、两扇小拱窗、两处高窗
      addDoor(houseC, 'E', e, 6.45, 0.96, 2.02, { dark: true, frameTh: 0.11, uRep: 0.8, vRep: 0.9 });
      addWindow(houseC, 'E', e, 9.35, 2.62, 0.5, 0.82, { arch: true, barMat: matBeam, frameMat: matFrame });
      addWindow(houseC, 'E', e, 12.55, 2.62, 0.5, 0.82, { arch: true, barMat: matBeam, frameMat: matFrame });
      addWindow(houseC, 'E', e, 10.85, 3.72, 0.34, 0.46, { verticalBars: 1, crossbar: false, frameTh: 0.06, barMat: matBeam });
      addWindow(houseC, 'E', e, 7.55, 3.72, 0.34, 0.46, { verticalBars: 1, crossbar: false, frameTh: 0.06, barMat: matBeam });
      addGrime(houseC, 'E', e, 10.0, 9.6, 1.0, 0.016, true);
      addGrime(houseC, 'S', e, cx, 7.2, 0.95, 0.14, true);
    })();

    // D：巷子深处的单层青砖屋
    const houseD = addGableHouse({
      ext: { x0: -10.0, x1: -3.55, z0: -3.9, z1: 5.2 }, ridge: 'z', eaveY: 3.0, ridgeY: 4.9,
      mat: matBrickWarm, tileW: 2.3, tileH: 2.3, gableMat: matBrickGrey2, overhangSides: 0.6, overhangEnds: 0.3, rafterSides: ['+x'], rafterSpacing: 0.55, mapKind: 'grey'
    });
    (function detailHouseD() {
      const e = { x0: -10.0, x1: -3.55, z0: -3.9, z1: 5.2 };
      addDoor(houseD, 'E', e, 1.55, 0.94, 1.98, { dark: true, frameTh: 0.1, uRep: 0.78, vRep: 0.88 });
      addWindow(houseD, 'E', e, -1.35, 2.05, 0.48, 0.66, { verticalBars: 2, frameTh: 0.075 });
      addWindow(houseD, 'E', e, 3.35, 2.05, 0.48, 0.66, { verticalBars: 2, frameTh: 0.075 });
      // 北山墙的圆窗（从横巷回望时可见）
      const vent = new THREE.Mesh(new THREE.CircleGeometry(0.22, 16), matRecess);
      vent.position.set((e.x0 + e.x1) / 2, 3.75, e.z0 - 0.012);
      vent.rotation.y = PI; houseD.add(vent);
      addGrime(houseD, 'E', e, 0.65, 9.1, 0.95, 0.016, true);
      addGrime(houseD, 'N', e, (e.x0 + e.x1) / 2, 6.4, 0.9, 0.018, true);
    })();

    /* ---------------- 老巷右侧：长长的黄泥墙瓦屋 ---------------- */
    const houseE = addGableHouse({
      ext: { x0: 9.6, x1: 18.2, z0: -3.3, z1: 29.4 }, ridge: 'z', eaveY: 3.55, ridgeY: 6.3,
      mat: matPlasterYellow, tileW: 5.0, tileH: 5.0, gableMat: matPlasterOchre, overhangSides: 1.0, overhangEnds: 0.42, rafterSides: ['-x'], rafterSpacing: 0.62, mapKind: 'yellow'
    });
    (function detailHouseE() {
      const e = { x0: 9.6, x1: 18.2, z0: -3.3, z1: 29.4 };
      // 三处墙脚潮渍，打断超长墙面的重复感
      addGrime(houseE, 'W', e, 2.8, 11.0, 1.15, 0.018, false);
      addGrime(houseE, 'W', e, 13.4, 11.5, 1.2, 0.018, false);
      addGrime(houseE, 'W', e, 24.8, 8.5, 1.1, 0.018, false);
      // 小瓦檐与木门
      addDoor(houseE, 'W', e, 18.75, 1.04, 2.0, { frameTh: 0.12, uRep: 0.88, vRep: 0.9 });
      addSlopedAwning(houseE, { xWall: 9.59, dir: -1, yWall: 2.86, proj: 1.05, drop: 0.42, z0: 17.25, z1: 20.25, matTop: matRoof, thick: 0.07 });
      // 小瓦檐下的两根木撑
      [17.42, 20.08].forEach(function (z) {
        const br = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.09, 0.1), matBeam);
        br.position.set(9.13, 2.47, z); br.rotation.z = -0.38; br.castShadow = true; houseE.add(br);
      });
      // 窗与通风口
      addWindow(houseE, 'W', e, 12.2, 2.12, 0.6, 0.78, { verticalBars: 2, frameMat: matFrame, frameTh: 0.085 });
      addWindow(houseE, 'W', e, 5.15, 2.12, 0.6, 0.78, { verticalBars: 2, frameMat: matFrame, frameTh: 0.085 });
      addWindow(houseE, 'W', e, 25.6, 2.2, 0.46, 0.52, { verticalBars: 1, crossbar: false, frameMat: matFrame, frameTh: 0.07 });
      // 两处封堵的旧窗洞（颜色稍深）
      [8.4, 22.3].forEach(function (z) {
        addFacePlane(houseE, 'W', e, z, 2.15, 0.72, 0.86, new THREE.MeshStandardMaterial({ color: 0x9b7848, roughness: 0.96 }), 1, 1, 0.018);
        const lin = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.92), matFrame);
        lin.position.set(9.575, 2.62, z); houseE.add(lin);
      });
      // 靠墙的一小捆干柴
      const logMat = new THREE.MeshStandardMaterial({ color: 0x574534, roughness: 1 });
      for (let i = 0; i < 7; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.9 + rand() * 0.25, 6), logMat);
        log.rotation.x = PI / 2 + (rand() - 0.5) * 0.12;
        log.rotation.z = (rand() - 0.5) * 0.1;
        log.position.set(9.38 - (i % 3) * 0.1, 0.14 + Math.floor(i / 3) * 0.09, 15.2 + (rand() - 0.5) * 0.2);
        log.castShadow = true; houseE.add(log);
      }
    })();

    /* 单坡小瓦檐（贴着墙面挑出） */
    function addSlopedAwning(parent, c) {
      const dir = c.dir || -1;
      const xW = c.xWall, xO = xW + dir * c.proj;
      const yW = c.yWall, yO = c.yWall - c.drop;
      const z0 = c.z0, z1 = c.z1;
      const slopeLen = Math.hypot(c.proj, c.drop);
      const uMax = slopeLen / 2.2, vMax = (z1 - z0) / 2.2;
      const pW0 = new THREE.Vector3(xW, yW, z0), pW1 = new THREE.Vector3(xW, yW, z1);
      const pO0 = new THREE.Vector3(xO, yO, z0), pO1 = new THREE.Vector3(xO, yO, z1);
      let gTop, gUnder;
      if (dir < 0) {
        gTop = quadGeometry(pW0, pO0, pO1, pW1, [[0, 0], [uMax, 0], [uMax, vMax], [0, vMax]]);
        gUnder = quadGeometry(pW0.clone().setY(yW - c.thick), pW1.clone().setY(yW - c.thick), pO1.clone().setY(yO - c.thick), pO0.clone().setY(yO - c.thick), [[0, 0], [0, vMax], [uMax, vMax], [uMax, 0]]);
      } else {
        gTop = quadGeometry(pW0, pW1, pO1, pO0, [[0, 0], [0, vMax], [uMax, vMax], [uMax, 0]]);
        gUnder = quadGeometry(pW0.clone().setY(yW - c.thick), pO0.clone().setY(yO - c.thick), pO1.clone().setY(yO - c.thick), pW1.clone().setY(yW - c.thick), [[0, 0], [uMax, 0], [uMax, vMax], [0, vMax]]);
      }
      const top = new THREE.Mesh(gTop, c.matTop || matRoof);
      top.castShadow = true; top.receiveShadow = true; parent.add(top);
      const under = new THREE.Mesh(gUnder, matRoofUnder);
      parent.add(under);
      // 檐口小木条
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, z1 - z0 + 0.08), matBeam);
      fascia.position.set(xO, yO - 0.03, (z0 + z1) / 2); fascia.castShadow = true; parent.add(fascia);
      return top;
    }

    /* ---------------- 横巷北侧：面向稻田的一排老屋 ---------------- */
    // 1. 西端乱石青砖山墙屋
    const rowW1 = addGableHouse({
      ext: { x0: -34.2, x1: -29.0, z0: -15.6, z1: -9.4 }, ridge: 'z', eaveY: 2.72, ridgeY: 4.85,
      mat: matMasonry, tileW: 2.5, tileH: 2.5, gableMat: matMasonry, overhangSides: 0.45, overhangEnds: 0.32, mapKind: 'grey'
    });
    (function detailW1() {
      const e = { x0: -34.2, x1: -29.0, z0: -15.6, z1: -9.4 }, cx = (e.x0 + e.x1) / 2;
      addFacePlane(rowW1, 'S', e, cx, 1.72, 0.62, 0.72, matRecess, 1, 1, 0.016);
      const fr = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.09, 0.1), matFrame); fr.position.set(cx, 2.12, e.z1 + 0.055); rowW1.add(fr);
      // 檐下蓝色塑料布
      addFacePlane(rowW1, 'S', e, cx - 0.82, 2.34, 2.9, 0.5, matBlueTarp, 1, 1, 0.02).rotation.z = -0.025;
      const vent = new THREE.Mesh(new THREE.CircleGeometry(0.22, 14), matRecess);
      vent.position.set(cx, 3.72, e.z1 + 0.016); rowW1.add(vent);
      addGrime(rowW1, 'S', e, cx, 5.2, 0.85, 0.02, true);
    })();

    // 2. 乱石与黄泥混合的山墙屋（也搭着蓝布）
    const rowW2 = addGableHouse({
      ext: { x0: -28.62, x1: -23.82, z0: -15.2, z1: -9.15 }, ridge: 'z', eaveY: 2.86, ridgeY: 4.78,
      mat: matMasonryWarm, tileW: 2.5, tileH: 2.5, gableMat: matMasonryWarm, overhangSides: 0.44, overhangEnds: 0.32, mapKind: 'grey'
    });
    (function detailW2() {
      const e = { x0: -28.62, x1: -23.82, z0: -15.2, z1: -9.15 }, cx = (e.x0 + e.x1) / 2;
      addDoor(rowW2, 'S', e, cx - 1.0, 0.9, 1.92, { dark: true, frameTh: 0.09, uRep: 0.76, vRep: 0.86, step: true });
      addFacePlane(rowW2, 'S', e, cx + 0.72, 2.32, 2.55, 0.5, matBlueTarp, 1, 1, 0.022).rotation.z = 0.018;
      addWindow(rowW2, 'S', e, cx + 0.95, 1.62, 0.55, 0.66, { verticalBars: 2, frameTh: 0.07 });
      addGrime(rowW2, 'S', e, cx, 4.8, 0.85, 0.022, true);
    })();

    // 3. 黄泥墙小屋
    const rowW3 = addGableHouse({
      ext: { x0: -23.4, x1: -19.4, z0: -14.25, z1: -9.05 }, ridge: 'z', eaveY: 2.52, ridgeY: 4.16,
      mat: matPlasterOchre, tileW: 3.4, tileH: 3.4, gableMat: matPlasterOchre, overhangSides: 0.42, overhangEnds: 0.3, mapKind: 'yellow'
    });
    (function detailW3() {
      const e = { x0: -23.4, x1: -19.4, z0: -14.25, z1: -9.05 }, cx = (e.x0 + e.x1) / 2;
      addDoor(rowW3, 'S', e, cx - 0.62, 0.9, 1.92, { dark: true, frameTh: 0.09, uRep: 0.76, vRep: 0.86 });
      addWindow(rowW3, 'S', e, cx + 0.95, 1.72, 0.52, 0.64, { verticalBars: 2, frameTh: 0.07, barMat: matBeam });
      addGrime(rowW3, 'S', e, cx, 4.0, 0.8, 0.022, false);
    })();

    // 4. 烟柱正前方的矮旧仓房
    const rowW4 = addGableHouse({
      ext: { x0: -19.0, x1: -14.2, z0: -16.3, z1: -10.9 }, ridge: 'z', eaveY: 2.34, ridgeY: 3.86,
      mat: matPlasterWhite, tileW: 2.8, tileH: 2.8, gableMat: matMasonry, overhangSides: 0.4, overhangEnds: 0.3, roofMat: matRoof2, mapKind: 'white'
    });
    (function detailW4() {
      const e = { x0: -19.0, x1: -14.2, z0: -16.3, z1: -10.9 }, cx = (e.x0 + e.x1) / 2;
      addFacePlane(rowW4, 'S', e, cx, 1.05, 1.15, 2.05, matRecess, 1, 1, 0.02);
      const lin = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.13, 0.14), matBeam); lin.position.set(cx, 2.14, e.z1 + 0.06); rowW4.add(lin);
      addGrime(rowW4, 'S', e, cx, 4.8, 0.95, 0.022, true);
    })();

    // 5. 红砖山墙屋
    const rowR = addGableHouse({
      ext: { x0: -13.0, x1: -8.8, z0: -15.5, z1: -9.55 }, ridge: 'z', eaveY: 2.98, ridgeY: 5.28,
      mat: matBrickRed, tileW: 2.0, tileH: 2.0, gableMat: matBrickRed, overhangSides: 0.46, overhangEnds: 0.34, mapKind: 'red'
    });
    (function detailRowR() {
      const e = { x0: -13.0, x1: -8.8, z0: -15.5, z1: -9.55 }, cx = (e.x0 + e.x1) / 2;
      addDoor(rowR, 'S', e, cx - 0.85, 0.92, 1.98, { dark: true, frameTh: 0.1, uRep: 0.78, vRep: 0.88 });
      addWindow(rowR, 'S', e, cx + 0.75, 1.78, 0.6, 0.76, { arch: true, verticalBars: 2, frameTh: 0.075, barMat: matBeam });
      const vent = new THREE.Mesh(new THREE.CircleGeometry(0.24, 16), matRecess);
      vent.position.set(cx, 4.08, e.z1 + 0.018); rowR.add(vent);
      // 落水管
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.78, 7), matMetalDark);
      pipe.position.set(e.x1 + 0.06, 1.4, e.z1 + 0.08); pipe.castShadow = true; rowR.add(pipe);
      addGrime(rowR, 'S', e, cx, 4.2, 0.9, 0.022, true);
    })();

    // 6. 横巷东段的低矮长屋：黑瓦长脊、木柱分隔、左端被烟熏黑
    const rowL = addGableHouse({
      ext: { x0: -8.45, x1: 1.3, z0: -16.6, z1: -10.8 }, ridge: 'x', eaveY: 2.86, ridgeY: 4.58,
      mat: matBrickWarm, tileW: 2.3, tileH: 2.3, gableMat: matBrickGrey2, overhangSides: 0.56, overhangEnds: 0.36,
      rafterSides: ['-x'], rafterSpacing: 0.58, roofMat: matRoof2, mapKind: 'grey'
    });
    (function detailRowL() {
      const e = { x0: -8.45, x1: 1.3, z0: -16.6, z1: -10.8 };
      const cx = (e.x0 + e.x1) / 2;
      // 木柱与横枋
      const posts = [-8.25, -6.45, -4.55, -2.65, -0.75, 1.1];
      posts.forEach(function (x) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.62, 0.12), matBeam);
        p.position.set(x, 1.31, e.z1 + 0.045); p.castShadow = true; rowL.add(p);
      });
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(9.65, 0.16, 0.14), matBeam);
      lintel.position.set(cx, 2.6, e.z1 + 0.055); lintel.castShadow = true; rowL.add(lintel);
      // 三个门洞与一个窗
      addDoor(rowL, 'S', e, -5.5, 1.08, 1.98, { dark: true, frameTh: 0.08, uRep: 0.88, vRep: 0.88, step: false, offset: 0.03 });
      addDoor(rowL, 'S', e, -1.7, 1.02, 1.95, { dark: true, frameTh: 0.08, uRep: 0.86, vRep: 0.88, step: false, offset: 0.03 });
      addFacePlane(rowL, 'S', e, -3.55, 1.62, 1.05, 0.88, matRecess, 1, 1, 0.022);
      for (let i = -1; i <= 1; i++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 0.05), matBeam);
        bar.position.set(-3.55 + i * 0.32, 1.62, e.z1 + 0.06); rowL.add(bar);
      }
      addFacePlane(rowL, 'S', e, 0.28, 1.64, 0.9, 0.8, matRecess, 1, 1, 0.022);
      // 烟熏痕迹（径向渐变）
      const sc = document.createElement('canvas'); sc.width = 256; sc.height = 256;
      const sg = sc.getContext('2d');
      const gr = sg.createRadialGradient(128, 190, 10, 128, 140, 135);
      gr.addColorStop(0, 'rgba(10,10,10,0.95)'); gr.addColorStop(0.45, 'rgba(14,13,13,0.72)'); gr.addColorStop(0.8, 'rgba(20,18,17,0.25)'); gr.addColorStop(1, 'rgba(20,18,17,0)');
      sg.fillStyle = gr; sg.fillRect(0, 0, 256, 256);
      const scorchMat = new THREE.MeshBasicMaterial({ map: tx(sc), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
      const scorch = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.9), scorchMat);
      scorch.position.set(-6.45, 1.42, e.z1 + 0.085); scorch.renderOrder = 2; rowL.add(scorch);
      addGrime(rowL, 'S', e, cx, 9.7, 0.85, 0.022, true);
    })();

    // 7. 巷子正对面的黄泥山墙屋
    const rowYG = addGableHouse({
      ext: { x0: 1.65, x1: 7.35, z0: -17.2, z1: -10.9 }, ridge: 'z', eaveY: 3.18, ridgeY: 5.58,
      mat: matPlasterYellow, tileW: 4.0, tileH: 4.0, gableMat: matPlasterOchre, overhangSides: 0.5, overhangEnds: 0.38, roofMat: matRoof, mapKind: 'yellow'
    });
    (function detailRowYG() {
      const e = { x0: 1.65, x1: 7.35, z0: -17.2, z1: -10.9 }, cx = (e.x0 + e.x1) / 2;
      addDoor(rowYG, 'S', e, cx - 1.25, 0.95, 1.98, { dark: true, frameTh: 0.1, uRep: 0.8, vRep: 0.9 });
      addWindow(rowYG, 'S', e, cx + 1.05, 1.82, 0.62, 0.76, { verticalBars: 2, frameTh: 0.08, barMat: matBeam });
      const vent = new THREE.Mesh(new THREE.CircleGeometry(0.23, 16), matRecess);
      vent.position.set(cx, 4.2, e.z1 + 0.022); rowYG.add(vent);
      addGrime(rowYG, 'S', e, cx, 5.7, 0.95, 0.024, false);
    })();

    // 8. 更东侧的一栋乱石小屋，补齐全景
    const rowE8 = addGableHouse({
      ext: { x0: 7.75, x1: 13.6, z0: -16.4, z1: -10.6 }, ridge: 'z', eaveY: 2.72, ridgeY: 4.5,
      mat: matMasonry, tileW: 2.5, tileH: 2.5, gableMat: matMasonryWarm, overhangSides: 0.42, overhangEnds: 0.3, roofMat: matRoof2, mapKind: 'grey'
    });
    addDoor(rowE8, 'S', { x0: 7.75, x1: 13.6, z0: -16.4, z1: -10.6 }, 10.7, 0.9, 1.9, { dark: true, frameTh: 0.08, uRep: 0.76, vRep: 0.86 });
    addGrime(rowE8, 'S', { x0: 7.75, x1: 13.6, z0: -16.4, z1: -10.6 }, 10.68, 5.85, 0.8, 0.022, true);

    /* ---------------- 巷尾露出的白色小楼与远处屋影 ---------------- */
    (function addModernHouse() {
      const g = new THREE.Group();
      const e = { x0: 2.2, x1: 10.6, z0: -28.6, z1: -21.6 };
      const w = e.x1 - e.x0, d = e.z1 - e.z0, h = 8.3, cx = (e.x0 + e.x1) / 2, cz = (e.z0 + e.z1) / 2;
      ['S', 'N', 'E', 'W'].forEach(function (f) { addWall(g, f, e, h, matPlasterPale, 4.2, 4.2); });
      // 平屋顶挑檐与女儿墙
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.55, 0.24, d + 0.55), matFrameWhite);
      slab.position.set(cx, h + 0.12, cz); slab.castShadow = true; slab.receiveShadow = true; g.add(slab);
      const par = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.55, 0.2), matPlasterPale); par.position.set(cx, h + 0.5, e.z1 + 0.02); par.castShadow = true; g.add(par);
      const par2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.55, d + 0.2), matPlasterPale); par2.position.set(e.x0 + 0.02, h + 0.5, cz); par2.castShadow = true; g.add(par2);
      const par3 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.55, d + 0.2), matPlasterPale); par3.position.set(e.x1 - 0.02, h + 0.5, cz); par3.castShadow = true; g.add(par3);
      // 南立面两排窗
      [[3.6, 3.1, 1.15, 1.25], [5.9, 3.1, 1.15, 1.25], [8.3, 3.1, 1.15, 1.25], [3.6, 6.1, 1.15, 1.2], [5.9, 6.1, 1.15, 1.2], [8.3, 6.1, 1.15, 1.2]].forEach(function (p) {
        addFacePlane(g, 'S', e, p[0], p[1], p[2], p[3], matRecess, 1, 1, 0.024);
        const fr = new THREE.Mesh(new THREE.BoxGeometry(p[2] + 0.16, p[3] + 0.16, 0.06), matFrameWhite);
        fr.position.set(p[0], p[1], e.z1 + 0.014); g.add(fr);
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(p[2], p[3]), matRecess);
        glass.position.set(p[0], p[1], e.z1 + 0.052); g.add(glass);
        const mull = new THREE.Mesh(new THREE.BoxGeometry(0.055, p[3], 0.04), matFrameWhite);
        mull.position.set(p[0], p[1], e.z1 + 0.075); g.add(mull);
      });
      // 屋顶上的小楼梯间，比主屋面再高出一截
      const tE = { x0: 2.35, x1: 5.15, z0: -26.4, z1: -22.6 };
      ['S', 'N', 'E', 'W'].forEach(function (f) { addWall(g, f, tE, 9.6, matPlasterPale, 4.2, 4.2); });
      const tSlab = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.22, 4.25), matFrameWhite);
      tSlab.position.set(3.75, 9.7, -24.5); tSlab.castShadow = true; g.add(tSlab);
      addFacePlane(g, 'S', tE, 3.42, 7.7, 0.72, 0.9, matRecess, 1, 1, 0.03);
      const tRoof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 4.6), matRoof2);
      tRoof.position.set(3.75, 9.86, -24.5); tRoof.castShadow = true; g.add(tRoof);
      scene.add(g);
      mapHouses.push({ x0: e.x0, x1: e.x1, z0: e.z0, z1: e.z1, kind: 'white' });
    })();

    // 远处陪衬的屋顶，给天际线一点层次（不参与碰撞）
    const bgHouses = [
      { x0: -39.5, x1: -34.2, z0: -25.6, z1: -20.2, ridge: 'x', eave: 2.9, ridgeY: 4.8, mat: matMasonryWarm, roof: matRoof2 },
      { x0: -27.4, x1: -21.8, z0: -29.0, z1: -23.6, ridge: 'x', eave: 2.7, ridgeY: 4.4, mat: matPlasterOchre, roof: matRoof },
      { x0: -14.5, x1: -8.2, z0: -26.6, z1: -21.7, ridge: 'z', eave: 2.8, ridgeY: 4.7, mat: matBrickGrey, roof: matRoof2 },
      { x0: 12.4, x1: 18.8, z0: -23.0, z1: -17.6, ridge: 'x', eave: 3.0, ridgeY: 5.1, mat: matMasonry, roof: matRoof },
      { x0: 19.0, x1: 25.8, z0: -15.0, z1: -8.6, ridge: 'z', eave: 3.3, ridgeY: 5.9, mat: matPlasterYellow, roof: matRoof2 }
    ];
    bgHouses.forEach(function (b) {
      const ext = { x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 };
      const mat = b.mat, tw = 2.6;
      ['S', 'N', 'E', 'W'].forEach(function (f) { addWall(scene, f, ext, b.eave, mat, tw, tw); });
      if (b.ridge === 'x') {
        addGableTriangle(scene, 'E', ext, b.eave, b.ridgeY, mat, tw, tw);
        addGableTriangle(scene, 'W', ext, b.eave, b.ridgeY, mat, tw, tw);
        const roof = createRoof({ length: b.x1 - b.x0, span: b.z1 - b.z0, eaveY: b.eave, ridgeY: b.ridgeY, overhangSides: 0.5, overhangEnds: 0.35, matTop: b.roof });
        roof.rotation.y = PI / 2; roof.position.set((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2); scene.add(roof);
      } else {
        addGableTriangle(scene, 'S', ext, b.eave, b.ridgeY, mat, tw, tw);
        addGableTriangle(scene, 'N', ext, b.eave, b.ridgeY, mat, tw, tw);
        const roof = createRoof({ length: b.z1 - b.z0, span: b.x1 - b.x0, eaveY: b.eave, ridgeY: b.ridgeY, overhangSides: 0.5, overhangEnds: 0.35, matTop: b.roof });
        roof.position.set((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2); scene.add(roof);
      }
    });

    // 远景左侧的灰白小平楼（稻田照片左端的房子）
    (function addFarWestBlocks() {
      const matFar = new THREE.MeshStandardMaterial({ color: 0xbfb9a8, roughness: 0.95 });
      const matFarRoof = new THREE.MeshStandardMaterial({ color: 0x6c6f70, roughness: 0.95 });
      const blocks = [
        { x: -49.6, z: -19.0, w: 6.2, d: 7.4, h: 6.9, roof: 0x8a8f8d },
        { x: -44.6, z: -25.6, w: 5.4, d: 5.2, h: 5.4, roof: 0x77706a }
      ];
      blocks.forEach(function (b) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), matFar);
        m.position.set(b.x, b.h / 2, b.z); m.castShadow = true; m.receiveShadow = true; scene.add(m);
        const r = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.35, 0.22, b.d + 0.35), matFarRoof);
        r.position.set(b.x, b.h + 0.11, b.z); r.castShadow = true; scene.add(r);
        // 南立面的暗窗与阳台线条
        for (let fl = 0; fl < 2; fl++) {
          for (let i = -1; i <= 1; i++) {
            const win = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.15), matRecess);
            win.position.set(b.x + i * (b.w * 0.28), 2.1 + fl * 2.6, b.z + b.d / 2 + 0.02);
            scene.add(win);
          }
          const band = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.15, 0.12, 0.22), matFarRoof);
          band.position.set(b.x, 2.9 + fl * 2.6, b.z + b.d / 2 + 0.12); scene.add(band);
        }
      });
    })();

    /* ---------------- 树木 ---------------- */
    const leafGeos = [new THREE.IcosahedronGeometry(1, 1), new THREE.IcosahedronGeometry(1, 0)];
    const leafMats = [
      new THREE.MeshStandardMaterial({ color: 0x38492f, roughness: 1, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x44553a, roughness: 1, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x2f3e2b, roughness: 1, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x4e5d3c, roughness: 1, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x55603c, roughness: 1, flatShading: true })
    ];
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x43362a, roughness: 1 });

    function addTree(x, z, h, spread, seed, blobs, collide, density) {
      const r = mulberry(seed);
      const g = new THREE.Group();
      const trunkH = h * (0.42 + r() * 0.12);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.018, h * 0.036, trunkH, 7), trunkMat);
      trunk.position.y = trunkH / 2; trunk.castShadow = true; g.add(trunk);
      // 两三根斜枝
      for (let i = 0; i < 3; i++) {
        const a = r() * PI * 2, len = h * 0.32;
        const br = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.009, h * 0.018, len, 5), trunkMat);
        br.position.set(Math.cos(a) * spread * 0.22, trunkH * 0.86 + i * 0.3, Math.sin(a) * spread * 0.22);
        br.rotation.z = Math.cos(a) * 0.55; br.rotation.x = Math.sin(a) * 0.55;
        br.castShadow = true; g.add(br);
      }
      const n = blobs || (density || 6);
      for (let i = 0; i < n; i++) {
        const a = r() * PI * 2;
        const rad = Math.pow(r(), 0.65) * spread * 0.52;
        const y = trunkH + h * 0.1 + r() * h * 0.42;
        const size = (0.32 + r() * 0.24) * spread * (1 - (y - trunkH) / (h * 0.95) * 0.32);
        const geo = leafGeos[r() < 0.72 ? 0 : 1];
        const leaf = new THREE.Mesh(geo, leafMats[(r() * leafMats.length) | 0]);
        leaf.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
        leaf.scale.set(size * (0.9 + r() * 0.35), size * (0.72 + r() * 0.25), size * (0.9 + r() * 0.35));
        leaf.rotation.set(r() * 3, r() * 3, r() * 3);
        leaf.castShadow = true; leaf.receiveShadow = false;
        g.add(leaf);
      }
      // 树顶补一团
      const topSize = spread * (0.46 + r() * 0.14);
      const top = new THREE.Mesh(leafGeos[0], leafMats[(r() * leafMats.length) | 0]);
      top.position.set((r() - 0.5) * spread * 0.2, trunkH + h * 0.38, (r() - 0.5) * spread * 0.2);
      top.scale.set(topSize, topSize * 0.86, topSize);
      top.rotation.set(r() * 3, r() * 3, r() * 3);
      top.castShadow = true; g.add(top);
      g.position.set(x, 0, z);
      scene.add(g);
      if (collide) addCircleCollider(x, z, 0.48);
      return g;
    }

    // 烟柱左侧的浓密树丛（乱石屋背后）
    addTree(-40.4, -20.6, 10.8, 6.4, 301, 7);
    addTree(-37.3, -22.6, 13.2, 7.8, 302, 8);
    addTree(-34.0, -21.1, 12.4, 7.4, 303, 8);
    addTree(-31.1, -22.7, 11.0, 6.8, 304, 7);
    addTree(-37.8, -18.0, 10.2, 6.0, 305, 6);
    addTree(-41.8, -16.8, 8.6, 5.2, 306, 5);
    // 横巷尽头与稻田西侧的几棵树
    addTree(-46.6, -10.8, 9.6, 6.2, 311, 6);
    addTree(-45.1, 1.8, 8.8, 5.4, 312, 5);
    addTree(-45.6, 20.5, 9.4, 5.8, 313, 6);
    addTree(-45.2, 34.8, 8.2, 5.0, 314, 5);
    // 老巷南侧（起点身后）与远处
    addTree(6.8, 35.6, 9.5, 6.0, 321, 6);
    addTree(-8.5, 35.8, 8.8, 5.4, 322, 6);
    addTree(-17.2, 36.2, 9.2, 5.8, 323, 5);
    addTree(-27.5, 36.0, 8.6, 5.2, 324, 5);
    addTree(15.2, 33.2, 10.8, 6.8, 325, 7);
    // 烟柱右侧与后方的远景树
    addTree(11.8, -20.8, 9.2, 5.8, 331, 5);
    addTree(20.5, -20.2, 10.2, 6.4, 332, 5);
    addTree(-3.2, -30.8, 10.6, 6.6, 333, 5);
    addTree(6.5, -32.2, 11.4, 7.0, 334, 5);
    addTree(27.5, -7.2, 10.4, 6.6, 335, 5);
    addTree(-45.8, 47.0, 9.4, 6.0, 336, 5);

    /* ---------------- 田地：稻茬、芦苇、杂草（实例化） ---------------- */
    function makeBladesGeometry(blades, height, spread, width, baseCol, tipCol, seed) {
      const r = mulberry(seed);
      const pos = [], col = [], idx = [];
      let v = 0;
      for (let i = 0; i < blades; i++) {
        const a = r() * PI * 2;
        const rad = Math.pow(r(), 0.7) * spread;
        const bx = Math.cos(a) * rad, bz = Math.sin(a) * rad;
        const bh = height * (0.65 + r() * 0.5);
        const lean = (r() - 0.5) * spread * 0.9;
        const la = r() * PI * 2;
        const tx = bx + Math.cos(la) * lean, tz = bz + Math.sin(la) * lean;
        // 叶片朝向
        const yaw = r() * PI * 2;
        const px = Math.cos(yaw) * width, pz = Math.sin(yaw) * width;
        const w2x = px * 0.5, w2z = pz * 0.5;
        const tw = 0.35;
        // 底边两点、顶边两点
        pos.push(bx - w2x, 0, bz - w2z, bx + w2x, 0, bz + w2z, tx + w2x * tw, bh, tz + w2z * tw, tx - w2x * tw, bh, tz - w2z * tw);
        col.push(baseCol[0], baseCol[1], baseCol[2], baseCol[0], baseCol[1], baseCol[2], tipCol[0], tipCol[1], tipCol[2], tipCol[0], tipCol[1], tipCol[2]);
        idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
        v += 4;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    }
    const vegMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

    (function addStubble() {
      const geo = makeBladesGeometry(7, 0.36, 0.075, 0.024, [0.40, 0.29, 0.14], [0.84, 0.64, 0.34], 701);
      const positions = [];
      const rowsX = [];
      for (let x = -39.4; x <= -9.3; x += 2.0) rowsX.push(x);
      rowsX.forEach(function (rx) {
        [-0.33, 0.33].forEach(function (off, oi) {
          for (let z = -1.75; z <= 37.4; z += 0.5) {
            const r1 = (Math.sin((rx + off) * 12.9898 + z * 78.233) * 43758.5453) % 1;
            const rv = Math.abs(r1);
            if (rv < 0.10) continue;
            // 让靠近田埂的一排疏密有变化，不显得机械
            if (z < 0.2 && rv < 0.35) continue;
            positions.push({
              x: rx + off + (rv - 0.5) * 0.34,
              z: z + (Math.sin(z * 3.7 + oi * 2.1 + rx) * 0.5) * 0.34,
              s: 0.72 + rv * 0.58,
              rot: rv * 6.283,
              c: 0.82 + ((rv * 97) % 1) * 0.25,
              hue: ((rv * 53) % 1)
            });
          }
        });
      });
      const mesh = new THREE.InstancedMesh(geo, vegMat, positions.length);
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();
      positions.forEach(function (p, i) {
        dummy.position.set(p.x, 0.0, p.z);
        dummy.rotation.y = p.rot;
        dummy.scale.set(0.86 + p.s * 0.24, p.s, 0.86 + p.s * 0.24);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (p.hue < 0.45) color.setRGB(0.92 * p.c, 0.74 * p.c, 0.44 * p.c);
        else if (p.hue < 0.78) color.setRGB(0.80 * p.c, 0.62 * p.c, 0.36 * p.c);
        else color.setRGB(0.64 * p.c, 0.6 * p.c, 0.36 * p.c);
        mesh.setColorAt(i, color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
    })();

    // 高秆芦苇 / 荒草：水渠两岸、篱笆根、田块边角
    (function addReeds() {
      const geo = makeBladesGeometry(9, 1.2, 0.3, 0.045, [0.26, 0.25, 0.16], [0.68, 0.58, 0.36], 711);
      const items = [];
      // 西岸一长溜
      for (let z = -3.2; z <= 38.4; z += 0.28) {
        const n = 2 + ((Math.sin(z * 13.3) + 1) * 1.0 | 0);
        for (let k = 0; k < n; k++) {
          const t = (z * 7.1 + k * 2.3) % 1;
          items.push({
            x: -40.12 - ((z * 3.3 + k * 1.7) % 1) * 0.36, z: z + (k - 0.5) * 0.22,
            s: 0.6 + ((z * 5.7 + k * 3.1) % 1) * 0.7, rot: z * 2.1 + k
          });
        }
      }
      // 水渠西岸（远岸）一长溜
      for (let z = -3.4; z <= 39.2; z += 0.45) {
        const cx = -43.05 - ((z * 1.7) % 1) * 0.38;
        items.push({ x: cx, z: z, s: 0.62 + ((z * 2.9) % 1) * 0.62, rot: z });
        if (Math.sin(z * 4.3) > 0.1) items.push({ x: cx - 0.3, z: z + 0.25, s: 0.5 + ((z * 3.1) % 1) * 0.55, rot: z * 1.3 });
      }
      // 南侧木篱笆脚下
      for (let x = -40.0; x <= 9.6; x += 0.32) {
        if (x > -3.0 && x < 3.5 && Math.sin(x * 2.3) > 0.2) continue;
        items.push({ x: x + ((x * 3.3) % 1 - 0.5) * 0.25, z: 31.55 + ((x * 7.3) % 1) * 0.55, s: 0.42 + ((x * 5.1) % 1) * 0.5, rot: x });
        if (Math.sin(x * 1.9) > 0.35) items.push({ x: x + 0.18, z: 32.5 + ((x * 2.1) % 1) * 0.4, s: 0.7 + ((x * 4.7) % 1) * 0.5, rot: x * 2 });
      }
      // 田块西北角、树根旁
      for (let i = 0; i < 36; i++) {
        const t = i * 1.77;
        items.push({ x: -40.05 + (t % 1) * 0.45, z: -2.9 - (t % 2) * 0.2, s: 0.6 + ((t * 3.1) % 1) * 0.55, rot: t });
      }
      const mesh = new THREE.InstancedMesh(geo, vegMat, items.length);
      const dummy = new THREE.Object3D(); const color = new THREE.Color();
      items.forEach(function (p, i) {
        dummy.position.set(p.x, 0.0, p.z); dummy.rotation.y = p.rot; dummy.scale.set(0.85 + p.s * 0.2, p.s, 0.85 + p.s * 0.2);
        dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
        const warm = 0.86 + ((i * 0.37) % 1) * 0.2;
        color.setRGB(warm, warm * 0.97, warm * 0.85); mesh.setColorAt(i, color);
      });
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.frustumCulled = false; scene.add(mesh);
    })();

    // 矮绿草：墙根、路缘、篱笆边
    (function addWeeds() {
      const geo = makeBladesGeometry(5, 0.34, 0.16, 0.036, [0.13, 0.19, 0.09], [0.36, 0.45, 0.21], 721);
      const items = [];
      // 左侧屋墙根
      for (let z = -3.3; z <= 32; z += 0.24) {
        if (z > 14.6 && z < 20.2 && Math.sin(z * 4.1) < 0.75) continue; // 门口留空
        const wx = z < 5.2 ? -3.42 : (z < 14.9 ? -3.32 : (z < 19.6 ? -3.22 : -3.22));
        items.push({ x: wx + 0.06 + (Math.sin(z * 3.3) * 0.5 + 0.5) * 0.14, z: z, s: 0.42 + ((z * 2.3) % 1) * 0.55, rot: z * 3 });
      }
      // 右侧黄墙根，贴着路东缘
      for (let z = -2.9; z <= 29.1; z += 0.21) {
        const re = lerpPolyline(LAYOUT.roadRight, z);
        if (re > 9.62) continue;
        const t = (Math.sin(z * 5.3) * 0.5 + 0.5);
        if (z > 17.0 && z < 20.6 && Math.sin(z * 9.1) < 0.55) continue; // 门口附近留空
        items.push({ x: re + 0.07 + t * Math.max(0.05, 9.54 - re), z: z, s: 0.34 + t * 0.5, rot: z * 2 });
      }
      // 老巷路缘和墙脚零星
      for (let z = 0; z < 33; z += 0.55) {
        if (Math.sin(z * 4.7) > 0.25) items.push({ x: -3.2 + Math.abs(Math.sin(z * 3.3)) * 0.22, z: z + 0.2, s: 0.32 + ((z * 1.9) % 1) * 0.4, rot: z });
        if (Math.sin(z * 3.1 + 1.2) > 0.3) {
          const cx = lerpPolyline(LAYOUT.curb, z);
          items.push({ x: cx - 0.2, z: z + 0.3, s: 0.28 + ((z * 2.7) % 1) * 0.32, rot: z * 2 });
        }
      }
      // 田埂一带
      for (let x = -40.0; x <= -3.8; x += 0.38) {
        const t = (Math.sin(x * 2.77) * 0.5 + 0.5);
        items.push({ x: x, z: -2.82 + t * 0.35, s: 0.42 + ((x * 3.7) % 1) * 0.45, rot: x });
        if (t > 0.4) items.push({ x: x + 0.17, z: -2.32 + (t - 0.4) * 0.4, s: 0.35 + t * 0.35, rot: x * 3 });
      }
      // 田块西南角
      for (let i = 0; i < 40; i++) {
        const t = i * 2.31;
        items.push({ x: -39.95 + (t % 1) * 0.5, z: 3 + (t * 7.1) % 28, s: 0.36 + ((t * 1.7) % 1) * 0.4, rot: t });
      }
      const mesh = new THREE.InstancedMesh(geo, vegMat, items.length);
      const dummy = new THREE.Object3D(); const color = new THREE.Color();
      items.forEach(function (p, i) {
        dummy.position.set(p.x, 0.01, p.z); dummy.rotation.y = p.rot; dummy.scale.set(0.9 + p.s * 0.22, p.s, 0.9 + p.s * 0.22);
        dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
        const v = 0.82 + ((i * 0.29) % 1) * 0.28;
        color.setRGB(v * (0.92 + ((i * 0.13) % 1) * 0.12), v, v * 0.88); mesh.setColorAt(i, color);
      });
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.frustumCulled = false; scene.add(mesh);
    })();

    /* ---------------- 田埂与巷口的木篱笆（清晰、自然的边界） ---------------- */
    function addFenceAlongX(x0, x1, z, height, rails, mat, seed) {
      const r = mulberry(seed);
      const g = new THREE.Group();
      const len = x1 - x0;
      const n = Math.max(1, Math.round(len / 2.25));
      const step = len / n;
      for (let i = 0; i <= n; i++) {
        const x = x0 + i * step;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, height + 0.16, 0.14), mat);
        post.position.set(x, (height + 0.16) / 2, z + (r() - 0.5) * 0.06);
        post.rotation.z = (r() - 0.5) * 0.045; post.castShadow = true; post.receiveShadow = true;
        g.add(post);
        if (i < n) {
          for (let k = 0; k < rails; k++) {
            const y = 0.38 + k * ((height - 0.52) / Math.max(1, rails - 1));
            const rail = new THREE.Mesh(new THREE.BoxGeometry(step - 0.08, 0.075, 0.065), mat);
            rail.position.set(x + step / 2, y + (r() - 0.5) * 0.05, z + 0.075 + (r() - 0.5) * 0.03);
            rail.rotation.z = (r() - 0.5) * 0.035; rail.castShadow = true; g.add(rail);
          }
        }
      }
      scene.add(g); return g;
    }
    function addFenceAlongZ(x, z0, z1, height, rails, mat, seed) {
      const r = mulberry(seed);
      const g = new THREE.Group();
      const n = 3;
      const step = (z1 - z0) / n;
      for (let i = 0; i <= n; i++) {
        const z = z0 + i * step;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, height + 0.18, 0.14), mat);
        post.position.set(x + (r() - 0.5) * 0.04, (height + 0.18) / 2, z);
        post.rotation.z = (r() - 0.5) * 0.04; post.castShadow = true; g.add(post);
        if (i < n) {
          for (let k = 0; k < rails; k++) {
            const y = 0.35 + k * ((height - 0.46) / Math.max(1, rails - 1));
            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, Math.abs(step) - 0.08), mat);
            rail.position.set(x + (r() - 0.5) * 0.04, y + (r() - 0.5) * 0.04, z + step / 2);
            rail.rotation.x = (r() - 0.5) * 0.03; rail.castShadow = true; g.add(rail);
          }
        }
      }
      scene.add(g); return g;
    }
    // 起点身后的竹木篱笆，横贯田块与老巷南端
    addFenceAlongX(-40.2, 9.75, 32.15, 1.16, 2, matFence, 801);
    // 横巷最西端的木栅栏门
    addFenceAlongZ(-39.72, -9.25, -3.15, 1.22, 3, matFenceDark, 802);

    /* ---------------- 门口碎石堆（对应老巷照片左下角） ---------------- */
    (function addRubble() {
      const cx = -2.06, cz = 21.02, R = 0.98;
      const r = mulberry(901);
      const geos = [new THREE.DodecahedronGeometry(0.5, 0), new THREE.DodecahedronGeometry(0.5, 1), new THREE.IcosahedronGeometry(0.5, 0)];
      const mats = [matRock1, matRock2, matRock3, matRock4, matRock5, matRock1, matRock5];
      const g = new THREE.Group();
      for (let i = 0; i < 56; i++) {
        const a = r() * PI * 2, rad = Math.sqrt(r()) * R;
        const size = 0.24 + r() * 0.36 + (1 - rad / R) * 0.08;
        const x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad * 0.95;
        const baseY = 0.04 + Math.pow(1 - rad / R, 1.45) * 0.43;
        const rock = new THREE.Mesh(geos[(r() * geos.length) | 0], mats[(r() * mats.length) | 0]);
        rock.scale.set(size * (0.85 + r() * 0.45), size * (0.55 + r() * 0.4), size * (0.82 + r() * 0.45));
        rock.position.set(x, baseY + size * 0.16, z);
        rock.rotation.set(r() * 3, r() * 3, r() * 3);
        rock.castShadow = true; rock.receiveShadow = true;
        g.add(rock);
      }
      // 几块碎红砖与瓦片
      for (let i = 0; i < 12; i++) {
        const a = r() * PI * 2, rad = R * (0.6 + r() * 0.55);
        const br = new THREE.Mesh(new THREE.BoxGeometry(0.2 + r() * 0.1, 0.075, 0.09 + r() * 0.04), i % 3 === 0 ? matRock3 : matBrickDebris);
        br.position.set(cx + Math.cos(a) * rad, 0.07 + r() * 0.18, cz + Math.sin(a) * rad * 0.9);
        br.rotation.set(r(), r() * 3, r() * 1.2);
        br.castShadow = true; g.add(br);
      }
      scene.add(g);
      addCircleCollider(cx, cz, 0.98);
      mapHouses.push({ x0: cx - 0.95, x1: cx + 0.95, z0: cz - 0.9, z1: cz + 0.9, kind: 'rubble' });
    })();

    /* ---------------- 靠墙的老自行车 ---------------- */
    (function addBicycle() {
      const outer = new THREE.Group();
      const bike = new THREE.Group();
      function tube(a, b, radius, mat, seg) {
        const A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]);
        const dir = new THREE.Vector3().subVectors(B, A), len = dir.length();
        const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, seg || 6), mat);
        m.position.copy(A).addScaledVector(dir, 0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        m.castShadow = true; return m;
      }
      const wheelG = new THREE.TorusGeometry(0.325, 0.028, 6, 22);
      [-0.5, 0.5].forEach(function (x) {
        const w = new THREE.Mesh(wheelG, matTire);
        w.position.set(x, 0.345, 0); w.castShadow = true; bike.add(w);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.292, 0.012, 5, 22), matMetal);
        rim.position.set(x, 0.345, 0); bike.add(rim);
        // 辐条
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * PI;
          const dx = Math.cos(a) * 0.29, dy = Math.sin(a) * 0.29;
          bike.add(tube([x - dx, 0.345 - dy, 0], [x + dx, 0.345 + dy, 0], 0.005, matMetal, 4));
        }
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.09, 8), matMetalDark);
        hub.rotation.x = PI / 2; hub.position.set(x, 0.345, 0); bike.add(hub);
      });
      // 车架
      const R = [-0.5, 0.345, 0], F = [0.5, 0.345, 0], C = [-0.08, 0.36, 0], S = [-0.22, 0.99, 0], H = [0.33, 1.04, 0], HB = [0.38, 0.67, 0];
      bike.add(tube(R, C, 0.024, matBikeFrame));
      bike.add(tube(C, S, 0.026, matBikeFrame));
      bike.add(tube(R, S, 0.022, matBikeFrame));
      bike.add(tube(S, H, 0.028, matBikeFrame));
      bike.add(tube(C, HB, 0.028, matBikeFrame));
      bike.add(tube(HB, F, 0.026, matBikeFrame));
      bike.add(tube(H, HB, 0.03, matBikeFrame));
      // 把立与车把
      bike.add(tube(H, [0.33, 1.12, 0], 0.022, matMetal));
      bike.add(tube([0.33, 1.12, -0.23], [0.33, 1.12, 0.23], 0.02, matMetal));
      [-0.23, 0.23].forEach(function (z) {
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.1, 7), matTire);
        grip.rotation.x = PI / 2; grip.position.set(0.33, 1.12, z); bike.add(grip);
      });
      // 车座
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.065, 0.15), matTire);
      seat.position.set(-0.24, 1.035, 0); seat.rotation.z = 0.04; seat.castShadow = true; bike.add(seat);
      // 后衣架
      bike.add(tube([-0.28, 0.74, -0.1], [-0.78, 0.74, -0.1], 0.012, matMetalDark));
      bike.add(tube([-0.28, 0.74, 0.1], [-0.78, 0.74, 0.1], 0.012, matMetalDark));
      bike.add(tube([-0.62, 0.74, -0.1], [-0.72, 0.4, 0], 0.011, matMetalDark));
      bike.add(tube([-0.62, 0.74, 0.1], [-0.72, 0.4, 0], 0.011, matMetalDark));
      // 车链盘与脚蹬
      const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 12), matMetalDark);
      crank.rotation.x = PI / 2; crank.position.set(-0.08, 0.36, 0.07); bike.add(crank);
      bike.add(tube([-0.08, 0.36, 0.11], [-0.08, 0.2, 0.13], 0.014, matMetalDark));
      bike.add(tube([-0.08, 0.36, -0.11], [-0.08, 0.52, -0.13], 0.014, matMetalDark));
      const pedal1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.08), matTire); pedal1.position.set(-0.08, 0.2, 0.16); bike.add(pedal1);
      // 挡泥板（后）
      const guard = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.022, 4, 14, PI * 0.95), matBikeFrame);
      guard.position.set(-0.5, 0.345, 0); guard.rotation.z = 0.08; bike.add(guard);
      bike.rotation.x = -0.15; // 向墙一侧微倾
      outer.add(bike);
      outer.position.set(-2.73, 0, 7.15);
      outer.rotation.y = PI / 2 + 0.1;
      scene.add(outer);
      addBoxCollider(-3.32, -2.12, 6.45, 7.85);
      mapHouses.push({ x0: -3.2, x1: -2.25, z0: 6.55, z1: 7.75, kind: 'bike' });
    })();

    /* ---------------- 消防员、水带与器材 ---------------- */
    function makePerson(cfg) {
      const g = new THREE.Group();
      const coat = new THREE.MeshStandardMaterial({ color: cfg.coat, roughness: 0.84 });
      const pants = new THREE.MeshStandardMaterial({ color: cfg.pants || 0x272c34, roughness: 0.9 });
      const helmet = new THREE.MeshStandardMaterial({ color: cfg.helmet, roughness: 0.42, metalness: 0.06 });
      const skin = new THREE.MeshStandardMaterial({ color: cfg.skin || 0xb98868, roughness: 0.88 });
      const boot = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.9 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x1f2328, roughness: 0.82 });
      const hiVis = new THREE.MeshStandardMaterial({ color: 0xc8d03c, roughness: 0.72, emissive: 0x24260a, emissiveIntensity: 0.4 });
      const flapMat = new THREE.MeshStandardMaterial({ color: cfg.helmet, roughness: 0.5, side: THREE.DoubleSide });

      // 裤腿与消防靴
      [-0.108, 0.108].forEach(function (x, idx) {
        const zoff = idx === 0 ? 0.035 : -0.035;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.098, 0.8, 8), pants);
        leg.position.set(x, 0.49, zoff); leg.castShadow = true; g.add(leg);
        const legBand = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.092, 0.05, 8, 1, true), matReflective);
        legBand.position.set(x, 0.3, zoff); legBand.scale.setScalar(1.02); g.add(legBand);
        const bt = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.15, 0.29), boot);
        bt.position.set(x, 0.075, zoff + 0.045); bt.castShadow = true; g.add(bt);
      });

      // 上衣：下摆略宽的战斗服
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.238, 0.64, 12), coat);
      torso.position.y = 1.2; torso.castShadow = true; g.add(torso);
      const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.228, 12, 8), coat);
      shoulders.position.y = 1.5; shoulders.scale.set(1.1, 0.46, 0.84); shoulders.castShadow = true; g.add(shoulders);
      // 下摆罩住裤腰
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.238, 0.252, 0.16, 12, 1, true), coat);
      skirt.position.y = 0.87; g.add(skirt);

      // 反光条：银灰 + 荧光黄绿相间，绕胸一周
      function band(y, h, radius, mat) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.002, radius + 0.008, h, 14, 1, true), mat);
        b.position.y = y; g.add(b); return b;
      }
      band(1.385, 0.045, 0.213, matReflective);
      band(1.32, 0.06, 0.217, hiVis);
      band(1.07, 0.045, 0.231, matReflective);
      band(1.005, 0.06, 0.235, hiVis);

      // 脖颈、头部
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.078, 0.11, 8), skin); neck.position.y = 1.565; g.add(neck);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.128, 12, 10), skin);
      head.position.set(0, 1.665, 0.012); head.scale.set(0.94, 1.08, 0.98); head.castShadow = true; g.add(head);
      // 护目镜与口罩（所有队员都戴）
      const gog = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.05, 0.075), dark);
      gog.position.set(0, 1.695, 0.1); g.add(gog);
      const gogL = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.034, 0.02), new THREE.MeshStandardMaterial({ color: 0x39434c, roughness: 0.25, metalness: 0.5 }));
      gogL.position.set(-0.048, 1.695, 0.138); g.add(gogL);
      const gogR = gogL.clone(); gogR.position.x = 0.048; g.add(gogR);
      const mask = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.085, 8), dark);
      mask.position.set(0, 1.622, 0.095); mask.rotation.x = 0.25; g.add(mask);
      if (cfg.tank) {
        // 空气呼吸器的面罩导管
        const hose = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 6), dark);
        hose.position.set(0.075, 1.6, 0.075); hose.rotation.z = -0.5; hose.rotation.x = 0.6; g.add(hose);
      }

      // 头盔：帽箍 + 帽顶 + 后披肩
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.03, 14), helmet);
      brim.position.set(0, 1.752, 0.018); brim.scale.set(0.98, 1, 1.1); brim.castShadow = true; g.add(brim);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.166, 12, 7, 0, PI * 2, 0, PI / 2), helmet);
      dome.position.set(0, 1.762, 0.004); dome.scale.set(0.98, 0.96, 1.06); dome.castShadow = true; g.add(dome);
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.032, 0.33), helmet);
      ridge.position.set(0, 1.905, 0.004); g.add(ridge);
      const flap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.248, 0.13, 10, 1, true, Math.PI * 0.58, Math.PI * 0.84), flapMat);
      flap.position.set(0, 1.69, 0.012); flap.castShadow = true; g.add(flap);

      // 双臂：自然下垂并略向前屈，可分别指定肩、肘角度
      const armPoses = cfg.arms || [[-0.32, -0.5], [-0.24, -0.42]];
      [-1, 1].forEach(function (side, idx) {
        const arm = new THREE.Group();
        arm.position.set(side * 0.252, 1.455, 0);
        arm.rotation.x = armPoses[idx][0];
        arm.rotation.z = side * (cfg.armOut !== undefined ? cfg.armOut : 0.13);
        const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.074, 0.32, 8), coat);
        upper.position.y = -0.16; upper.castShadow = true; arm.add(upper);
        const uBand = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.071, 0.042, 8, 1, true), matReflective);
        uBand.position.y = -0.24; arm.add(uBand);
        const fore = new THREE.Group();
        fore.position.y = -0.31; fore.rotation.x = armPoses[idx][1];
        const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.3, 8), coat);
        lower.position.y = -0.15; lower.castShadow = true; fore.add(lower);
        const fBand = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.06, 0.045, 8, 1, true), hiVis);
        fBand.position.y = -0.21; fore.add(fBand);
        const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.03, 8), dark);
        cuff.position.y = -0.295; fore.add(cuff);
        const hand = new THREE.Mesh(new THREE.SphereGeometry(0.058, 8, 6), dark);
        hand.position.y = -0.335; hand.scale.set(0.9, 1.05, 0.82); fore.add(hand);
        arm.add(fore); g.add(arm);
      });

      // 空气呼吸器
      if (cfg.tank) {
        const tankMat = new THREE.MeshStandardMaterial({ color: 0x9aa1a3, roughness: 0.38, metalness: 0.55 });
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.44, 12), tankMat);
        tank.position.set(0, 1.24, -0.255); tank.castShadow = true; g.add(tank);
        const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.085, 6), matMetalDark);
        valve.position.set(0, 1.49, -0.255); g.add(valve);
        const valve2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.035), matMetalDark);
        valve2.position.set(0.03, 1.525, -0.255); g.add(valve2);
        [-0.1, 0.1].forEach(function (sx) {
          const strap = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 0.03), dark);
          strap.position.set(sx, 1.36, 0.155); strap.rotation.x = -0.22; g.add(strap);
          const strapTop = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.3), dark);
          strapTop.position.set(sx, 1.535, -0.02); g.add(strapTop);
        });
      }

      g.scale.setScalar((cfg.scale || 1) * 0.96);
      g.position.set(cfg.x, 0, cfg.z);
      g.rotation.y = cfg.rotY || 0;
      scene.add(g);
      addCircleCollider(cfg.x, cfg.z, 0.34);
      return g;
    }

    // 横巷里的消防班组：深色战斗服 + 银灰/荧光反光条，头盔分黄、橙、蓝
    const crew = [
      { x: -8.95, z: -6.35, rotY: 0.72, coat: 0x333941, pants: 0x262b33, helmet: 0xdfb02c, arms: [[-0.92, -0.48], [-0.72, -0.56]], tank: true },
      { x: -17.42, z: -6.35, rotY: 0.4, coat: 0xd2691f, pants: 0x272c34, helmet: 0x2c6ca8, arms: [[-0.82, -0.55], [-0.66, -0.6]], tank: true },
      { x: -16.6, z: -6.5, rotY: 0.56, coat: 0x353b44, pants: 0x242931, helmet: 0xdfb02c, arms: [[-0.5, -0.52], [-0.22, -0.42]], tank: false, scale: 0.98 },
      { x: -15.82, z: -6.72, rotY: 0.34, coat: 0x3d434a, pants: 0x23282f, helmet: 0xc64a2a, arms: [[-0.86, -0.5], [-0.7, -0.58]], tank: true, scale: 1.02 },
      { x: -15.0, z: -6.42, rotY: 0.46, coat: 0xc6cf3b, pants: 0x2a2f37, helmet: 0x2c6ca8, arms: [[-0.88, -0.62], [-0.3, -0.45]], tank: false, scale: 0.94 }
    ];
    crew.forEach(makePerson);

    // 红色消防水带，贴着横巷地面蜿蜒
    (function addHose() {
      const paths = [
        [[-8.25, 0.065, -6.1], [-9.5, 0.065, -5.85], [-11.6, 0.06, -5.2], [-13.8, 0.065, -4.95], [-16.0, 0.06, -5.52], [-19.2, 0.06, -4.95], [-22.6, 0.06, -4.25], [-25.2, 0.06, -4.7]],
        [[-25.2, 0.06, -4.7], [-28.0, 0.06, -4.3], [-31.2, 0.06, -4.9]]
      ];
      paths.forEach(function (pts, idx) {
        const curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, idx === 0 ? 0.052 : 0.046, 6, false), matHose);
        tube.castShadow = true; tube.receiveShadow = true; scene.add(tube);
      });
      // 黄色分水带
      const curve2 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-19.2, 0.065, -4.95), new THREE.Vector3(-20.3, 0.065, -5.8), new THREE.Vector3(-21.9, 0.065, -6.5),
        new THREE.Vector3(-24.0, 0.065, -6.8), new THREE.Vector3(-26.2, 0.065, -6.2)
      ]);
      const hose2 = new THREE.Mesh(new THREE.TubeGeometry(curve2, 40, 0.042, 6, false), new THREE.MeshStandardMaterial({ color: 0xc7a13a, roughness: 0.6 }));
      hose2.castShadow = true; scene.add(hose2);
    })();

    // 水带旁的器材：灭火器、蓝色保温箱、水桶
    (function addGear() {
      const redMat = new THREE.MeshStandardMaterial({ color: 0xb4382e, roughness: 0.45, metalness: 0.3 });
      [-18.35, -18.0].forEach(function (x, i) {
        const ext = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.52, 10), redMat);
        ext.position.set(x, 0.27, -5.55 - i * 0.08); ext.castShadow = true; scene.add(ext);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.1, 8), matMetalDark);
        cap.position.set(x, 0.57, -5.55 - i * 0.08); scene.add(cap);
      });
      addBoxCollider(-18.55, -17.8, -5.85, -5.35);
      const cooler = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.34, 0.38), new THREE.MeshStandardMaterial({ color: 0x2b6ea6, roughness: 0.55 }));
      cooler.position.set(-14.2, 0.19, -5.52); cooler.rotation.y = 0.2; cooler.castShadow = true; scene.add(cooler);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.42), new THREE.MeshStandardMaterial({ color: 0xcbcdc9, roughness: 0.6 }));
      lid.position.set(-14.2, 0.39, -5.52); lid.rotation.y = 0.2; scene.add(lid);
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.28, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xcf4a2f, roughness: 0.6, side: THREE.DoubleSide }));
      bucket.position.set(-13.6, 0.15, -6.42); bucket.castShadow = true; scene.add(bucket);
    })();

    /* ---------------- 电线杆与电线 ---------------- */
    (function addPowerLines() {
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x7b766c, roughness: 0.95 });
      const wireMat = new THREE.LineBasicMaterial({ color: 0x2f302f, transparent: true, opacity: 0.82 });
      const polePts = [[-43.6, -8.8], [-43.6, 22.6], [-43.65, 54.5]];
      const tops = [];
      polePts.forEach(function (p, idx) {
        const g = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.19, 8.2, 7), poleMat);
        pole.position.y = 4.1; pole.castShadow = true; g.add(pole);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.11, 0.12), matBeamGrey);
        arm.position.y = 7.35; arm.castShadow = true; g.add(arm);
        const arm2 = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.09, 0.1), matBeamGrey);
        arm2.position.y = 6.85; g.add(arm2);
        const insMat = new THREE.MeshStandardMaterial({ color: 0xd6d5cc, roughness: 0.4 });
        [-0.82, 0, 0.82].forEach(function (dx) {
          const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.15, 6), insMat);
          ins.position.set(dx, 7.48, 0); g.add(ins);
        });
        g.position.set(p[0], 0, p[1]); scene.add(g);
        tops.push([-0.82, 0, 0.82].map(function (dx) { return new THREE.Vector3(p[0] + dx, 7.55, p[1]); }));
      });
      function wire(a, b, sag) {
        const pts = [];
        for (let i = 0; i <= 24; i++) {
          const t = i / 24;
          const p = new THREE.Vector3().lerpVectors(a, b, t);
          p.y -= Math.sin(t * PI) * sag;
          pts.push(p);
        }
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat);
        scene.add(line);
      }
      for (let k = 0; k < 3; k++) {
        wire(tops[0][k], tops[1][k], 0.95);
        wire(tops[1][k], tops[2][k], 1.15);
      }
    })();

    /* ---------------- 浓烟、火光与余烬 ---------------- */
    const smokeGroup = new THREE.Group();
    scene.add(smokeGroup);
    const smokeTextures = smokeCanvases.map(function (cv) {
      const t = new THREE.CanvasTexture(cv);
      t.encoding = THREE.sRGBEncoding; t.anisotropy = Math.min(4, maxAniso); t.needsUpdate = true;
      return t;
    });
    const glowTex = new THREE.CanvasTexture(glowCanvas);
    glowTex.encoding = THREE.sRGBEncoding; glowTex.needsUpdate = true;

    // 烟柱：细长的柱身 + 顶部急剧外扩的“花椰菜”云冠，整体略向右倾
    const PLUME = { x: -12.2, y: 2.0, z: -22.8, H: 32.5, drift: 8.2, zDrift: -3.0, r0: 1.9, rGrow: 7.0, rHead: 10.2, sway: 1.45 };
    function plumeAt(t, jx, jy, jz) {
      // 归一化 t∈[0,1]，返回烟柱中心线与半径
      const tt = clamp(t, 0, 1.05);
      const ttM = Math.min(tt, 1);
      const cx = PLUME.x + PLUME.drift * Math.pow(ttM, 1.72) + Math.sin(ttM * 4.8 + 0.6) * PLUME.sway * ttM;
      const cy = PLUME.y + PLUME.H * Math.pow(ttM, 0.94);
      const cz = PLUME.z + PLUME.zDrift * ttM;
      const hs = smoothstep(0.56, 1.0, ttM);
      const rad = PLUME.r0 + PLUME.rGrow * Math.pow(ttM, 0.9) + PLUME.rHead * hs * hs;
      return { x: cx + (jx || 0) * rad, y: cy + (jy || 0) * rad * 0.5, z: cz + (jz || 0) * rad * 0.55, rad: rad };
    }
    function plumeColor(t, rnd) {
      // 下段是被烟尘压住的深灰褐，中段暖灰，顶段被暮光打成亮米白
      const tt = clamp(t, 0, 1);
      const low = [0.26, 0.25, 0.26], mid = [0.58, 0.57, 0.56], high = [0.95, 0.92, 0.86];
      let c;
      if (tt < 0.46) c = [lerp(low[0], mid[0], tt / 0.46), lerp(low[1], mid[1], tt / 0.46), lerp(low[2], mid[2], tt / 0.46)];
      else { const k = Math.pow((tt - 0.46) / 0.54, 1.1); c = [lerp(mid[0], high[0], k), lerp(mid[1], high[1], k), lerp(mid[2], high[2], k)]; }
      const v = 0.93 + rnd() * 0.11;
      return new THREE.Color(c[0] * v, c[1] * v, c[2] * v * 0.985);
    }
    function makeSmokeSprite(texIndex, color, opacity, size, x, y, z, rot) {
      const mat = new THREE.SpriteMaterial({
        map: smokeTextures[texIndex % smokeTextures.length], color: color, transparent: true,
        opacity: opacity, depthWrite: false, depthTest: true, fog: false, rotation: rot || 0
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(x, y, z); sp.scale.set(size, size * (0.86 + 0.22 * rand()), 1);
      sp.renderOrder = 3;
      smokeGroup.add(sp);
      return sp;
    }

    const smokeColumn = [];
    (function buildSmokeColumn() {
      const r = mulberry(1201);
      // 柱体主体：分层布置，上大下小，形成蘑菇状烟云
      const N = isMobile ? 42 : 60;
      for (let i = 0; i < N; i++) {
        const t = Math.pow((i + 0.5) / N, 0.9);
        const ang = r() * PI * 2, rr = Math.sqrt(r()) * 0.7;
        const jx = Math.cos(ang) * rr, jy = (r() - 0.5) * 0.62, jz = (r() - 0.5) * 0.6;
        const p = plumeAt(t, jx, jy, jz);
        const col = plumeColor(t, r);
        // 左侧受暮光更亮；右侧与底部压在阴影里
        const sideLit = clamp(1 - jx * 0.26 + jy * 0.16, 0.62, 1.28);
        col.multiplyScalar(sideLit);
        const size = p.rad * (1.02 + r() * 0.42);
        const op = (0.72 + r() * 0.2) * (t < 0.04 ? 0.85 : 1.0);
        const sp = makeSmokeSprite(i + ((r() * 3) | 0), col, op, size, p.x, p.y, p.z, r() * PI * 2);
        sp.userData = { baseX: p.x, baseY: p.y, baseZ: p.z, phase: r() * 6.28, amp: 0.32 + r() * 0.7, rotSpeed: (r() - 0.5) * 0.018, baseScale: size, baseOp: op };
        smokeColumn.push(sp);
      }
      // 烟柱顶部的“花椰菜”云冠：多层团块向四周鼓出
      for (let i = 0; i < (isMobile ? 12 : 17); i++) {
        const t = 0.86 + r() * 0.15;
        const ang = r() * PI * 2, rr = Math.sqrt(r()) * 0.84;
        const jx = Math.cos(ang) * rr, jy = Math.sin(ang) * rr * 0.44 + 0.06, jz = (r() - 0.5) * 0.4;
        const p = plumeAt(t, jx, jy, jz);
        const col = plumeColor(0.95, r);
        col.multiplyScalar(clamp(1 - jx * 0.24 + jy * 0.2, 0.62, 1.2));
        const size = p.rad * (0.88 + r() * 0.3);
        const op = 0.78 + r() * 0.16;
        const sp = makeSmokeSprite(i + 1, col, op, size, p.x, p.y, p.z, r() * PI * 2);
        sp.userData = { baseX: sp.position.x, baseY: sp.position.y, baseZ: sp.position.z, phase: r() * 6.28, amp: 0.42 + r() * 0.6, rotSpeed: (r() - 0.5) * 0.016, baseScale: size, baseOp: op };
        smokeColumn.push(sp);
      }
      // 柱根浓烟（偏深，压在屋脊后面）
      for (let i = 0; i < (isMobile ? 8 : 10); i++) {
        const t = 0.02 + r() * 0.16;
        const ang = r() * PI * 2, rr = r() * 0.5;
        const p = plumeAt(t, Math.cos(ang) * rr, (r() - 0.5) * 0.5, (r() - 0.5) * 0.5);
        const col = new THREE.Color(0.33 + r() * 0.1, 0.325 + r() * 0.09, 0.325 + r() * 0.08);
        const size = p.rad * (1.5 + r() * 0.3);
        const op = 0.62 + r() * 0.16;
        const sp = makeSmokeSprite(0, col, op, size, p.x, p.y + 1.2, p.z, r() * PI * 2);
        sp.userData = { baseX: sp.position.x, baseY: sp.position.y, baseZ: sp.position.z, phase: r() * 6.28, amp: 0.3 + r() * 0.35, rotSpeed: (r() - 0.5) * 0.014, baseScale: size, baseOp: op };
        smokeColumn.push(sp);
      }
    })();

    // 飘向右侧屋顶的浅灰浮烟
    const smokeSide = [];
    (function buildSideSmoke() {
      const r = mulberry(1301);
      const n = isMobile ? 9 : 14;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const x = lerp(-12.5, 13.5, t) + (r() - 0.5) * 2.2;
        const y = 2.6 + Math.pow(t, 1.2) * 3.6 + r() * 1.2;
        const z = -18.6 + (r() - 0.5) * 2.0;
        const size = 4.2 + t * 4.6 + r() * 2.4;
        const col = new THREE.Color(0.86 + r() * 0.08, 0.84 + r() * 0.07, 0.81 + r() * 0.07);
        const sp = makeSmokeSprite(i + 1, col, 0.34 + r() * 0.14, size, x, y, z, r() * PI * 2);
        sp.userData = { baseX: x, baseY: y, phase: r() * 6.28, drift: 0.3 + r() * 0.35, amp: 0.3 + r() * 0.35 };
        smokeSide.push(sp);
      }
      // 从长屋左端火点沿瓦檐升起的初烟，向上向右接向屋后的大烟柱
      const rise = [[-7.3, 3.05, -10.56, 1.5, 0.42], [-6.75, 3.5, -10.5, 1.9, 0.5], [-6.05, 3.95, -10.6, 2.3, 0.56], [-5.2, 4.4, -10.7, 2.8, 0.6]];
      rise.forEach(function (p, i) {
        const c = p[4];
        const sp = makeSmokeSprite(i, new THREE.Color(c + 0.05, c + 0.035, c), 0.5, p[3], p[0], p[1], p[2], r() * 6);
        sp.userData = { baseX: p[0], baseY: p[1], phase: r() * 6.28, drift: 0.3, amp: 0.22 + i * 0.06 };
        smokeSide.push(sp);
      });
      // 一小段飘到长屋瓦面上的薄烟
      for (let i = 0; i < 3; i++) {
        const sp = makeSmokeSprite(i, new THREE.Color(0.9, 0.88, 0.85), 0.2, 6.2 + i * 1.3, -3.5 + i * 4.2, 4.0 + i * 0.3, -11.0 + i * 0.6, r() * 6);
        sp.userData = { baseX: sp.position.x, baseY: sp.position.y, phase: r() * 6.28, drift: 0.35, amp: 0.28 };
        smokeSide.push(sp);
      }
    })();

    // 动态上升的烟团，让烟柱缓慢翻涌
    const dynamicPuffs = [];
    (function buildDynamicPuffs() {
      const r = mulberry(1401);
      const n = isMobile ? 16 : 26;
      for (let i = 0; i < n; i++) {
        const mat = new THREE.SpriteMaterial({
          map: smokeTextures[i % smokeTextures.length], color: 0xffffff, transparent: true, opacity: 0,
          depthWrite: false, depthTest: true, fog: false, rotation: r() * PI * 2
        });
        const sp = new THREE.Sprite(mat);
        sp.scale.set(4, 4, 1); sp.renderOrder = 3;
        smokeGroup.add(sp);
        dynamicPuffs.push({
          sprite: sp, mat: mat, t: r(), speed: 0.05 + r() * 0.04, dur: 9 + r() * 7,
          ang: r() * PI * 2, rr: Math.sqrt(r()) * 0.58, jy: (r() - 0.5) * 0.42,
          sizeMul: 0.9 + r() * 0.35, opMul: 0.42 + r() * 0.2, rotSpeed: (r() - 0.5) * 0.12, phase: r() * 6.28
        });
      }
    })();

    // 长屋左端檐下的明火：几簇竖长的火舌（叠加混合的柔光，无硬边），与屋后大烟柱一起交代“火在屋后”
    const flameSprites = [];
    (function addFlameGlow() {
      const r = mulberry(1701);
      const F = [
        // x, y, z, 宽, 高, 颜色, 不透明度
        [-7.44, 0.36, -10.55, 0.95, 1.55, 0xff6414, 0.8],
        [-7.2, 0.62, -10.56, 0.85, 1.95, 0xff7a1c, 0.72],
        [-7.3, 1.02, -10.58, 0.66, 2.0, 0xff8f2a, 0.56],
        [-7.02, 0.3, -10.55, 0.8, 1.3, 0xffa23a, 0.72],
        [-7.24, 0.3, -10.54, 0.46, 0.9, 0xffd76a, 0.82],
        [-7.52, 1.5, -10.6, 1.5, 2.3, 0xff5a12, 0.3],
        [-6.66, 0.36, -10.56, 0.9, 1.45, 0xff7a1e, 0.64],
        [-6.84, 0.28, -10.55, 0.5, 0.85, 0xffcf5a, 0.72],
        [-7.4, 0.24, -10.55, 0.42, 0.6, 0xfff0b0, 0.75]
      ];
      F.forEach(function (f, i) {
        const m = new THREE.SpriteMaterial({ map: glowTex, color: f[5], transparent: true, opacity: f[6], depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
        const sp = new THREE.Sprite(m);
        sp.position.set(f[0], f[1], f[2]);
        sp.scale.set(f[3], f[4], 1);
        sp.renderOrder = 5;
        smokeGroup.add(sp);
        flameSprites.push({ sprite: sp, baseOp: f[6], baseX: f[0], baseY: f[1], baseW: f[3], baseH: f[4], ph: i * 1.43 + r() * 0.9, sp: 6.5 + r() * 6.5 });
      });
    })();

    // 长屋左端的火场余烬辉光
    const glowSprites = [];
    [[-7.05, 1.25, -10.55, 2.8, 0.17], [-7.65, 2.2, -10.48, 3.6, 0.1], [-6.55, 0.65, -10.2, 1.8, 0.15]].forEach(function (p, i) {
      const m = new THREE.SpriteMaterial({ map: glowTex, color: 0xff7f33, transparent: true, opacity: p[4], depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      const sp = new THREE.Sprite(m); sp.position.set(p[0], p[1], p[2]); sp.scale.set(p[3] * 1.2, p[3], 1); sp.renderOrder = 4;
      smokeGroup.add(sp); glowSprites.push({ sprite: sp, baseOp: p[4], phase: i * 2.1 });
    });

    // 火星（Points）
    const emberCount = isMobile ? 14 : 22;
    const emberPos = new Float32Array(emberCount * 3);
    const emberSeed = [];
    let emberPoints = null;
    (function buildEmbers() {
      const r = mulberry(1501);
      for (let i = 0; i < emberCount; i++) {
        emberSeed.push({ x: -7.5 + (r() - 0.5) * 2.6, y: 0.5 + r() * 3.2, z: -10.4 + (r() - 0.5) * 0.8, sp: 0.35 + r() * 0.45, ph: r() * 6.28, sw: 0.25 + r() * 0.4 });
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
      const m = new THREE.PointsMaterial({ map: glowTex, color: 0xff9a45, size: 0.055, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false });
      const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 4;
      scene.add(pts);
      emberPoints = pts;
    })();

    /* ---------------- 归来时的远景补白：东侧与南侧背景 ---------------- */
    // 东侧黄墙屋背后的几根树冠，只在抬头或走到弯道时露出一点
    addTree(21.5, 11.5, 11.0, 7.2, 351, 6);
    addTree(23.0, 25.5, 9.8, 6.4, 352, 5);
    // 南侧篱笆外的灌木土丘
    (function addBackBushes() {
      const r = mulberry(1601);
      for (let i = 0; i < 16; i++) {
        const x = -42 + r() * 54, z = 34.5 + r() * 4.5;
        const size = 1.2 + r() * 1.8;
        const b = new THREE.Mesh(leafGeos[0], leafMats[(r() * leafMats.length) | 0]);
        b.position.set(x, size * 0.35, z); b.scale.set(size, size * 0.65, size); b.rotation.set(r() * 3, r() * 3, r() * 3);
        b.castShadow = true; scene.add(b);
      }
    })();

    /* ---------------- 天空里的几只归鸟（轻盈的小点） ---------------- */
    const birds = [];
    (function addBirds() {
      const birdMat = new THREE.LineBasicMaterial({ color: 0x3d4347, transparent: true, opacity: 0.68 });
      for (let i = 0; i < 5; i++) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 3), 3));
        const line = new THREE.Line(g, birdMat); line.frustumCulled = false;
        scene.add(line);
        birds.push({ line: line, r: 28 + i * 3.5, y: 27 + i * 2.1, speed: 0.045 + i * 0.006, phase: i * 1.3, cx: 8 + i * 2, cz: -12 - i * 1.5, flap: 3.5 + i * 0.3 });
      }
    })();

    /* ---------------- 小地图所需的数据 ---------------- */
    const mapData = {
      houses: mapHouses,
      field: { x0: -40.4, x1: -3.3, z0: -2.2, z1: 31.6 },
      cross: { x0: -39.72, x1: 9.3, z0: -9.45, z1: -3.0 },
      alley: { x0: -3.3, x1: 9.5, z0: -3.0, z1: 32.1 },
      laneLeft: LAYOUT.curb,
      laneRight: LAYOUT.roadRight,
      ditch: { x0: -43.2, x1: -40.4, z0: -3.0, z1: 36.5 },
      smoke: { x: -12.2, z: -22.8 },
      bounds: LAYOUT.bounds
    };

    /* ---------------- 每帧更新 ---------------- */
    let emberAcc = 0;
    function update(dt, time) {
      skyUniforms.uTime.value = time;
      // 水面缓慢流动
      waterTex.offset.y = -time * 0.018;
      waterTex.offset.x = Math.sin(time * 0.15) * 0.02;

      // 烟柱：极缓慢地左右摇摆、旋转
      for (let i = 0; i < smokeColumn.length; i++) {
        const sp = smokeColumn[i], u = sp.userData;
        sp.position.x = u.baseX + Math.sin(time * 0.22 + u.phase) * u.amp;
        sp.position.y = u.baseY + Math.sin(time * 0.31 + u.phase * 1.7) * u.amp * 0.55;
        sp.material.rotation = (sp.material.rotation + u.rotSpeed * dt) % (PI * 2);
      }
      // 侧边浮烟：向右缓缓漂移并循环
      for (let i = 0; i < smokeSide.length; i++) {
        const sp = smokeSide[i], u = sp.userData;
        sp.position.x = u.baseX + ((time * u.drift + i * 1.7) % 6.5) * 0.0 + Math.sin(time * 0.24 + i) * 0.6; // 保持构图，只做轻摆
        sp.position.y = u.baseY + Math.sin(time * 0.36 + u.phase) * u.amp * 0.45;
        sp.material.rotation += 0.01 * dt;
      }
      // 动态烟团
      for (let i = 0; i < dynamicPuffs.length; i++) {
        const p = dynamicPuffs[i];
        p.t += dt * p.speed;
        if (p.t > 1.08) p.t -= 1.08;
        const t = clamp(p.t, 0, 1.02);
        const wob = Math.sin(time * 0.7 + p.phase) * 0.12;
        const pl = plumeAt(t, Math.cos(p.ang + time * 0.08) * p.rr + wob, p.jy + wob * 0.4, Math.sin(p.ang + time * 0.07) * p.rr * 0.6);
        const sp = p.sprite;
        sp.position.set(pl.x, pl.y, pl.z);
        const size = pl.rad * (1.45 + 0.35 * p.sizeMul) * (0.7 + 0.5 * Math.min(1, t * 2.4));
        sp.scale.set(size, size * 0.92, 1);
        const fadeIn = smoothstep(0.0, 0.12, t);
        const fadeOut = 1 - smoothstep(0.86, 1.03, t);
        p.mat.opacity = p.opMul * fadeIn * fadeOut;
        p.mat.color.copy(plumeColor(t, function () { return 0.5; }));
        p.mat.rotation += p.rotSpeed * dt;
      }
      // 火光闪烁
      const flick = 0.78 + 0.22 * Math.sin(time * 9.3) * Math.sin(time * 5.1 + 1.3) + 0.12 * Math.sin(time * 17.0 + 0.4);
      fireLight.intensity = 1.35 + flick * 0.85;
      for (let i = 0; i < glowSprites.length; i++) {
        const gs = glowSprites[i];
        gs.sprite.material.opacity = gs.baseOp * (0.78 + 0.3 * Math.sin(time * 7.1 + gs.phase) * Math.sin(time * 3.7 + gs.phase * 0.6));
      }
      // 明火：亮度、高矮、位置同时跳动，火舌向上窜
      for (let i = 0; i < flameSprites.length; i++) {
        const fs = flameSprites[i];
        const w = Math.sin(time * fs.sp + fs.ph) * 0.5 + Math.sin(time * fs.sp * 1.73 + fs.ph * 2.1) * 0.3;
        const w2 = Math.sin(time * fs.sp * 0.62 + fs.ph * 1.3);
        fs.sprite.material.opacity = fs.baseOp * (0.76 + 0.3 * w);
        fs.sprite.scale.set(fs.baseW * (0.9 + 0.16 * w), fs.baseH * (0.82 + 0.3 * w + 0.08 * w2), 1);
        fs.sprite.position.y = fs.baseY + w * 0.07;
        fs.sprite.position.x = fs.baseX + w2 * 0.04;
      }
      // 火星缓缓上升
      for (let i = 0; i < emberSeed.length; i++) {
        const e = emberSeed[i];
        const y = 0.4 + ((e.y + time * e.sp) % 3.8);
        const k = (y - 0.4) / 3.8;
        emberPos[i * 3] = e.x + Math.sin(time * 0.9 + e.ph) * e.sw * (0.4 + k);
        emberPos[i * 3 + 1] = y;
        emberPos[i * 3 + 2] = e.z + Math.cos(time * 0.7 + e.ph) * 0.2 + k * 0.45;
      }
      if (emberPoints) emberPoints.geometry.attributes.position.needsUpdate = true;

      // 归鸟：绕村子上空盘旋
      for (let i = 0; i < birds.length; i++) {
        const b = birds[i];
        const a = time * b.speed + b.phase;
        const px = b.cx + Math.cos(a) * b.r, pz = b.cz + Math.sin(a) * b.r * 0.62, py = b.y + Math.sin(time * 0.33 + i) * 1.2;
        const dirx = -Math.sin(a), dirz = Math.cos(a) * 0.62;
        const sidex = -dirz, sidez = dirx;
        const flap = Math.sin(time * b.flap + i * 1.7) * 0.55;
        const wing = 0.55;
        const arr = b.line.geometry.attributes.position.array;
        arr[0] = px - dirx * 0.18 + sidex * wing; arr[1] = py + flap; arr[2] = pz - dirz * 0.18 + sidez * wing;
        arr[3] = px; arr[4] = py; arr[5] = pz;
        arr[6] = px - dirx * 0.18 - sidex * wing; arr[7] = py + flap; arr[8] = pz - dirz * 0.18 - sidez * wing;
        b.line.geometry.attributes.position.needsUpdate = true;
      }
    }

    /* ---------------- 统一色彩空间 ----------------
       场景里直接写的十六进制颜色是按 sRGB 肉眼挑的；r128 的材质颜色默认按线性值使用，
       这里统一转成线性，避免纯色物件（树冠、碎石、人物、木料）在 ACES 色调映射下发白、发粉。 */
    (function linearizeMaterialColors() {
      const seen = new Set();
      scene.traverse(function (o) {
        const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (!m || seen.has(m)) continue;
          seen.add(m);
          if (m.map || !m.color || m.isShaderMaterial) continue; // 贴图已按 sRGB 解码；烟团颜色逐帧写入
          m.color.convertSRGBToLinear();
          if (m.emissive && m.emissive.getHex() !== 0) m.emissive.convertSRGBToLinear();
        }
      });
    })();

    return {
      update: update,
      colliders: colliders,
      bounds: LAYOUT.bounds,
      start: LAYOUT.start,
      curb: LAYOUT.curb,
      stops: LAYOUT.stops,
      roadLeft: LAYOUT.roadLeft,
      roadRight: LAYOUT.roadRight,
      mapData: mapData,
      smoke: { group: smokeGroup, puffs: dynamicPuffs, column: smokeColumn },
      lights: { hemi: hemi, sun: sun, fill: fill, fire: fireLight }
    };
  }

  global.VillageWorld = { build: build, LAYOUT: LAYOUT };
})(window);
