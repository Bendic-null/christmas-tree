"use strict";

// Use one clock on the page. The worker only draws requested poses and
// never builds up a queue of obsolete frames on slower devices.
const giftTiming = { stagger: .19, fall: .97, bounce: .27, settle: .14 };
const dropDuration = 5 * giftTiming.stagger + giftTiming.fall + giftTiming.bounce + giftTiming.settle;

function createTreeStage(canvas) {
  let worker, renderer, busy = false, pending = false;
  let lastTop, lastScale, sentAt;
  const pose = { t: 0, dropTime: 0, angle: 0 };

  function draw(t, dropTime, angle) {
    pose.t = t;
    pose.dropTime = dropTime;
    pose.angle = angle;
    if (renderer) {
      renderer.draw(t, dropTime, angle);
    } else if (busy) {
      // Background worker throttling can otherwise skip the entire sprout.
      // Check from the existing frame loop, without a separate timer.
      if (performance.now() - sentAt > 180) fallback();
      else pending = true;
    } else {
      busy = true;
      sentAt = performance.now();
      worker.postMessage(pose);
    }
  }

  function resize(top, scale, unit) {
    lastTop = top;
    lastScale = scale;
    const above = Math.ceil(top / (7 * scale)) * 7;
    canvas.style.width = 805 * scale * unit + "px";
    canvas.style.height = (805 + above) * scale * unit + "px";
    canvas.style.top = (top - above * scale) * unit + "px";
    if (renderer) renderer.resize(top, scale);
    else worker.postMessage({ top, scale });
  }

  function fallback() {
    if (worker) {
      worker.onerror = worker.onmessage = null;
      worker.terminate();
    }
    // A transferred canvas cannot acquire a main-thread context again.
    const replacement = canvas.cloneNode(false);
    canvas.replaceWith(replacement);
    canvas = replacement;
    renderer = createTreeRenderer(canvas);
    if (lastScale) {
      renderer.resize(lastTop, lastScale);
      renderer.draw(pose.t, pose.dropTime, pose.angle);
    }
  }

  if (location.protocol !== "file:" && window.Worker && canvas.transferControlToOffscreen &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    try {
      worker = new Worker("./tree.js");
      worker.onerror = fallback;
      worker.onmessage = () => {
        busy = false;
        if (pending) {
          pending = false;
          draw(pose.t, pose.dropTime, pose.angle);
        }
      };
      const surface = canvas.transferControlToOffscreen();
      worker.postMessage({ surface }, [surface]);
    } catch {
      fallback();
    }
  } else {
    renderer = createTreeRenderer(canvas);
  }
  return { resize, draw, dropDuration };
}

if (typeof document === "undefined") {
  let renderer;
  self.onmessage = ({ data }) => {
    if (data.surface) renderer = createTreeRenderer(data.surface);
    else if (data.scale) renderer.resize(data.top, data.scale);
    else {
      renderer.draw(data.t, data.dropTime, data.angle);
      self.postMessage(null);
    }
  };
}

// Port of christmas_tree.py's model and camera. The world stays in Python
// units. Only the final 805 px square is scaled to fit the browser.
function createTreeRenderer(surface) {
  let seed = 7;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const size = 805, cw = 5, ch = 7, cols = size / cw, rows = size / ch;
  const base = -1.2, treeHeight = 2.5, tau = 2 * Math.PI;
  const focal = 2250 * size / 900, distance = 9;
  const tiltCos = Math.cos(0.22), tiltSin = Math.sin(0.22);
  const red = 0xe62d32, gold = 0xffcd46;
  const baubles = [0xff3854, gold, 0x50baff, 0xff7dbe, 0xff9628, 0xbb7aff];

  // Stagger the original twenty baubles over the five tiers. Centers and
  // surface normals are in the same coordinate system as the needles.
  function radius(h) {
    const tier = (h * 5) % 1;
    return 1.15 * (1 - h) * (1 - .38 * tier);
  }
  const balls = [];
  for (let tier = 0; tier < 5; tier++) {
    const count = 6 - tier;
    const size = .092 - tier * .007;
    for (let i = 0; i < count; i++) {
      const a = tau * (i + .23) / count + tier * 1.41;
      const h = .092 + tier * .193 + .022 * Math.sin(i * 2.53 + tier);
      const r = radius(h) + size * .82;
      balls.push({
        x: r * Math.cos(a), y: base + h * treeHeight, z: r * Math.sin(a),
        radius: size, tint: baubles[(i + 2 * tier) % baubles.length],
        reveal: .67 + h * 2.8,
      });
    }
  }

  // Angle, distance, dimensions, local yaw, wrapping, ribbon. The orange
  // present in the foreground is the final landing of the entrance.
  const gifts = [
    [200, 1.20, .55, .42, .50, 25, 0x9664d2, gold],
    [250, 1.05, .42, .55, .42, -15, 0x3caa5a, red],
    [320, 1.30, .60, .40, .50, 40, red, gold],
    [10, 1.20, .45, .35, .45, 10, 0x3c64e6, red],
    [140, 1.10, .38, .30, .38, 20, red, gold],
    [80, 1.25, .50, .45, .50, -30, 0xeb7828, gold],
  ].map(([deg, dist, sx, sy, sz, yaw, paper, ribbon]) => ({
    x: dist * Math.cos(deg * tau / 360), z: dist * Math.sin(deg * tau / 360),
    c: Math.cos(yaw * tau / 360), s: Math.sin(yaw * tau / 360),
    hx: sx/2, hy: sy/2, hz: sz/2, bound: Math.hypot(sx, sy, sz) / 2,
    band: .06 * (sx + sz), paper, ribbon,
  }));

  const trunk = 0, garland = 1, star = 2, box = 3;
  const stride = 10; // position, surface normal, color, material, reveal time, tone
  function buildCloud() {
    const points = [];
    function add(x, y, z, nx, ny, nz, color, material, reveal, tone = 1) {
      points.push(x, y, z, nx, ny, nz, color, material, reveal, tone);
    }
    function sphere(x, y, z, r, color, material, reveal) {
      const count = 100;
      for (let j = 0; j < count; j++) {
        const ny = 1 - 2 * (j + 0.5) / count;
        const ring = Math.sqrt(1 - ny * ny);
        const nx = Math.cos(j * 2.399963) * ring, nz = Math.sin(j * 2.399963) * ring;
        add(x + nx * r, y + ny * r, z + nz * r, nx, ny, nz, color, material, reveal);
      }
    }

    for (let i = 0; i < 320; i++) {
      const a = random() * tau, h = random();
      const x = Math.cos(a), z = Math.sin(a);
      add(.13 * x, base + h * .3, .13 * z, x, 0, z, 0x6e4628, trunk, h * .38);
    }
    for (let i = 0; i < 3500; i++) {
      const h = .07 + .83 * i / 3499, a = h * 5.5 * tau;
      const x = Math.cos(a), z = Math.sin(a), r = radius(h) * 1.04;
      add(x * r, base + h * treeHeight + (random() - .5) * .04, z * r,
        x, 0, z, red, garland, .63 + h * 2.8, .87 + .23 * random());
    }
    // Cross two thin stars so the topper still reads clearly edge-on.
    for (let n = 0; n < 800;) {
      const x = 2 * random() - 1, y = 2 * random() - 1;
      const a = Math.atan2(y, x) - Math.PI / 2 + tau;
      const d = Math.abs(((a + Math.PI / 5) % (tau / 5)) - Math.PI / 5);
      if (Math.hypot(x, y) > 1 - .58 * d / (Math.PI / 5)) continue;
      add(x * .19, base + treeHeight + .13 + y * .19, (random() - .5) * .08,
        0, 0, 1, 0xffd750, star, 3.44 + (y + 1) * .12);
      add((random() - .5) * .08, base + treeHeight + .13 + y * .19, x * .19,
        1, 0, 0, 0xffd750, star, 3.44 + (y + 1) * .12);
      n++;
    }
    const treeEnd = points.length;
    const groups = [];
    for (const gift of gifts) {
      groups.push(points.length);
      for (const offset of [-.07, .07]) {
        sphere(gift.x + offset * gift.c, base + gift.hy*2 + .03, gift.z - offset * gift.s,
          .055, gift.ribbon, box, 0);
      }
    }
    groups.push(points.length);
    return { data: new Float32Array(points), treeEnd, groups };
  }

  // Five bits per row, in the source's 01#$%&*+=@ order.
  const masks = new Uint8Array([
    14,17,19,21,25,17,14, 4,12,4,4,4,4,14,
    10,10,31,10,31,10,10, 4,15,20,14,5,30,4,
    25,25,2,4,8,19,19, 12,18,20,8,21,18,13,
    0,21,14,31,14,21,0, 0,4,4,31,4,4,0,
    0,0,31,0,31,0,0, 14,17,23,21,23,16,14,
  ]);
  const ramp = [8, 1, 7, 6, 0, 3, 4, 5, 2, 9];
  const { data, treeEnd, groups } = buildCloud();
  const paint = surface.getContext("2d");
  let image, pixels, depth, winner, glyph, color, previousCells, extraRows, offset;
  let wasFalling = false;
  const floorDepth = new Float32Array(rows * cols).fill(-Infinity);
  const floorColor = new Uint32Array(rows * cols);
  const floorGlyph = new Uint8Array(rows * cols);

  // Intersect camera rays with the circular snow plane once. No resampling
  // noise in stationary snow and no need to project 34,000 ground points.
  for (let row = 0; row < rows; row++) {
    const dy = (row + .5) * ch - size / 2;
    const y = base - .02;
    const z = (dy * (distance - y * tiltSin) + y * tiltCos * focal) /
      (tiltSin * focal + dy * tiltCos);
    if (Math.abs(z) > 1.8) continue;
    const d = y * tiltSin + z * tiltCos;
    for (let col = 0; col < cols; col++) {
      const x = ((col + .5) * cw - size / 2) * (distance - d) / focal;
      const r = Math.hypot(x, z);
      if (r > 1.8) continue;
      const cell = row * cols + col;
      const v = (190 + 60 * random()) * (.725 + .125 * d) * Math.min(1, .55 + r * .34);
      floorDepth[cell] = d;
      floorColor[cell] = ((v * .84) << 16) | ((v * .96) << 8) | Math.min(255, v * 1.18);
      floorGlyph[cell] = Math.floor(random() * 10);
    }
  }

  // The tier profile is rotationally symmetric. Cache the visible surface
  // in camera space, then turn its texture coordinates with the ornaments.
  // This avoids projecting thousands of hidden needles on every frame.
  const foliageDepth = new Float32Array(rows * cols).fill(-Infinity);
  const foliageStart = new Float32Array(rows * cols);
  const longitude = new Uint16Array(rows * cols);
  const lightBand = new Uint8Array(rows * cols);
  const foliageCells = new Uint16Array(rows * cols);
  const needles = new Uint8Array(128 * 256);
  const greens = new Uint32Array(32 * 32);
  let foliageCount = 0;

  function buildFoliage() {
    for (let i = 0; i < needles.length; i++) needles[i] = Math.floor(random() * 32);
    for (let i = 0; i < greens.length; i++) {
      const k = (i % 32) / 31;
      const l = .51 + (i >> 5) * .023;
      greens[i] = (((15 + 35*k)*l) << 16) | (((105 + 125*k)*l) << 8) | ((25 + 40*k)*l);
    }
    function ring(h, r, underside) {
      const y = base + h * treeHeight;
      const samples = Math.ceil(r * 405) + 2;
      for (let j = 0; j < samples; j++) {
        const a = tau * j / samples;
        const nx = Math.cos(a), nz = Math.sin(a);
        const x = nx * r, z = nz * r;
        const d = y * tiltSin + z * tiltCos;
        const k = focal / (distance - d);
        const col = Math.floor((size / 2 + x * k) / cw);
        const row = Math.floor((size / 2 - (y * tiltCos - z * tiltSin) * k) / ch);
        const cell = row * cols + col;
        if (d <= floorDepth[cell] || d <= foliageDepth[cell]) continue;
        if (foliageDepth[cell] === -Infinity) foliageCells[foliageCount++] = cell;
        const illumination = underside ? .18 : .32 - .4*nx + .46*nz;
        const band = Math.max(0, Math.min(31, 7 + 21 * illumination + 5 * d));
        foliageDepth[cell] = d;
        foliageStart[cell] = .4 + h * 2.8 + random() * .16;
        longitude[cell] = (Math.floor(117*h) << 8) | Math.floor(256*j/samples);
        lightBand[cell] = band;
      }
    }
    for (let tier = 0; tier < 5; tier++) {
      const start = tier / 5;
      for (let j = 1; j <= 24; j++) ring(start, radius(start) * j / 24, true);
      for (let j = 0; j < 48; j++) {
        const h = (tier + j / 48) / 5;
        ring(h, radius(h), false);
      }
    }
  }
  buildFoliage();

  function drawFoliage(angle, t) {
    const u = angle * 256 / tau;
    const shift = Math.floor(u);
    const fraction = u - shift;
    for (let j = 0; j < foliageCount; j++) {
      const cell = foliageCells[j];
      if (foliageStart[cell] > t) continue;
      const index = offset + cell;
      const uv = longitude[cell];
      const row = uv & 0xff00, col = (uv + shift) & 255;
      const a = needles[row + col], b = needles[row + ((col + 1) & 255)];
      const k = Math.round(a + (b - a) * fraction);
      depth[index] = foliageDepth[cell];
      color[index] = greens[lightBand[cell] * 32 + k];
      glyph[index] = ramp[(k + lightBand[cell]) >> 3];
    }
  }

  function resize(top, scale) {
    // Extra rows let presents enter from the actual top of a tall phone.
    extraRows = Math.max(0, Math.ceil(top / (ch * scale)));
    offset = extraRows * cols;
    surface.width = size;
    surface.height = size + extraRows * ch;
    image = paint.createImageData(size, surface.height);
    pixels = new Uint32Array(image.data.buffer);
    const cells = cols * (rows + extraRows);
    depth = new Float32Array(cells);
    winner = new Int32Array(cells);
    glyph = new Uint8Array(cells);
    color = new Uint32Array(cells);
    previousCells = new Uint32Array(cells);
  }

  function project(start, end, c, s, t, lift) {
    for (let i = start; i < end; i += stride) {
      if (data[i + 8] > t) continue;
      const x = data[i] * c + data[i + 2] * s;
      const y = data[i + 1] + lift;
      const z = data[i + 2] * c - data[i] * s;
      const d = y * tiltSin + z * tiltCos;
      const k = focal / (distance - d);
      const col = Math.floor((size / 2 + x * k) / cw);
      const row = Math.floor((size / 2 - (y * tiltCos - z * tiltSin) * k) / ch);
      if (col < 0 || col >= cols || row < -extraRows || row >= rows) continue;
      const cell = offset + row * cols + col;
      if (d > depth[cell]) {
        depth[cell] = d;
        winner[cell] = i;
      }
    }
  }

  function shade(first, c, s, t) {
    for (let cell = first; cell < winner.length; cell++) {
      const i = winner[cell];
      if (i < 0) continue;
      const nx = data[i + 3] * c + data[i + 5] * s;
      const ny = data[i + 4];
      const nz = data[i + 5] * c - data[i + 3] * s;
      const light = Math.max(0, -.48 * nx + .68 * ny + .55 * nz);
      const material = data[i + 7];
      const tint = data[i + 6];
      const falloff = Math.min(1, Math.max(.45, .725 + .125 * depth[cell]));
      let brightness = (.76 + .64 * light) * falloff * data[i + 9];
      let highlight = 0;
      if (material === star) {
        brightness = 1.06 + .1 * Math.sin(3 * t);
        highlight = 22;
      } else if (material === garland) {
        brightness += .27;
      } else if (material === box) {
        brightness += .1;
        highlight = 36 * light ** 5;
      }
      const r = Math.min(255, (tint >> 16) * brightness + highlight);
      const g = Math.min(255, ((tint >> 8) & 255) * brightness + highlight);
      const b = Math.min(255, (tint & 255) * brightness + highlight);
      color[cell] = (r << 16) | (g << 8) | b;
      const tone = brightness - .35 + highlight / 190;
      const grain = Math.imul(i, 0x9e3779b1) >>> 29;
      glyph[cell] = ramp[Math.max(0, Math.min(9, Math.floor(tone * 8 + grain - 3)))];
    }
  }

  // Ray/sphere intersections fill complete cells. Use the same camera-space
  // depth as the point cloud, so boughs, ribbons and presents can occlude a
  // bauble without random holes appearing on the sphere itself.
  function drawBaubles(c, s, t) {
    for (let j = 0; j < balls.length; j++) {
      const ball = balls[j];
      if (t <= ball.reveal) continue;
      const radius = ball.radius * Math.min(1, (t - ball.reveal) * 6);
      const x = ball.x * c + ball.z * s;
      const z = ball.z * c - ball.x * s;
      const y = ball.y * tiltCos - z * tiltSin;
      const d = distance - ball.y * tiltSin - z * tiltCos;
      const k = focal / d;
      const px = size / 2 + x * k;
      const py = size / 2 - y * k;
      const span = k * radius * 1.08;
      const left = Math.max(0, Math.floor((px - span) / cw));
      const right = Math.min(cols - 1, Math.floor((px + span) / cw));
      const top = Math.max(0, Math.floor((py - span) / ch));
      const bottom = Math.min(rows - 1, Math.floor((py + span) / ch));
      const q = x*x + y*y + d*d - radius*radius;
      const pulse = .065 * Math.sin(t * 2.8 + j * 1.93);
      for (let row = top; row <= bottom; row++) {
        const ry = (size / 2 - (row + .5) * ch) / focal;
        for (let col = left; col <= right; col++) {
          const rx = ((col + .5) * cw - size / 2) / focal;
          const a = 1 + rx*rx + ry*ry;
          const b = rx*x + ry*y + d;
          const disc = b*b - a*q;
          if (disc < 0) continue;
          const hit = (b - Math.sqrt(disc)) / a;
          const cell = offset + row * cols + col;
          if (distance - hit <= depth[cell]) continue;
          depth[cell] = distance - hit;
          const nx = (rx * hit - x) / radius;
          const ny = (ry * hit - y) / radius;
          const nz = (d - hit) / radius;
          const light = Math.max(0, -.48 * nx + .61 * ny + .63 * nz);
          const specular = Math.max(0, -.35 * nx + .46 * ny + .816 * nz);
          const white = (180 + 600 * pulse) * specular ** 16 + 24 * (1 - nz);
          const value = .52 + .58 * light + pulse;
          const r = Math.min(255, (ball.tint >> 16) * value + white);
          const g = Math.min(255, ((ball.tint >> 8) & 255) * value + white);
          const blue = Math.min(255, (ball.tint & 255) * value + white);
          color[cell] = (r << 16) | (g << 8) | blue;
          glyph[cell] = ramp[Math.min(9, Math.floor(2 + 7 * light + white / 80))];
        }
      }
    }
  }

  // Write the whole glyph grid to a single RGBA buffer. Background strokes
  // follow the Python renderer's 97/256 multiplier.
  const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  function rgba(r, g, b) {
    return littleEndian ? 0xff000000 | (b << 16) | (g << 8) | r
      : (r << 24) | (g << 16) | (b << 8) | 255;
  }
  function rasterize(first) {
    for (let cell = first; cell < color.length; cell++) {
      const rgb = color[cell];
      const value = rgb ? rgb | (glyph[cell] << 24) : 0;
      if (previousCells[cell] === value) continue;
      previousCells[cell] = value;
      const r = rgb >> 16, g = (rgb >> 8) & 255, b = rgb & 255;
      const fg = rgb ? rgba(r, g, b) : 0;
      const bg = rgb ? rgba((r * 97) >> 8, (g * 97) >> 8, (b * 97) >> 8) : 0;
      let pos = Math.floor(cell / cols) * ch * size + (cell % cols) * cw;
      let mask = glyph[cell] * ch;
      for (let y = 0; y < ch; y++, pos += size) {
        const bits = masks[mask++];
        pixels[pos] = bits & 16 ? fg : bg;
        pixels[pos + 1] = bits & 8 ? fg : bg;
        pixels[pos + 2] = bits & 4 ? fg : bg;
        pixels[pos + 3] = bits & 2 ? fg : bg;
        pixels[pos + 4] = bits & 1 ? fg : bg;
      }
    }
  }

  const { stagger, fall, bounce, settle } = giftTiming;
  function liftAt(age) {
    if (age < fall) return (3.65 + extraRows * ch / 175) * (1 - (age / fall) ** 2);
    age -= fall;
    if (age < bounce) return .15 * 4 * (age / bounce) * (1 - age / bounce);
    age -= bounce;
    if (age < settle) return .035 * 4 * (age / settle) * (1 - age / settle);
    return 0;
  }

  // Intersect character-center rays with the six planes of each gift in
  // local coordinates. Even a thin edge gets consistent shading as it turns.
  function drawGifts(c, s, dropTime) {
    for (let i = 0; i < gifts.length; i++) {
      const age = dropTime - i * stagger;
      if (age < 0) break;
      const gift = gifts[i];
      const x = gift.x*c + gift.z*s;
      const z = gift.z*c - gift.x*s;
      const y = base + gift.hy + liftAt(age);
      const d = distance - y*tiltSin - z*tiltCos;
      const k = focal / d;
      const px = size/2 + x*k;
      const py = size/2 - (y*tiltCos - z*tiltSin)*k;
      const span = k * gift.bound * 1.25;
      if (py + span < -extraRows*ch) continue;
      const left = Math.max(0, Math.floor((px - span) / cw));
      const right = Math.min(cols-1, Math.floor((px + span) / cw));
      const top = Math.max(-extraRows, Math.floor((py - span) / ch));
      const bottom = Math.min(rows-1, Math.floor((py + span) / ch));
      const ca = gift.c*c - gift.s*s, sa = gift.s*c + gift.c*s;
      const ex = -x*ca - (distance*tiltCos - z)*sa;
      const ez = -x*sa + (distance*tiltCos - z)*ca;
      const ey = distance*tiltSin - y;
      const lx = Math.sign(ex) * (-.48*ca - .55*sa);
      const lz = Math.sign(ez) * (-.48*sa + .55*ca);
      const ly = Math.sign(ey) * .68;
      const { hx, hy, hz, band } = gift;
      for (let row = top; row <= bottom; row++) {
        const ry = (size/2 - (row+.5)*ch) / focal;
        const dy = ry*tiltCos - tiltSin;
        const dz = -tiltCos - ry*tiltSin;
        const ty = (-ey + hy*Math.sign(ey)) / dy;
        for (let col = left; col <= right; col++) {
          const rx = ((col+.5)*cw - size/2) / focal;
          const vx = rx*ca - dz*sa, vz = rx*sa + dz*ca;
          // Only the faces looking toward the eye can be hit first.
          const tx = Math.abs(ex) > hx ? (-ex + hx*Math.sign(ex)) / vx : -Infinity;
          const tz = Math.abs(ez) > hz ? (-ez + hz*Math.sign(ez)) / vz : -Infinity;
          const hit = Math.max(tx, Math.abs(ey) > hy ? ty : -Infinity, tz);
          const cell = offset + row*cols + col;
          if (hit <= 0 || distance - hit <= depth[cell]) continue;
          const u = Math.abs(ex + hit*vx), v = Math.abs(ey + hit*dy), w = Math.abs(ez + hit*vz);
          if (u > hx + 1e-6 || v > hy + 1e-6 || w > hz + 1e-6) continue;
          const tint = u < band || w < band ? gift.ribbon : gift.paper;
          const light = Math.max(0, hit === ty ? ly : hit === tx ? lx : lz);
          const value = (.83 + .72*light) * (.725 + .125*(distance - hit)) + .1;
          const r = Math.min(255, (tint >> 16) * value);
          const g = Math.min(255, ((tint >> 8) & 255) * value);
          const b = Math.min(255, (tint & 255) * value);
          color[cell] = (r << 16) | (g << 8) | b;
          glyph[cell] = ramp[Math.min(9, Math.floor(light * 7) + (cell * 13 % 5))];
          depth[cell] = distance - hit;
        }
      }
    }
  }

  function draw(t, dropTime, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const falling = dropTime >= 0 && dropTime < dropDuration;
    const first = falling || wasFalling ? 0 : offset;
    wasFalling = falling;
    depth.fill(-Infinity, first, offset);
    color.fill(0, first, offset);
    winner.fill(-1, first);
    depth.set(floorDepth, offset);
    color.set(floorColor, offset);
    glyph.set(floorGlyph, offset);
    drawFoliage(angle, t);
    project(0, treeEnd, c, s, t, 0);
    for (let i = 0; i < gifts.length; i++) {
      const age = dropTime - i * stagger;
      if (age < 0) break;
      project(groups[i], groups[i + 1], c, s, t, liftAt(age));
    }
    shade(first, c, s, t);
    drawBaubles(c, s, t);
    drawGifts(c, s, dropTime);
    rasterize(first);
    const srcY = first ? extraRows * ch : 0;
    paint.putImageData(image, 0, 0, 0, srcY, size, surface.height - srcY);
  }
  return { resize, draw };
}

