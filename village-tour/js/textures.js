/* ============================================================
 *  暮村漫游 · 程序化材质
 *  全部由 Canvas 即时绘制，不依赖任何外部图片资源
 * ============================================================ */
(function (global) {
  'use strict';

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h || w;
    return c;
  }

  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rgba(c, a) { return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a + ')'; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function shade(c, amt) { return [clamp(c[0] + amt, 0, 255), clamp(c[1] + amt, 0, 255), clamp(c[2] + amt, 0, 255)]; }

  /* 在平铺纹理上绘制可循环的柔和色斑 */
  function wrapBlob(g, S, x, y, rx, ry, color, alpha, rot) {
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const cx = x + ox * S, cy = y + oy * S;
        if (cx + rx < 0 || cx - rx > S || cy + ry < 0 || cy - ry > S) continue;
        g.save();
        g.translate(cx, cy);
        if (rot) g.rotate(rot);
        g.scale(rx, ry);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
        gr.addColorStop(0, rgba(color, alpha));
        gr.addColorStop(0.55, rgba(color, alpha * 0.55));
        gr.addColorStop(1, rgba(color, 0));
        g.fillStyle = gr;
        g.beginPath();
        g.arc(0, 0, 1, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
  }

  /* 在平铺纹理上绘制可循环的小点 */
  function wrapDot(g, S, x, y, r, color, alpha, rot, squash) {
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const cx = x + ox * S, cy = y + oy * S;
        if (cx + r < 0 || cx - r > S || cy + r < 0 || cy - r > S) continue;
        g.save();
        g.translate(cx, cy);
        if (rot) g.rotate(rot);
        if (squash) g.scale(1, squash);
        g.fillStyle = rgba(color, alpha);
        g.beginPath();
        g.arc(0, 0, r, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
  }

  function wrapLine(g, S, pts, color, width, alpha) {
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        g.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const x = pts[i][0] + ox * S, y = pts[i][1] + oy * S;
          if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.strokeStyle = rgba(color, alpha);
        g.lineWidth = width;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.stroke();
      }
    }
  }

  /* ---------- 青砖 / 红砖 / 石砌墙 ---------- */
  function makeBrickTexture(opts) {
    opts = opts || {};
    const S = 512, rows = opts.rows || 30, cols = opts.cols || 8;
    const palette = opts.palette || [[74, 80, 82], [90, 95, 94], [62, 68, 71], [105, 105, 99], [80, 85, 82], [70, 73, 70], [96, 94, 88]];
    const mortar = opts.mortar || [166, 159, 146];
    const joint = opts.joint || 2.2;
    const rnd = mulberry(opts.seed || 11);
    const c = makeCanvas(S), g = c.getContext('2d');
    g.fillStyle = rgba(mortar, 1);
    g.fillRect(0, 0, S, S);

    // 灰缝里的颗粒与旧色
    for (let i = 0; i < 900; i++) {
      const x = rnd() * S, y = rnd() * S;
      g.fillStyle = rgba(shade(mortar, (rnd() - 0.5) * 50), 0.35);
      g.fillRect(x, y, 1 + rnd() * 2, 1 + rnd() * 2);
    }

    const bh = S / rows, bw = S / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * bw * 0.5;
      for (let i = -1; i <= cols; i++) {
        const x = i * bw + off + joint * 0.5;
        const y = r * bh + joint * 0.5;
        const w = bw - joint, h = bh - joint;
        let col = palette[(rnd() * palette.length) | 0];
        col = shade(col, (rnd() - 0.5) * 24);
        g.fillStyle = rgba(col, 1);
        g.fillRect(x, y, w, h);

        // 砖面柔和明暗
        g.fillStyle = rgba(shade(col, 18), 0.35);
        g.fillRect(x + 1, y + 1, w - 2, 1.6);
        g.fillStyle = rgba(shade(col, -22), 0.42);
        g.fillRect(x + 1, y + h - 2.2, w - 2, 2.2);
        g.fillStyle = rgba(shade(col, -14), 0.32);
        g.fillRect(x + w - 2.0, y + 1.5, 2.0, h - 2.5);

        // 砖面斑驳、孔洞
        const spots = 1 + ((rnd() * 3) | 0);
        for (let k = 0; k < spots; k++) {
          g.fillStyle = rgba(shade(col, (rnd() - 0.5) * 48), 0.18 + rnd() * 0.2);
          g.beginPath();
          g.ellipse(x + rnd() * w, y + rnd() * h, 1 + rnd() * 5, 0.8 + rnd() * 2, rnd() * 3, 0, Math.PI * 2);
          g.fill();
        }
        if (rnd() < 0.12) {
          g.fillStyle = rgba([30, 32, 32], 0.28);
          g.fillRect(x + rnd() * w * 0.7, y + rnd() * h * 0.6, 2 + rnd() * 3, 1 + rnd());
        }
      }
    }

    // 旧墙的水渍、苔痕与烟熏
    const grime = opts.grime || [[42, 46, 44], [74, 68, 54], [62, 76, 60], [28, 30, 30]];
    const blobs = opts.grimeCount || 38;
    for (let i = 0; i < blobs; i++) {
      const col = grime[(rnd() * grime.length) | 0];
      wrapBlob(g, S, rnd() * S, rnd() * S, 28 + rnd() * 75, 18 + rnd() * 65, col, 0.07 + rnd() * 0.13, rnd() * 3.14);
    }
    for (let i = 0; i < 46; i++) {
      const x = rnd() * S, y = rnd() * S, len = 20 + rnd() * 90;
      wrapLine(g, S, [[x, y], [x + (rnd() - 0.5) * 8, y + len * 0.5], [x + (rnd() - 0.5) * 10, y + len]], [34, 38, 36], 1 + rnd() * 3, 0.05 + rnd() * 0.08);
    }
    // 少量浅色碱霜
    for (let i = 0; i < 16; i++) {
      wrapBlob(g, S, rnd() * S, rnd() * S, 14 + rnd() * 30, 10 + rnd() * 30, [216, 212, 200], 0.05 + rnd() * 0.07, rnd() * 3.14);
    }
    return c;
  }

  function makeMasonryTexture(opts) {
    opts = opts || {};
    const S = 512, rows = opts.rows || 9;
    const palette = opts.palette || [[112, 109, 100], [138, 126, 108], [96, 96, 92], [150, 136, 114], [122, 112, 96], [84, 88, 88], [146, 128, 102], [102, 92, 82]];
    const mortar = opts.mortar || [178, 168, 150];
    const rnd = mulberry(opts.seed || 23);
    const c = makeCanvas(S), g = c.getContext('2d');
    g.fillStyle = rgba(mortar, 1);
    g.fillRect(0, 0, S, S);
    const rh = S / rows;
    for (let r = 0; r < rows; r++) {
      let x = -(r % 2) * 30 - rnd() * 16;
      while (x < S) {
        const w = 42 + rnd() * 58;
        const y = r * rh + 2.2;
        const h = rh - 4.4;
        let col = palette[(rnd() * palette.length) | 0];
        col = shade(col, (rnd() - 0.5) * 26);
        // 石块稍微不规则：圆角矩形
        const rad = 2 + rnd() * 3;
        g.fillStyle = rgba(col, 1);
        g.beginPath();
        g.moveTo(x + rad, y);
        g.lineTo(x + w - rad, y + (rnd() - 0.5) * 2);
        g.quadraticCurveTo(x + w, y, x + w, y + rad);
        g.lineTo(x + w - (rnd() - 0.5) * 2, y + h);
        g.lineTo(x + rad, y + h + (rnd() - 0.5) * 2);
        g.quadraticCurveTo(x, y + h, x, y + h - rad);
        g.lineTo(x, y + rad);
        g.closePath();
        g.fill();
        // 石块内部明暗
        g.fillStyle = rgba(shade(col, 16), 0.45);
        g.fillRect(x + 3, y + 2, w - 6, 2.2);
        g.fillStyle = rgba(shade(col, -24), 0.4);
        g.fillRect(x + 3, y + h - 4, w - 6, 3);
        for (let k = 0; k < 5; k++) {
          g.fillStyle = rgba(shade(col, (rnd() - 0.5) * 60), 0.2 + rnd() * 0.2);
          g.beginPath();
          g.ellipse(x + 4 + rnd() * (w - 8), y + 4 + rnd() * (h - 8), 1.5 + rnd() * 6, 1 + rnd() * 3, rnd() * 3, 0, Math.PI * 2);
          g.fill();
        }
        x += w;
      }
    }
    for (let i = 0; i < 30; i++) {
      wrapBlob(g, S, rnd() * S, rnd() * S, 20 + rnd() * 60, 16 + rnd() * 54, [46, 44, 38], 0.06 + rnd() * 0.12, rnd() * 3.14);
    }
    for (let i = 0; i < 16; i++) {
      wrapBlob(g, S, rnd() * S, rnd() * S, 12 + rnd() * 28, 10 + rnd() * 26, [82, 96, 70], 0.07 + rnd() * 0.1, rnd() * 3.14);
    }
    return c;
  }

  /* ---------- 黄泥 / 白灰 抹面墙 ---------- */
  function makePlasterTexture(opts) {
    opts = opts || {};
    const S = 512;
    const base = opts.base || [198, 156, 84];
    const light = opts.light || [222, 183, 110];
    const dark = opts.dark || [170, 128, 64];
    const rnd = mulberry(opts.seed || 37);
    const c = makeCanvas(S), g = c.getContext('2d');
    g.fillStyle = rgba(base, 1);
    g.fillRect(0, 0, S, S);

    // 低频色块，模拟泥浆批刮
    for (let i = 0; i < (opts.blobs || 46); i++) {
      const col = rnd() < 0.5 ? light : dark;
      wrapBlob(g, S, rnd() * S, rnd() * S, 40 + rnd() * 100, 30 + rnd() * 80, col, 0.08 + rnd() * 0.13, rnd() * 3.14);
    }
    // 横向抹痕
    const strokes = opts.strokes === undefined ? 360 : opts.strokes;
    for (let i = 0; i < strokes; i++) {
      const x = rnd() * S, y = rnd() * S, len = 16 + rnd() * 70;
      const col = rnd() < 0.5 ? light : dark;
      g.strokeStyle = rgba(col, 0.05 + rnd() * 0.1);
      g.lineWidth = 1 + rnd() * 2.4;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + len * 0.5, y + (rnd() - 0.5) * 3, x + len, y + (rnd() - 0.5) * 4);
      g.stroke();
    }
    // 细碎砂粒
    for (let i = 0; i < 1800; i++) {
      const shadeAmt = (rnd() - 0.5) * 46;
      g.fillStyle = rgba(shade(base, shadeAmt), 0.12 + rnd() * 0.16);
      const r = 0.6 + rnd() * 1.7;
      g.fillRect(rnd() * S, rnd() * S, r, r);
    }
    // 雨痕
    for (let i = 0; i < (opts.streaks || 22); i++) {
      const x = rnd() * S, y = rnd() * S, len = 40 + rnd() * 130;
      const col = opts.streakColor || [92, 78, 56];
      wrapLine(g, S, [[x, y], [x + (rnd() - 0.5) * 6, y + len * 0.5], [x + (rnd() - 0.5) * 8, y + len]], col, 2 + rnd() * 5, 0.035 + rnd() * 0.055);
    }
    // 白墙剥落，露出底下的灰砖
    if (opts.peeling) {
      const patches = opts.patches || 5;
      for (let p = 0; p < patches; p++) {
        const cx = 50 + rnd() * (S - 100), cy = 70 + rnd() * (S - 140);
        const rx = 22 + rnd() * 36, ry = 18 + rnd() * 38;
        const pts = [];
        const n = 12;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const rr = 0.65 + rnd() * 0.45;
          pts.push([cx + Math.cos(a) * rx * rr, cy + Math.sin(a) * ry * rr]);
        }
        g.beginPath();
        pts.forEach(function (pt, i) { if (i === 0) g.moveTo(pt[0], pt[1]); else g.lineTo(pt[0], pt[1]); });
        g.closePath();
        g.fillStyle = rgba([96, 94, 86], 0.75);
        g.fill();
        // 剥落边缘的深色
        g.strokeStyle = rgba([86, 80, 68], 0.5);
        g.lineWidth = 2.2;
        g.stroke();
        // 露出的砖缝
        g.save();
        g.clip();
        g.strokeStyle = rgba([168, 160, 146], 0.45);
        g.lineWidth = 1.2;
        for (let y = cy - ry; y < cy + ry; y += 7) {
          g.beginPath(); g.moveTo(cx - rx, y); g.lineTo(cx + rx, y + 2); g.stroke();
        }
        for (let x = cx - rx; x < cx + rx; x += 14) {
          g.beginPath(); g.moveTo(x, cy - ry); g.lineTo(x + 2, cy + ry); g.stroke();
        }
        g.restore();
      }
      // 黑色霉斑
      for (let i = 0; i < 18; i++) {
        wrapBlob(g, S, rnd() * S, rnd() * S, 10 + rnd() * 30, 8 + rnd() * 24, [70, 68, 62], 0.08 + rnd() * 0.12, rnd() * 3.14);
      }
    }
    if (opts.cracks) {
      for (let i = 0; i < 6; i++) {
        let x = rnd() * S, y = rnd() * S;
        const pts = [[x, y]];
        for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * 28; y += 10 + rnd() * 28; pts.push([x, y]); }
        wrapLine(g, S, pts, [72, 62, 48], 1 + rnd(), 0.35);
      }
    }
    return c;
  }

  /* ---------- 小青瓦屋面 ---------- */
  function makeRoofTexture(opts) {
    opts = opts || {};
    const S = 512;
    const cols = 10;      // 沿屋脊方向的瓦垄数
    const courses = 6;    // 沿坡面方向的瓦片搭接数
    const rnd = mulberry(opts.seed || 53);
    const c = makeCanvas(S), g = c.getContext('2d');
    const base = opts.base || [60, 64, 65];
    g.fillStyle = rgba(base, 1);
    g.fillRect(0, 0, S, S);

    const ch = S / cols, cw = S / courses;
    // 瓦垄：u 为下坡方向（画布 x），v 为屋脊方向（画布 y）
    for (let j = 0; j < cols; j++) {
      const y0 = j * ch;
      const lg = g.createLinearGradient(0, y0, 0, y0 + ch);
      const tone = (rnd() - 0.5) * 16;
      lg.addColorStop(0.0, rgba(shade([30, 34, 36], tone), 1));
      lg.addColorStop(0.12, rgba(shade([52, 57, 59], tone), 1));
      lg.addColorStop(0.36, rgba(shade([106, 110, 108], tone), 1));
      lg.addColorStop(0.56, rgba(shade([74, 78, 79], tone), 1));
      lg.addColorStop(0.82, rgba(shade([46, 51, 53], tone), 1));
      lg.addColorStop(1.0, rgba(shade([28, 32, 34], tone), 1));
      g.fillStyle = lg;
      g.fillRect(0, y0, S, ch + 0.6);
    }
    // 瓦片搭接：沿坡向每一段瓦片的端头
    for (let i = 0; i < courses; i++) {
      const x0 = i * cw;
      for (let j = 0; j < cols; j++) {
        const y0 = j * ch;
        const delta = (rnd() - 0.5) * 3;
        const x = x0 + delta;
        // 单片瓦色差
        const tone = (rnd() - 0.5) * 30;
        g.fillStyle = rgba(tone > 0 ? [180, 184, 180] : [12, 14, 15], 0.05 + Math.abs(tone) * 0.003);
        g.fillRect(x, y0 + 2, cw, ch - 4);
        // 搭接阴影
        g.beginPath();
        g.moveTo(x, y0);
        g.quadraticCurveTo(x + 5, y0 + ch * 0.5, x, y0 + ch);
        g.strokeStyle = 'rgba(14,16,18,0.62)';
        g.lineWidth = 3.2;
        g.stroke();
        // 搭接高光
        g.beginPath();
        g.moveTo(x + 4.5, y0 + ch * 0.12);
        g.quadraticCurveTo(x + 8.5, y0 + ch * 0.5, x + 4.5, y0 + ch * 0.88);
        g.strokeStyle = 'rgba(196,198,190,0.13)';
        g.lineWidth = 1.5;
        g.stroke();
        // 瓦头小缺口
        if (rnd() < 0.25) {
          g.fillStyle = 'rgba(18,20,21,0.5)';
          g.beginPath();
          g.ellipse(x + cw * 0.5, y0 + 3, 2 + rnd() * 3, 1.2 + rnd() * 1.5, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    // 青苔、枯叶与旧瓦的暖色
    for (let i = 0; i < 18; i++) {
      const y = rnd() * S;
      if (rnd() < 0.55) wrapBlob(g, S, rnd() * S, y, 14 + rnd() * 36, 6 + rnd() * 12, [86, 96, 70], 0.1 + rnd() * 0.12, 0);
      else wrapBlob(g, S, rnd() * S, y, 10 + rnd() * 26, 5 + rnd() * 10, [124, 92, 62], 0.06 + rnd() * 0.1, 0);
    }
    for (let i = 0; i < 10; i++) {
      wrapBlob(g, S, rnd() * S, rnd() * S, 26 + rnd() * 50, 8 + rnd() * 12, [176, 178, 172], 0.05 + rnd() * 0.05, 0);
    }
    return c;
  }

  /* ---------- 旧水泥板路（老巷） ---------- */
  function makeConcreteTexture(opts) {
    opts = opts || {};
    const S = 512;
    const rnd = mulberry(opts.seed || 71);
    const c = makeCanvas(S), g = c.getContext('2d');
    const base = opts.base || [136, 135, 128];
    g.fillStyle = rgba(base, 1);
    g.fillRect(0, 0, S, S);

    // 大块深浅补丁
    for (let i = 0; i < 48; i++) {
      const col = rnd() < 0.55 ? [104, 105, 100] : [164, 160, 150];
      wrapBlob(g, S, rnd() * S, rnd() * S, 28 + rnd() * 80, 22 + rnd() * 70, col, 0.06 + rnd() * 0.12, rnd() * 3.14);
    }
    // 潮湿的深色地带
    for (let i = 0; i < 12; i++) {
      wrapBlob(g, S, rnd() * S, rnd() * S, 30 + rnd() * 85, 20 + rnd() * 55, [72, 78, 76], 0.09 + rnd() * 0.12, rnd() * 3.14);
    }
    // 骨料颗粒
    for (let i = 0; i < 4200; i++) {
      const bright = rnd() < 0.5;
      const col = bright ? [196, 192, 180] : [58, 60, 58];
      const r = 0.5 + rnd() * 1.5;
      g.fillStyle = rgba(col, 0.1 + rnd() * 0.2);
      g.fillRect(rnd() * S, rnd() * S, r, r);
    }
    // 裂缝
    for (let k = 0; k < 7; k++) {
      let x = rnd() * S, y = rnd() * S;
      const pts = [[x, y]];
      let dir = rnd() * Math.PI * 2;
      for (let i = 0; i < 9; i++) {
        dir += (rnd() - 0.5) * 1.4;
        const step = 8 + rnd() * 16;
        x += Math.cos(dir) * step; y += Math.sin(dir) * step;
        pts.push([x, y]);
      }
      wrapLine(g, S, pts, [50, 52, 50], 1.2 + rnd() * 1.2, 0.55);
      // 裂缝边缘发白
      const pts2 = pts.map(function (p) { return [p[0] + 1.6, p[1] + 1.2]; });
      wrapLine(g, S, pts2, [190, 186, 174], 1.2, 0.18);
    }
    // 伸缩缝：横向两块板 + 纵向一道中缝
    function jointH(y) {
      g.fillStyle = 'rgba(42,44,43,0.62)';
      g.fillRect(0, y - 3, S, 6);
      g.fillStyle = 'rgba(188,184,172,0.22)';
      g.fillRect(0, y + 3, S, 2);
      g.fillStyle = 'rgba(42,44,43,0.15)';
      g.fillRect(0, y - 8, S, 5);
    }
    jointH(0); jointH(256); jointH(512);
    g.fillStyle = 'rgba(46,48,47,0.55)';
    g.fillRect(254, 0, 4.5, S);
    g.fillStyle = 'rgba(190,186,174,0.2)';
    g.fillRect(259, 0, 2, S);
    // 缝里的青苔
    for (let i = 0; i < 26; i++) {
      const x = rnd() * S;
      wrapBlob(g, S, x, rnd() < 0.5 ? 0 : 256, 8 + rnd() * 22, 3 + rnd() * 7, [82, 96, 66], 0.14 + rnd() * 0.16, 0);
    }
    // 两侧贴墙处积土、苔藓
    for (let side = 0; side < 2; side++) {
      const lg = g.createLinearGradient(side === 0 ? 0 : S, 0, side === 0 ? 46 : S - 46, 0);
      lg.addColorStop(0, 'rgba(56,62,48,0.42)');
      lg.addColorStop(0.55, 'rgba(68,72,56,0.16)');
      lg.addColorStop(1, 'rgba(68,72,56,0)');
      g.fillStyle = lg;
      g.fillRect(side === 0 ? 0 : S - 46, 0, 46, S);
    }
    // 几片碎叶与红色纸屑
    for (let i = 0; i < 14; i++) {
      const x = rnd() * S, y = rnd() * S, r = 1.5 + rnd() * 3.5;
      g.fillStyle = rnd() < 0.35 ? 'rgba(150,62,46,0.55)' : 'rgba(108,92,58,0.5)';
      g.beginPath();
      g.ellipse(x, y, r, r * 0.5, rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  /* ---------- 右侧较平整的村道 ---------- */
  function makeRoadTexture(opts) {
    opts = opts || {};
    const S = 512;
    const rnd = mulberry(opts.seed || 89);
    const c = makeCanvas(S), g = c.getContext('2d');
    const base = opts.base || [97, 99, 97];
    g.fillStyle = rgba(base, 1);
    g.fillRect(0, 0, S, S);
    // 大块补丁和潮湿痕迹
    for (let i = 0; i < 34; i++) {
      const col = rnd() < 0.5 ? [78, 81, 81] : [122, 121, 116];
      wrapBlob(g, S, rnd() * S, rnd() * S, 30 + rnd() * 90, 24 + rnd() * 80, col, 0.06 + rnd() * 0.12, rnd() * 3.14);
    }
    // 车轮磨亮的带
    for (let b = 0; b < 2; b++) {
      const cx = b === 0 ? S * 0.30 : S * 0.70;
      const lg = g.createLinearGradient(cx - 54, 0, cx + 54, 0);
      lg.addColorStop(0, 'rgba(150,148,140,0)');
      lg.addColorStop(0.5, 'rgba(150,148,140,0.20)');
      lg.addColorStop(1, 'rgba(150,148,140,0)');
      g.fillStyle = lg;
      g.fillRect(cx - 54, 0, 108, S);
    }
    // 细骨料
    for (let i = 0; i < 5200; i++) {
      const col = rnd() < 0.5 ? [176, 173, 165] : [46, 48, 48];
      g.fillStyle = rgba(col, 0.08 + rnd() * 0.16);
      g.fillRect(rnd() * S, rnd() * S, 0.7 + rnd() * 1.4, 0.7 + rnd() * 1.4);
    }
    // 细裂纹
    for (let k = 0; k < 5; k++) {
      let x = rnd() * S, y = rnd() * S;
      const pts = [[x, y]];
      let dir = -Math.PI / 2 + (rnd() - 0.5) * 1.2;
      for (let i = 0; i < 10; i++) {
        dir += (rnd() - 0.5) * 0.9;
        x += Math.cos(dir) * (10 + rnd() * 18);
        y += Math.sin(dir) * (10 + rnd() * 18);
        pts.push([x, y]);
      }
      wrapLine(g, S, pts, [40, 42, 42], 1.1 + rnd(), 0.45);
      wrapLine(g, S, pts.map(function (p) { return [p[0] + 1.5, p[1] + 1.5]; }), [170, 168, 160], 1, 0.14);
    }
    // 修补的深色沥青块
    for (let i = 0; i < 3; i++) {
      const x = rnd() * (S - 120), y = rnd() * (S - 160);
      g.fillStyle = 'rgba(58,62,63,0.28)';
      g.beginPath();
      g.rect(x, y, 70 + rnd() * 60, 80 + rnd() * 70);
      g.fill();
      g.strokeStyle = 'rgba(36,38,38,0.35)';
      g.lineWidth = 2;
      g.stroke();
    }
    // 路缘的泥与苔
    for (let side = 0; side < 2; side++) {
      const lg = g.createLinearGradient(side === 0 ? 0 : S, 0, side === 0 ? 38 : S - 38, 0);
      lg.addColorStop(0, 'rgba(66,70,54,0.42)');
      lg.addColorStop(0.5, 'rgba(76,78,58,0.15)');
      lg.addColorStop(1, 'rgba(76,78,58,0)');
      g.fillStyle = lg;
      g.fillRect(side === 0 ? 0 : S - 38, 0, 38, S);
    }
    // 少量落叶
    for (let i = 0; i < 12; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(158,132,74,0.55)' : 'rgba(112,92,54,0.55)';
      g.beginPath();
      g.ellipse(rnd() * S, rnd() * S, 2 + rnd() * 3, 1 + rnd() * 1.6, rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  /* ---------- 收割后的稻田（8m × 8m，四垄） ---------- */
  function makeFieldTexture(opts) {
    opts = opts || {};
    const S = 512;
    const rnd = mulberry(opts.seed || 101);
    const c = makeCanvas(S), g = c.getContext('2d');
    // 垄间：带绿意的深色泥土
    g.fillStyle = 'rgba(86,78,58,1)';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 46; i++) {
      wrapBlob(g, S, rnd() * S, rnd() * S, 26 + rnd() * 70, 20 + rnd() * 60, rnd() < 0.5 ? [72, 82, 54] : [104, 88, 60], 0.12 + rnd() * 0.16, rnd() * 3.14);
    }

    const rowCenters = [64, 192, 320, 448];
    const rowHalf = 35;
    for (let r = 0; r < rowCenters.length; r++) {
      const cx = rowCenters[r];
      // 稻茬垄
      g.fillStyle = 'rgba(170,124,58,0.95)';
      g.beginPath();
      g.moveTo(cx - rowHalf, 0);
      for (let y = 0; y <= S; y += 16) {
        g.lineTo(cx - rowHalf + (rnd() - 0.5) * 12, y);
      }
      for (let y = S; y >= 0; y -= 16) {
        g.lineTo(cx + rowHalf + (rnd() - 0.5) * 12, y);
      }
      g.closePath();
      g.fill();
      // 垄心更亮的金黄色秸秆
      const lg = g.createLinearGradient(cx - rowHalf, 0, cx + rowHalf, 0);
      lg.addColorStop(0, 'rgba(196,148,72,0)');
      lg.addColorStop(0.5, 'rgba(224,172,88,0.72)');
      lg.addColorStop(1, 'rgba(196,148,72,0)');
      g.fillStyle = lg;
      g.fillRect(cx - rowHalf, 0, rowHalf * 2, S);

      // 沿垄向的秸秆笔触
      for (let k = 0; k < 300; k++) {
        const x = cx + (rnd() - 0.5) * rowHalf * 1.85;
        const y = rnd() * S;
        const len = 8 + rnd() * 34;
        const col = rnd() < 0.55 ? [236, 190, 104] : (rnd() < 0.5 ? [134, 94, 50] : [196, 150, 82]);
        g.strokeStyle = rgba(col, 0.22 + rnd() * 0.34);
        g.lineWidth = 0.9 + rnd() * 1.6;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (rnd() - 0.5) * 6, y + len);
        g.stroke();
      }
      // 部分空秃的泥斑
      for (let k = 0; k < 2; k++) {
        if (rnd() < 0.7) wrapBlob(g, S, cx + (rnd() - 0.5) * 50, rnd() * S, 12 + rnd() * 18, 20 + rnd() * 34, [96, 80, 54], 0.34 + rnd() * 0.2, 0);
      }
    }
    // 整体风霜感
    for (let i = 0; i < 2400; i++) {
      const col = rnd() < 0.5 ? [244, 204, 130] : [74, 62, 42];
      g.fillStyle = rgba(col, 0.1 + rnd() * 0.18);
      g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 2 + rnd() * 5);
    }
    return c;
  }

  /* ---------- 土路肩 / 田埂 / 横巷砂土 ---------- */
  function makeEarthTexture(opts) {
    opts = opts || {};
    const S = 512;
    const rnd = mulberry(opts.seed || 127);
    const c = makeCanvas(S), g = c.getContext('2d');
    const base = opts.base || [112, 103, 80];
    g.fillStyle = rgba(base, 1);
    g.fillRect(0, 0, S, S);
    const grassChance = opts.grass === undefined ? 0.5 : opts.grass;
    for (let i = 0; i < 58; i++) {
      const useGrass = rnd() < grassChance;
      const col = useGrass ? (rnd() < 0.5 ? [88, 100, 64] : [104, 112, 72]) : (rnd() < 0.5 ? [140, 126, 98] : [82, 76, 60]);
      wrapBlob(g, S, rnd() * S, rnd() * S, 22 + rnd() * 70, 16 + rnd() * 50, col, 0.1 + rnd() * 0.16, rnd() * 3.14);
    }
    if (opts.pebbles !== false) {
      const n = opts.pebbles || 1300;
      for (let i = 0; i < n; i++) {
        const x = rnd() * S, y = rnd() * S;
        const r = 1.2 + rnd() * 4.5;
        const c1 = [[156, 148, 132], [126, 120, 108], [178, 168, 148], [94, 90, 82], [144, 128, 104]][(rnd() * 5) | 0];
        wrapDot(g, S, x, y, r, c1, 0.35 + rnd() * 0.4, rnd() * 3, 0.55 + rnd() * 0.3);
        wrapDot(g, S, x - r * 0.3, y - r * 0.2, r * 0.45, [226, 216, 196], 0.22, 0, 0.6);
      }
    }
    for (let i = 0; i < 900; i++) {
      const x = rnd() * S, y = rnd() * S;
      g.strokeStyle = rgba(rnd() < 0.5 ? [92, 106, 68] : [140, 126, 84], 0.22 + rnd() * 0.24);
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd() - 0.5) * 5, y - 3 - rnd() * 7);
      g.stroke();
    }
    return c;
  }

  /* ---------- 旧木板 ---------- */
  function makeWoodTexture(opts) {
    opts = opts || {};
    const S = 512;
    const rnd = mulberry(opts.seed || 151);
    const c = makeCanvas(256, 512), g = c.getContext('2d');
    const base = opts.base || [96, 70, 46];
    const planks = opts.planks || 5;
    g.fillStyle = rgba(shade(base, -30), 1);
    g.fillRect(0, 0, 256, 512);
    const pw = 256 / planks;
    for (let p = 0; p < planks; p++) {
      const col = shade(base, (rnd() - 0.5) * 28);
      const x = p * pw + 2.5;
      g.fillStyle = rgba(col, 1);
      g.fillRect(x, 0, pw - 5, 512);
      // 木纹
      for (let i = 0; i < 34; i++) {
        const gx = x + rnd() * (pw - 5);
        g.strokeStyle = rgba(shade(col, rnd() < 0.5 ? -32 : 26), 0.32);
        g.lineWidth = 0.8 + rnd() * 1.6;
        g.beginPath();
        g.moveTo(gx, 0);
        for (let y = 0; y <= 512; y += 48) g.lineTo(gx + Math.sin(y * 0.032 + p) * 2 + (rnd() - 0.5) * 2, y);
        g.stroke();
      }
      // 板缝高光
      g.fillStyle = 'rgba(210,186,146,0.12)';
      g.fillRect(x + 1.2, 0, 1.3, 512);
      // 钉子
      g.fillStyle = 'rgba(32,28,24,0.65)';
      [50, 256, 462].forEach(function (yy) {
        g.beginPath(); g.arc(x + pw * 0.25, yy, 2.2, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(x + pw * 0.7, yy, 2.2, 0, Math.PI * 2); g.fill();
      });
    }
    if (opts.grille) {
      g.fillStyle = 'rgba(22,20,18,0.72)';
      for (let y = 30; y < 512; y += 92) g.fillRect(0, y, 256, 8);
    }
    return c;
  }

  /* ---------- 墙脚潮渍（透明渐变叠层） ---------- */
  function makeGrimeTexture() {
    const W = 128, H = 256, c = makeCanvas(W, H), g = c.getContext('2d');
    const rnd = mulberry(311);
    const lg = g.createLinearGradient(0, 0, 0, H);
    lg.addColorStop(0.0, 'rgba(26,28,24,0)');
    lg.addColorStop(0.35, 'rgba(26,28,24,0.10)');
    lg.addColorStop(0.68, 'rgba(26,28,24,0.34)');
    lg.addColorStop(0.9, 'rgba(22,24,22,0.58)');
    lg.addColorStop(1.0, 'rgba(18,20,18,0.7)');
    g.fillStyle = lg;
    g.fillRect(0, 0, W, H);
    // 向上爬的苔痕
    for (let i = 0; i < 45; i++) {
      const x = rnd() * W, top = H * (0.25 + rnd() * 0.5);
      const grd = g.createLinearGradient(0, top, 0, H);
      grd.addColorStop(0, 'rgba(54,66,42,0)');
      grd.addColorStop(1, 'rgba(54,66,42,0.30)');
      g.fillStyle = grd;
      g.fillRect(x, top, 2 + rnd() * 8, H - top);
    }
    // 底部颗粒
    for (let i = 0; i < 300; i++) {
      g.fillStyle = 'rgba(30,34,26,' + (0.08 + rnd() * 0.2) + ')';
      g.fillRect(rnd() * W, H * (0.55 + rnd() * 0.45), 1 + rnd() * 3, 1 + rnd() * 2);
    }
    return c;
  }

  /* ---------- 水渠水面 ---------- */
  function makeWaterTexture() {
    const S = 512, c = makeCanvas(S), g = c.getContext('2d');
    const rnd = mulberry(409);
    g.fillStyle = 'rgba(92,108,104,1)';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 60; i++) {
      wrapBlob(g, S, rnd() * S, rnd() * S, 30 + rnd() * 80, 6 + rnd() * 22, rnd() < 0.5 ? [64, 82, 80] : [146, 158, 148], 0.1 + rnd() * 0.16, (rnd() - 0.5) * 0.25);
    }
    for (let i = 0; i < 90; i++) {
      const y = rnd() * S, x = rnd() * S, len = 24 + rnd() * 90;
      wrapLine(g, S, [[x, y], [x + len * 0.4, y + (rnd() - 0.5) * 4], [x + len, y + (rnd() - 0.5) * 5]], rnd() < 0.6 ? [190, 198, 190] : [48, 62, 62], 0.8 + rnd() * 1.6, 0.07 + rnd() * 0.12);
    }
    return c;
  }

  /* ---------- 烟气贴图：厚实、带团块体积感的云团 ---------- */
  function makeSmokeTexture(opts) {
    opts = opts || {};
    const S = opts.size || 256;
    const rnd = mulberry(opts.seed || 503);
    const c = makeCanvas(S), g = c.getContext('2d');
    const cx = S / 2, cy = S / 2;
    g.clearRect(0, 0, S, S);

    // 由外向内叠出饱满的“花椰菜”团块：外圈偏暗、内圈偏亮
    function lobe(x, y, r, bright, alpha) {
      const gr = g.createRadialGradient(x - r * 0.18, y - r * 0.2, r * 0.04, x, y, r);
      gr.addColorStop(0, 'rgba(' + bright + ',' + bright + ',' + Math.round(bright * 0.97) + ',' + alpha + ')');
      gr.addColorStop(0.5, 'rgba(' + bright + ',' + bright + ',' + Math.round(bright * 0.97) + ',' + (alpha * 0.72) + ')');
      gr.addColorStop(1, 'rgba(235,232,224,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }

    // 底层暗色大团，压住整体轮廓
    for (let i = 0; i < 16; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.pow(rnd(), 0.8) * S * 0.2;
      const x = cx + Math.cos(a) * d * 1.05, y = cy + Math.sin(a) * d * 0.92 + S * 0.02;
      const r = S * (0.14 + rnd() * 0.12);
      const v = 176 + rnd() * 34;
      const gr = g.createRadialGradient(x, y, r * 0.1, x, y, r);
      gr.addColorStop(0, 'rgba(' + (v | 0) + ',' + (v | 0) + ',' + ((v + 2) | 0) + ',0.72)');
      gr.addColorStop(0.62, 'rgba(' + (v | 0) + ',' + (v | 0) + ',' + ((v + 2) | 0) + ',0.42)');
      gr.addColorStop(1, 'rgba(190,190,190,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    // 中层：边缘凸起的云团
    const lobes = opts.blobs || 34;
    for (let i = 0; i < lobes; i++) {
      const a = rnd() * Math.PI * 2;
      const d = (0.18 + Math.pow(rnd(), 0.75) * 0.2) * S;
      const x = cx + Math.cos(a) * d * 1.04;
      const y = cy + Math.sin(a) * d * 0.9;
      const r = S * (0.085 + rnd() * 0.085);
      // 靠近左上的团块更亮（受暮光）
      const lit = 0.5 - (x - cx) / S * 0.9 - (y - cy) / S * 0.8;
      const bright = Math.round(212 + rnd() * 30 + lit * 22);
      lobe(x, y, r, Math.min(252, bright), 0.5 + rnd() * 0.26);
    }
    // 内层：较亮的受光面
    for (let i = 0; i < 20; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.pow(rnd(), 0.9) * S * 0.2;
      const x = cx + Math.cos(a) * d - S * 0.03;
      const y = cy + Math.sin(a) * d * 0.9 - S * 0.04;
      const r = S * (0.06 + rnd() * 0.07);
      lobe(x, y, r, 238 + Math.round(rnd() * 16), 0.46 + rnd() * 0.24);
    }
    // 少量暗部凹窝，避免“一团白”
    for (let i = 0; i < 10; i++) {
      const a = rnd() * Math.PI * 2;
      const d = (0.12 + rnd() * 0.24) * S;
      const x = cx + Math.cos(a) * d + S * 0.04;
      const y = cy + Math.sin(a) * d + S * 0.05;
      const r = S * (0.055 + rnd() * 0.075);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(108,108,112,' + (0.2 + rnd() * 0.16) + ')');
      gr.addColorStop(1, 'rgba(120,120,124,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    // 圆形柔边遮罩，保证任何角度都不会出现方形边界
    g.globalCompositeOperation = 'destination-in';
    const mask = g.createRadialGradient(cx, cy, S * 0.2, cx, cy, S * 0.5);
    mask.addColorStop(0, 'rgba(0,0,0,1)');
    mask.addColorStop(0.5, 'rgba(0,0,0,1)');
    mask.addColorStop(0.74, 'rgba(0,0,0,0.82)');
    mask.addColorStop(0.9, 'rgba(0,0,0,0.3)');
    mask.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = mask;
    g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'source-over';
    return c;
  }

  /* ---------- 柔光圆点（火星、余烬、灯晕） ---------- */
  function makeGlowTexture() {
    const S = 128, c = makeCanvas(S), g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.18, 'rgba(255,255,255,0.85)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.28)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    return c;
  }

  /* ---------- 石墩 / 路缘石表面 ---------- */
  function makeStoneTexture(opts) {
    opts = opts || {};
    const S = 256, c = makeCanvas(S), g = c.getContext('2d');
    const rnd = mulberry(opts.seed || 613);
    const base = opts.base || [126, 126, 118];
    g.fillStyle = rgba(base, 1);
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 36; i++) {
      wrapBlob(g, S, rnd() * S, rnd() * S, 16 + rnd() * 50, 12 + rnd() * 38, rnd() < 0.5 ? [96, 98, 92] : [158, 154, 142], 0.1 + rnd() * 0.14, rnd() * 3.14);
    }
    for (let i = 0; i < 1800; i++) {
      g.fillStyle = rgba(rnd() < 0.5 ? [40, 42, 40] : [206, 200, 186], 0.08 + rnd() * 0.2);
      g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    for (let i = 0; i < 14; i++) {
      wrapBlob(g, S, rnd() * S, rnd() * S, 12 + rnd() * 24, 8 + rnd() * 18, [86, 98, 68], 0.12 + rnd() * 0.12, rnd() * 3.14);
    }
    return c;
  }

  /* ---------- 远景地表（大地面） ---------- */
  function makeGroundTexture() {
    const S = 256, c = makeCanvas(S), g = c.getContext('2d');
    const rnd = mulberry(733);
    g.fillStyle = 'rgba(102,100,80,1)';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 40; i++) {
      wrapBlob(g, S, rnd() * S, rnd() * S, 20 + rnd() * 70, 16 + rnd() * 54, rnd() < 0.55 ? [84, 94, 68] : [124, 110, 82], 0.12 + rnd() * 0.18, rnd() * 3.14);
    }
    for (let i = 0; i < 900; i++) {
      g.fillStyle = rgba(rnd() < 0.5 ? [54, 60, 46] : [154, 142, 110], 0.15 + rnd() * 0.2);
      g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1 + rnd() * 3);
    }
    return c;
  }

  global.VillageTextures = {
    makeBrickTexture: makeBrickTexture,
    makeMasonryTexture: makeMasonryTexture,
    makePlasterTexture: makePlasterTexture,
    makeRoofTexture: makeRoofTexture,
    makeConcreteTexture: makeConcreteTexture,
    makeRoadTexture: makeRoadTexture,
    makeFieldTexture: makeFieldTexture,
    makeEarthTexture: makeEarthTexture,
    makeWoodTexture: makeWoodTexture,
    makeGrimeTexture: makeGrimeTexture,
    makeWaterTexture: makeWaterTexture,
    makeSmokeTexture: makeSmokeTexture,
    makeGlowTexture: makeGlowTexture,
    makeStoneTexture: makeStoneTexture,
    makeGroundTexture: makeGroundTexture
  };
})(window);
