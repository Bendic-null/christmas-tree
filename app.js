(() => {
  "use strict";

  const canvas = document.getElementById("treeCanvas");
  const ctx = canvas.getContext("2d");
  const sky = document.getElementById("winter").getContext("2d", { alpha: false });
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const TAU = Math.PI * 2;
  const clamp = n => Math.max(0, Math.min(1, n));
  const tree = createTreeStage(document.getElementById("model"));

  function seededRandom(seed) {
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  // Uniform scaling preserves the original 5:7 glyph proportions.
  let width, height, scale, treeTop, ground, portrait;
  const atmosphere = document.getElementById("atmosphere").getContext("2d");
  const drawSky = createNightSky(sprite, glow, sparkle);
  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const unit = Math.min(w / 620, h / 900);
    width = w / unit;
    height = h / unit;
    portrait = width < 960;
    const bottom = height * (portrait ? .90 : .953);
    scale = Math.min(width / 805, (bottom - height * .24) / 805);
    treeTop = bottom - 805 * scale;
    ground = bottom - 95 * scale;
    tree.resize(treeTop, scale, unit);
    const dpr = Math.min(window.devicePixelRatio, 2, 2400 / Math.max(w, h));
    for (const c of [sky, ctx]) {
      c.canvas.width = Math.round(w * dpr);
      c.canvas.height = Math.round(h * dpr);
      c.setTransform(c.canvas.width / width, 0, 0, c.canvas.height / height, 0, 0);
    }
    const skyScale = Math.min(dpr, 1600 / w);
    atmosphere.canvas.width = Math.round(w * skyScale);
    atmosphere.canvas.height = Math.round(h * .6 * skyScale);
    atmosphere.setTransform(atmosphere.canvas.width / width, 0, 0,
      atmosphere.canvas.height / (height * .6), 0, 0);
    paintLandscape();
    draw();
  }

  function glow(c, x, y, r, color) {
    const gradient = c.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, color.slice(0, 7) + "00");
    c.fillStyle = gradient;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }

  function sparkle(c, x, y, size, color) {
    c.fillStyle = color;
    c.fillRect(x - size / 2, y - 3.5 * size, size, 7 * size);
    c.fillRect(x - 2.5 * size, y - size / 2, 5 * size, size);
    c.fillRect(x - 1.5 * size, y - 1.5 * size, 3 * size, 3 * size);
  }

  // Hand-lettered pixel title. Each row is a bit mask, high bit on the left.
  const letters = {
    M: [9, 387,455,495,511,475,403,387,387,387,387],
    e: [6, 0,0,0,30,51,51,63,48,51,30],
    r: [6, 0,0,0,55,59,48,48,48,48,48],
    y: [6, 0,0,0,51,51,51,51,51,51,31,3,51,30],
    C: [7, 62,99,99,96,96,96,96,99,99,62],
    h: [6, 48,48,48,62,51,51,51,51,51,51],
    i: [2, 3,3,0,3,3,3,3,3,3,3],
    s: [6, 0,0,0,31,48,48,30,3,3,62],
    t: [5, 0,12,12,31,12,12,12,12,12,7],
    m: [9, 0,0,0,502,411,411,411,411,411,411],
    a: [6, 0,0,0,30,3,3,31,51,51,31],
    " ": [3],
  };

  function greeting() {
    const title = "Merry Christmas";
    let length = -1;
    for (const ch of title) length += letters[ch][0] + 1;
    const p = Math.min(height * .00545, width * .77 / length, 6.9);
    const y = height * (height > 1130 ? .055 : .031);
    const left = (width - length * p) / 2;
    glow(sky, width / 2, y, p * 54, "#4e5cb433");
    for (let shadow = 1; shadow >= 0; shadow--) {
      sky.fillStyle = shadow ? "#645081" : "#fff3cf";
      let x = left;
      for (const ch of title) {
        const [cols, ...rows] = letters[ch];
        rows.forEach((bits, row) => {
          for (let i = 0; i < cols; i++) {
            if (bits & (1 << (cols - i - 1))) {
              sky.fillRect(x + i * p, y + (row + shadow * 0.72) * p, p + 0.45, p + 0.45);
            }
          }
        });
        x += (cols + 1) * p;
      }
    }
    for (const side of [-1, 1]) {
      const x = width / 2 + side * (length / 2 + 6) * p;
      sparkle(sky, x, y + 5 * p, p, "#ffdb72");
      sparkle(sky, x + side * 3.4 * p, y + 1.2 * p, p * 0.43, "#ffedac");
    }
  }

  function pine(x, base, h, color, snow, random) {
    const p = Math.max(2, Math.round(h / 68));
    sky.fillStyle = color;
    sky.fillRect(x - p, base - h, p * 2, h);
    for (let row = 1; row < h * 0.94 / p; row++) {
      const t = row * p / h;
      const w = Math.floor(row * (0.09 + 0.19 * ((t * 6) % 1)) + random() * 1.5);
      const y = base - h + row * p;
      sky.fillStyle = color;
      sky.fillRect(x - w * p, y, (w * 2 + 1) * p, p * 1.4);
      for (const side of [-1, 1]) {
        const tip = x + side * w * p;
        sky.fillStyle = color;
        sky.fillRect(tip, y, p, p * (1 + Math.floor(random() * 3)));
        if (snow && random() < 0.38) {
          sky.fillStyle = snow;
          sky.fillRect(tip - (side > 0 ? p : 0), y, p * 2, p);
        }
      }
    }
  }

  function paintLandscape() {
    const random = seededRandom(24);
    const gradient = sky.createLinearGradient(0, 0, 0, ground);
    gradient.addColorStop(0, "#040822");
    gradient.addColorStop(0.48, "#101b4a");
    gradient.addColorStop(0.8, "#424589");
    gradient.addColorStop(1, "#c495c5");
    sky.fillStyle = gradient;
    sky.fillRect(0, 0, width, height);
    for (let i = 0; i < width * height / 2000; i++) {
      const x = random() * width, y = random() * ground;
      const s = random() * 2 + 0.7;
      if (random() < 0.075) sparkle(sky, x, y, s * 0.8, "#a4d2ff");
      else {
        sky.fillStyle = random() < 0.5 ? "#9fcbffa1" : "#dbe6ff63";
        sky.fillRect(x, y, s, s);
      }
    }
    greeting();

    // Staggered ridges with stepped edges, then progressively closer trees.
    for (let layer = 0; layer < 3; layer++) {
      sky.fillStyle = ["#424687", "#28366e", "#192758"][layer];
      for (let x = 0; x < width; x += 4) {
        const t = x * 0.012 + layer * 3;
        const y = ground - 140 + layer * 38 - Math.abs(x / width - 0.5) * 140
          + 31 * Math.sin(t) + 12 * Math.cos(t * 2.3) + 6 * Math.sin(t * 5) + random() * 6;
        sky.fillRect(x, Math.floor(y / 4) * 4, 4.5, height - y + 5);
      }
    }
    for (let layer = 0; layer < 3; layer++) {
      const color = ["#162554", "#0e1a40", "#07122f"][layer];
      for (let x = 0; x < width; x += 5 + random() * (10 + layer * 16)) {
        const base = ground + 22 - (2 - layer) * 30;
        const h = (40 + random() * 120) * (0.42 + Math.abs(x / width - 0.5) * 1.5);
        pine(x, base, h + 30 * Math.sin(1 + x / 72) + 28, color, null, random);
      }
    }
    const snow = sky.createLinearGradient(0, ground - 50, 0, height);
    snow.addColorStop(0, "#acc4ff");
    snow.addColorStop(0.35, "#677ed0");
    snow.addColorStop(1, "#233468");
    sky.fillStyle = snow;
    sky.beginPath();
    sky.moveTo(0, height);
    for (let x = 0; x < width; x += 4) {
      const y = ground - 35 - 12 * Math.sin(x / 110) - 22 * Math.cos(x / 225);
      sky.lineTo(x, Math.round(y / 3) * 3);
      sky.lineTo(x + 4, Math.round(y / 3) * 3);
    }
    sky.lineTo(width, height);
    sky.fill();
    for (let i = 0; i < width * (height - ground) / 140; i++) {
      const x = random() * width, y = ground + random() * (height - ground);
      sky.fillStyle = random() < 0.5 ? "#ceddff55" : "#162d7838";
      sky.fillRect(x, y, random() * 14 + 2, 2);
    }
    for (const side of [-1, 1]) {
      for (const [offset, h] of [[0.105, 209], [0.063, 278], [0.008, 354]]) {
        const x = (side < 0 ? offset : 1 - offset) * width;
        pine(x, ground + 15 + random() * 38, (h + random() * 45) * (portrait ? 0.65 : 1),
          "#07132f", "#6283c7", random);
      }
    }
    glow(sky, width / 2, ground - 250 * scale, 350 * scale, "#2cfab527");
  }

  // Rasterize repeated artwork once, including the transparent edges of glows.
  function sprite(w, h, paint, density = 2) {
    const image = document.createElement("canvas");
    image.width = w * density;
    image.height = h * density;
    const c = image.getContext("2d");
    c.scale(density, density);
    paint(c);
    return image;
  }

  const random = seededRandom(42);
  const starHalo = sprite(200, 200, c => {
    glow(c, 100, 100, 100, "#ffbd28a8");
    glow(c, 100, 100, 56, "#ffe172ab");
  });

  const fireColors = ["#ff629e", "#60e7ff", "#ffbd53", "#b891ff", "#ff7970"];
  const sparks = fireColors.map(color => sprite(24, 24, c => {
    glow(c, 12, 12, 12, color);
    sparkle(c, 12, 12, 1.6, "#fff9e2");
  }));
  const makeRays = count => Array.from({ length: count }, (_, i) => {
    const a = i * TAU / count + random() * 0.065;
    const speed = (i % 2 ? 0.46 : 0.88) + random() * 0.27;
    return { dx: Math.cos(a) * speed, dy: Math.sin(a) * speed, phase: random() * 6 };
  });
  const largeBurst = makeRays(64);
  const smallBurst = makeRays(40);

  // x and y are fractions of the sky. The last two entries are launch
  // offset and palette index. The opening pose includes several full bursts.
  const shows = [
    [0.782, 0.305, 148, 0.0, 4], [0.24, 0.43, 133, 0.26, 0],
    [0.885, 0.516, 91, 0.45, 1], [0.108, 0.54, 81, 1.56, 3],
    [0.725, 0.515, 109, 2.18, 2], [0.303, 0.267, 88, 2.46, 4],
    [0.895, 0.32, 106, 3.07, 1],
  ];
  const extras = Array.from({ length: 12 }, () => ({ start: -100, x: 0, y: 0, color: 0 }));
  let nextBurst = 0;

  function firework(x, y, radius, age, index) {
    if (age < -0.7 || age > 2.36) return;
    const color = fireColors[index];
    if (age < 0) {
      const dy = ground - 80 - y;
      for (let j = 0; j < 15; j++) {
        const a = age - j * 0.009;
        ctx.globalAlpha = (1 - j / 15) * clamp((a + 0.7) * 6);
        ctx.fillStyle = color;
        ctx.fillRect(x + a * 50, y + dy * a * a * 2, 3, 5);
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(sparks[index], x + age * 50 - 14, y + dy * age * age * 2 - 14, 28, 28);
      return;
    }
    const fade = clamp((2.36 - age) / 1.3);
    const distance = radius * (1 - Math.exp(-age * 2.1));
    const gravity = radius * 0.103;
    const rays = radius > 90 ? largeBurst : smallBurst;
    const size = 2 + radius / 75;
    // All rays share the same age, distance and opacity at each trail sample.
    ctx.fillStyle = color;
    for (let k = 0; k < 10; k++) {
      const a = age * (1 - k / 12);
      const d = radius * (1 - Math.exp(-a * 2.1));
      const row = y + gravity * a * a;
      ctx.globalAlpha = fade * (1 - k / 10);
      for (const ray of rays) {
        ctx.fillRect(x + ray.dx * d, row + ray.dy * d, size, size);
      }
    }
    for (let i = 0; i < rays.length; i += 3) {
      const ray = rays[i];
      const tipX = x + ray.dx * distance;
      const tipY = y + ray.dy * distance + gravity * age * age;
      ctx.globalAlpha = fade * (0.8 + 0.2 * Math.sin(age * 9 + ray.phase));
      ctx.drawImage(sparks[index], tipX - 8, tipY - 8, 20, 20);
    }
    ctx.globalAlpha = 1;
  }

  function skyShow(t) {
    for (let i = 0; i < shows.length; i++) {
      const [x, y, radius, offset, color] = shows[i];
      const clock = t - offset;
      if (clock < 0) continue;
      const cycle = Math.floor(clock / 4.8);
      const age = clock - cycle * 4.8 - 0.7;
      const r = Math.min(radius, width * (i < 2 ? 0.142 : 0.108));
      const px = portrait ? (x < 0.5 ? 0.17 : 0.831) + (x - 0.5) * 0.045 : x;
      const py = portrait ? (x < 0.5 ? 0.458 : 0.33) + (y - 0.35) * 0.73 : y;
      // Pick the burst height once per launch, leaving the moving moon clear.
      const moonAtBurst = lunarProgress(fireworksStart + t - age);
      const gap = Math.abs(px - moonAtBurst) * width;
      const proximity = clamp((r + 86 - gap) / 100);
      const burstY = py * height;
      const lower = Math.max(0, .245 * height + r + 62 - burstY);
      firework(px * width, burstY + lower * proximity, r, age, (color + cycle + 1) % fireColors.length);
    }
    for (const extra of extras) {
      firework(extra.x * width, extra.y * height, Math.min(172, width / 5),
        t - extra.start, extra.color);
    }
  }

  const flakes = new Float32Array(380 * 4);
  for (let i = 0; i < flakes.length; i += 4) {
    flakes[i] = random();
    flakes[i + 1] = random();
    flakes[i + 2] = random() * 3 + 1;
    flakes[i + 3] = random() * TAU;
  }

  const step = 1 / 60;
  const sproutEnd = 3.8;
  const fireworksStart = sproutEnd + tree.dropDuration;
  const livePose = FIRST_FULL;
  let time = motion.matches ? livePose : 0;
  let remainder = 0, phase;
  let frameId = null, previous = null;
  let paused = motion.matches;

  function simulate(dt) {
    time += dt;
    for (let i = 0; i < flakes.length; i += 4) {
      flakes[i + 1] = (flakes[i + 1] + dt * flakes[i + 2] * 0.013) % 1;
    }
  }

  function draw() {
    const t = time + remainder;
    phase = t < sproutEnd ? "sprout" : t < fireworksStart ? "drop" : "live";
    ctx.clearRect(0, 0, width, height);
    drawSky(atmosphere, t, width, height, treeTop);
    if (phase === "live") skyShow(t - fireworksStart);
    if (t > 3.44) {
      const halo = scale * (203 + 12 * Math.sin(t * 3));
      ctx.globalAlpha = .68 * clamp((t - 3.44) * 4);
      ctx.drawImage(starHalo, (width - halo) / 2, treeTop + scale * 79 - halo / 2, halo, halo);
      ctx.globalAlpha = 1;
    }
    // Same turntable clock as christmas_tree.py, from the very first sprout.
    tree.draw(t, t - sproutEnd, .5 * t);
    const end = 4 * Math.min(380, Math.floor(width * height / 4650));
    ctx.fillStyle = "#edf7ff";
    for (let i = 0; i < end; i += 4) {
      const s = flakes[i + 2];
      const x = flakes[i] * width + 18 * Math.sin(t * 0.67 + flakes[i + 3]);
      const y = ((flakes[i + 1] + remainder * s * 0.013) % 1) * height;
      ctx.globalAlpha = s / 4.4;
      if (i % 52 === 0) sparkle(ctx, x, y, s * 0.47, "#edf7ff");
      else ctx.fillRect(x, y, s, s);
    }
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    const dt = previous === null ? 0 : Math.min(0.05, (now - previous) / 1000);
    previous = now;
    remainder += dt;
    while (remainder >= step) {
      simulate(step);
      remainder -= step;
    }
    draw();
    frameId = requestAnimationFrame(frame);
  }

  function syncPlayback() {
    if (frameId !== null) cancelAnimationFrame(frameId);
    previous = null;
    frameId = paused || document.hidden ? null : requestAnimationFrame(frame);
  }

  function toggle() {
    paused = !paused;
    syncPlayback();
  }

  function seek(target, freeze) {
    time = target;
    remainder = nextBurst = 0;
    for (const extra of extras) extra.start = -100;
    paused = freeze;
    draw();
    syncPlayback();
  }

  function restart() {
    seek(0, false);
  }

  function skipIntro() {
    if (phase !== "live") seek(livePose, paused);
  }

  function launch(x, y) {
    if (phase !== "live") return;
    const extra = extras[nextBurst++ % extras.length];
    extra.start = time + remainder - fireworksStart;
    extra.x = x;
    extra.y = y;
    extra.color = nextBurst % fireColors.length;
    if (paused) {
      extra.start -= 0.78;
      draw();
    }
  }

  canvas.addEventListener("click", event => {
    launch(event.offsetX / canvas.clientWidth, event.offsetY / canvas.clientHeight);
  });
  window.addEventListener("keydown", event => {
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === "Space") {
      event.preventDefault();
      toggle();
    } else if (event.key.toLowerCase() === "r") restart();
    else if (event.key.toLowerCase() === "s") skipIntro();
    else if (event.key.toLowerCase() === "f" && document.fullscreenEnabled) {
      const change = document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen();
      change.catch(() => {}); // The browser may deny fullscreen in embedded views.
    }
  });

  motion.addEventListener("change", () => {
    seek(livePose, motion.matches);
  });
  document.addEventListener("visibilitychange", syncPlayback);
  window.addEventListener("resize", resize);
  resize();
  syncPlayback();
})();
