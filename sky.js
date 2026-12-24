"use strict";

// One crossing is measured from the left edge to the right edge. The extra
// distance on either side lets the disc and its halo disappear before wrap.
const TRANSIT_SECONDS = 72;
const FIRST_FULL = TRANSIT_SECONDS * .375; // starts one eighth of the way across
const OFFSCREEN = .125;

function lunarProgress(time) {
  // At the default speed, edge-to-edge takes 72s and a full loop 90s.
  const cycle = 1 + 2 * OFFSCREEN;
  return ((time - FIRST_FULL) / TRANSIT_SECONDS + cycle / 2) % cycle - OFFSCREEN;
}

function createNightSky(sprite, glow, sparkle) {
  const clamp = x => Math.max(0, Math.min(1, x));
  const smooth = value => {
    const x = clamp(value);
    return x * x * (3 - 2 * x);
  };

  // Shared 5x7 bitmap type. Each row uses five bits, just like the tree.
  const GLYPHS = {
    ".": [0,0,0,0,0,4,0], ":": [0,0,4,0,0,4,0],
    "-": [0,0,0,31,0,0,0], "=": [0,0,31,0,31,0,0],
    "+": [0,4,4,31,4,4,0], "*": [0,21,14,31,14,21,0],
    "o": [0,0,14,17,17,17,14], "x": [0,17,10,4,10,17,0],
    "%": [25,25,2,4,8,19,19], "#": [10,10,31,10,31,10,10],
    "@": [14,17,23,21,23,16,14],
  };
  const MOON_SHADING_RAMP = ".:-+ox=*%#@";
  const CLOUD_SHADING_RAMP = ".:-+x=o*#";
  const CRATERS = [
    // Screen-space centers and radii on the unit sphere.
    [-.52,-.31,.215], [-.2,-.65,.10], [-.58,.21,.14], [.33,.43,.195],
    [.56,.07,.09], [.18,.7,.075], [-.26,-.15,.058], [.46,-.53,.105],
    [.27,.16,.048], [-.41,.55,.064], [.06,-.33,.08],
  ];

  function buildMoonAsciiGrid() {
    const width = 27 * 5, height = 19 * 7;
    const disc = document.createElement("canvas");
    disc.width = width;
    disc.height = height;
    const paint = disc.getContext("2d");
    const image = paint.createImageData(width, height);
    const pixels = image.data;
    const count = width * height;
    const globe = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const elevation = new Float32Array(count);
    const albedo = new Float32Array(count);
    const rim = new Float32Array(count);
    const cells = new Uint8Array(27 * 19);

    // The smooth sphere defines the horizon. A separate elevation map
    // gives the lit surface shallow crater floors and raised crater rims.
    for (let i = 0; i < count; i++) {
      const x = (2 * (i % width) + 1) / width - 1;
      const y = (2 * Math.floor(i / width) + 1) / height - 1;
      const r = Math.hypot(x, y);
      if (r >= 1) continue;
      const z = Math.sqrt(1 - r*r);
      let relief = 0;
      for (const [cx, cy, radius] of CRATERS) {
        const d = Math.hypot(x - cx, y - cy) / radius;
        if (d < 1.3) {
          const lip = Math.exp(-65 * (d - .93) ** 2);
          relief += radius * (.09 * lip - .28 * Math.max(0, 1 - d*d));
        }
      }
      globe[3*i] = x;
      globe[3*i+1] = y;
      globe[3*i+2] = z;
      elevation[i] = z + relief;
      albedo[i] = 1 + Math.min(0, relief * 5.5);
      rim[i] = (1 - z) ** 3;
      pixels[4*i+3] = 255 * smooth((1 - r) * 58);
    }
    for (let i = 0; i < count; i++) {
      const dx = ((elevation[i-1] || 0) - (elevation[i+1] || 0)) * width / 4;
      const dy = ((elevation[i-width] || 0) - (elevation[i+width] || 0)) * height / 4;
      const len = Math.hypot(dx, dy, 1);
      normal[3*i] = dx / len;
      normal[3*i+1] = dy / len;
      normal[3*i+2] = 1 / len;
    }

    let previous = -1;
    function illuminate(u, lx, ly, lz) {
      // A 72-second crossing moves the terminator less than a quarter of
      // a texture pixel in this interval. Translation is still per frame.
      if (u === previous) return;
      previous = u;
      for (let cell = 0; cell < cells.length; cell++) {
        const i = (Math.floor(cell / 27)*7 + 3)*width + (cell % 27)*5 + 2;
        const j = i*3;
        const light = lx*normal[j] + ly*normal[j+1] + lz*normal[j+2];
        const tone = clamp((.25 + .75*light) * albedo[i]);
        cells[cell] = Math.round(tone * (MOON_SHADING_RAMP.length - 1));
      }
      for (let y = 0, i = 0; y < height; y++) {
        const row = Math.floor(y / 7)*27;
        let bits = 0;
        for (let x = 0; x < width; x++, i++) {
          if (x % 5 === 0) bits = GLYPHS[MOON_SHADING_RAMP[cells[row + x/5]]][y % 7];
          const j = i*3;
          if (!globe[j+2]) continue;
          const horizon = lx*globe[j] + ly*globe[j+1] + lz*globe[j+2];
          const diffuse = Math.max(0, lx*normal[j] + ly*normal[j+1] + lz*normal[j+2]);
          const lit = smooth((horizon + .045) * 11);
          const stroke = (bits & (16 >> (x % 5))) !== 0;
          const light = (.62 + .48 * Math.sqrt(diffuse)) * albedo[i] * lit;
          const value = light * (stroke ? 1.15 : .77);
          const edge = rim[i] * (65 + 95 * lit) + (stroke ? 13 : 0);
          pixels[i*4] = 23 + edge + value * 230;
          pixels[i*4+1] = 34 + edge + value * 196;
          pixels[i*4+2] = 75 + edge + value * 106;
        }
      }
      paint.putImageData(image, 0, 0);
    }
    return { disc, illuminate };
  }

  // Each lobe is [center X, center Y, horizontal radius, vertical radius,
  // depth]. The banks share a 72x18 cell grid but have distinct profiles.
  const CLOUD_LAYER_TEMPLATES = {
    bank: [
      [12,12,11,3,3], [23,10,13,6,6], [35,8,12,7,7],
      [46,9,9,5,5], [54,11,10,4,4], [61,13,10,2,3], [31,13,22,4,6],
    ],
    roll: [
      [10,12,9,2,3], [17,10,9,5,5], [27,9,9,6,6], [34,11,10,4,4],
      [45,10,14,5,5], [56,11,10,3,4], [61,13,10,2,2], [36,13,18,3,4],
    ],
    wisp: [
      [14,11,13,1.8,2], [25,10,14,3,3], [36,10,13,2,2.4],
      [45,9,12,2.5,3], [54,10,13,1.7,2], [62,10,9,1,1],
    ],
  };

  function buildCloudAsciiPuffs(template, seed) {
    const cols = 72, rows = 18;
    const depth = new Float32Array(cols * rows);
    const shades = ["#425586", "#51669a", "#5f75aa", "#738cc0", "#91abdc", "#bacff7", "#e0efff"];
    function noise() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    // Depth is a smooth union of ellipsoids. The surface gradient yields
    // moonlit crests and shaded undersides, with broken, translucent edges.
    for (const [cx, cy, rx, ry, rz] of template) {
      for (let i = 0; i < depth.length; i++) {
        const dx = (i % cols - cx) / rx;
        const dy = (Math.floor(i / cols) - cy) / ry;
        const q = 1 - dx*dx - dy*dy;
        if (q <= 0) continue;
        const z = rz * Math.sqrt(q);
        const blend = Math.max(0, 1 - Math.abs(depth[i] - z));
        depth[i] = Math.max(depth[i], z) + .25 * blend*blend;
      }
    }
    function layer(fringe) {
      return sprite(cols*5, rows*7, c => {
        for (let i = 0; i < depth.length; i++) {
          const z = depth[i];
          if (!z) continue;
          const dx = (depth[i+1] || 0) - (depth[i-1] || 0);
          const dy = (depth[i+cols] || 0) - (depth[i-cols] || 0);
          const light = (.38*dx + .85*dy + .85) / Math.hypot(dx, dy, 2);
          const tone = clamp(.24 + .56*light + .023*z + .14*noise());
          const level = Math.round(tone * (shades.length - 1));
          const mask = GLYPHS[CLOUD_SHADING_RAMP[Math.round(tone * (CLOUD_SHADING_RAMP.length - 1))]];
          const x = (i % cols)*5, y = Math.floor(i / cols)*7;
          const density = smooth(z / 3.1) * (.73 + .27*noise());
          const opacity = fringe ? (1 - density) * smooth(z) : density;
          c.globalAlpha = opacity * .62;
          c.fillStyle = shades[Math.max(0, level - 3)];
          c.fillRect(x, y, 5, 7);
          c.globalAlpha = opacity;
          c.fillStyle = shades[level];
          for (let j = 0; j < 7; j++) {
            for (let k = 0; k < 5; k++) {
              if (mask[j] & (16 >> k)) c.fillRect(x+k, y+j, 1, 1);
            }
          }
        }
      }, 1);
    }
    return { core: layer(false), fringe: layer(true) };
  }

  const moon = buildMoonAsciiGrid();
  const bank = buildCloudAsciiPuffs(CLOUD_LAYER_TEMPLATES.bank, 21);
  const roll = buildCloudAsciiPuffs(CLOUD_LAYER_TEMPLATES.roll, 52);
  const wisp = buildCloudAsciiPuffs(CLOUD_LAYER_TEMPLATES.wisp, 17);
  const haze = sprite(240, 240, c => {
    glow(c, 120, 120, 120, "#91bfff72");
    glow(c, 120, 120, 64, "#ffe9a6aa");
  }, 1);
  const glint = sprite(54, 54, c => {
    glow(c, 27, 27, 27, "#ffdc63cf");
    sparkle(c, 27, 27, 3.2, "#fffef8");
  });
  const glints = [
    [-.75, -.65, 1.25, .9], [.56, -.82, 1.6, 4], [.94, .31, 1.04, 2.2],
    [-.37, .92, 1.18, 5.6], [-.51, -.26, 1.37, 3.1], [.33, .43, 1.57, .3],
  ];

  // Template, initial horizontal fraction, altitude, width in moon radii,
  // seconds per crossing and opacity. Distant banks move more slowly.
  const distant = [
    [bank, .14, .355, 4.6, 164, .38], [roll, .77, .245, 4.2, 139, .32],
    [roll, .36, .455, 4.8, 189, .25], [bank, .95, .42, 5.7, 156, .39],
  ];
  const nearby = [
    [wisp, .14, .21, 5.9, 46, .65], [roll, .73, .365, 5.7, 85, .39],
    [wisp, .51, .295, 5.6, 57, .52], [wisp, .88, .172, 4.2, 62, .36],
  ];

  function drawCloud(ctx, puff, x, y, w, alpha, t) {
    const height = w * .35;
    const left = x - w * .5, top = y - height * .5;
    ctx.globalAlpha = alpha;
    ctx.drawImage(puff.core, left, top, w, height);
    ctx.globalAlpha = alpha * (.58 + .34 * Math.sin(t * .36));
    ctx.drawImage(puff.fringe, left + w * .014 * Math.cos(t * .23), top, w, height);
  }

  function drift(ctx, layer, time, width, height, radius) {
    for (let i = 0; i < layer.length; i++) {
      const [puff, start, altitude, scale, period, opacity] = layer[i];
      const w = radius * scale;
      const t = time + i * 13;
      const span = width + 1.1*w;
      const x = (width*start + .55*w + span*time/period) % span - .55*w;
      const y = height * altitude + radius * (.1*Math.sin(t * .23) + .05*Math.sin(t * .41));
      drawCloud(ctx, puff, x, y, w, opacity * (.86 + .14*Math.sin(t * .16)), t);
    }
  }

  function draw(ctx, time, width, height, treeTop) {
    const radius = Math.min(58, width * .091);
    const centerY = height * .18 + Math.max(0, treeTop - height*.24) * .28;
    // Keep a fixed period on resize. The halo fades out with the disc
    // completely beyond the viewport, then reappears on the opposite side.
    const progress = lunarProgress(time);
    const u = clamp(progress);
    const x = width * progress;
    const y = centerY + height * .101 * (2*u - 1) ** 2;
    const visible = smooth((.5 + OFFSCREEN - Math.abs(progress - .5)) / (OFFSCREEN - radius / width));
    const sample = Math.round(u * 1440) / 1440;
    const angle = (sample - .5) * Math.PI * 1.76;
    const phase = (1 + Math.cos(angle)) * .5;
    const tilt = -.52 * Math.cos(Math.PI * sample);
    const tangent = Math.sin(angle);

    ctx.clearRect(0, 0, width, height * .6);
    drift(ctx, distant, time, width, height, radius);
    moon.illuminate(sample, tangent*Math.cos(tilt), tangent*Math.sin(tilt), 2*phase-1);
    ctx.globalAlpha = visible * (.18 + .82 * phase);
    ctx.drawImage(haze, x - 3.2*radius, y - 3.2*radius, 6.4*radius, 6.4*radius);
    ctx.globalAlpha = visible;
    ctx.drawImage(moon.disc, x-radius, y-radius, radius*2, radius*2);
    for (let i = 0; i < glints.length; i++) {
      const [gx, gy, rate, offset] = glints[i];
      const pulse = (.5 + .5 * Math.sin(time * rate + offset)) ** 3;
      const size = radius * (.22 + pulse * (i < 4 ? .72 : .42));
      const facing = tangent*(gx*Math.cos(tilt) + gy*Math.sin(tilt)) +
        (2*phase-1) * Math.sqrt(Math.max(0, 1-gx*gx-gy*gy));
      ctx.globalAlpha = visible * smooth((facing + .12)*4) * (.1 + .9*pulse);
      ctx.drawImage(glint, x + gx*radius - size/2, y + gy*radius - size/2, size, size);
    }
    // The opening bank parts once. Subsequent crossings only encounter
    // the continuous wind-driven layers, never a second entrance.
    if (time < 3.3) {
      const part = smooth(time / 3.25);
      const fade = 1 - smooth((time - .4) / 2.9);
      drawCloud(ctx, bank, x - radius*(.38 + 2.5*part), y - radius*(.29 + .25*part), 4.5*radius, fade, time);
      drawCloud(ctx, roll, x + radius*(.26 + 2.8*part), y + radius*(.38 + .26*part), 4.8*radius, fade, time);
    }
    drift(ctx, nearby, time, width, height, radius);
    ctx.globalAlpha = 1;
  }
  return draw;
}
