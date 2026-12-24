# Merry Christmas

The ASCII tree starts turning as it sprouts. Clouds part around a waxing crescent in the upper left. Six presents drop in succession after the star appears. The last gift settles at 6.13 seconds and the fireworks begin. The moon continues across the sky, reaching full illumination above the tree and waning toward the right edge.

## Run locally

Open `index.html` in a browser. All artwork is drawn locally with Canvas 2D. The five web files work without a package manager, build step or Python runtime.

To preview the GitHub Pages path, serve the **parent** of the `christmas-tree` folder with a static server. For example, if you have Python installed, run `python -m http.server 8000 --bind 127.0.0.1` from that parent directory, then open [the project page locally](http://127.0.0.1:8000/christmas-tree/).

## Controls

| Action | How |
| --- | --- |
| Pause or resume | Space |
| Replay the entrance | R |
| Skip to the decorated tree, full moon and fireworks | S during the entrance. This preserves pause. |
| Place one burst | Click or tap the sky after the entrance |
| Toggle fullscreen | F where supported. Esc exits fullscreen. |

With reduced motion enabled, the page starts on a still scene. You can add still bursts while paused or explicitly start motion with Space or R.

## Publish to GitHub Pages

1. In [the repository's Pages settings](https://github.com/Bendic-null/christmas-tree/settings/pages), under **Build and deployment**, set **Source** to **GitHub Actions**. Check that Actions is enabled for the repository.
2. Push the site files and [deployment workflow](.github/workflows/deploy-pages.yml) to `main`. If they are already on `main`, open **Actions**, select **Deploy to GitHub Pages**, and choose **Run workflow** on `main`.
3. Once the deployment succeeds, open [https://bendic-null.github.io/christmas-tree/](https://bendic-null.github.io/christmas-tree/). Subsequent pushes to `main` update the site automatically.

The workflow checks JavaScript syntax, copies only `index.html`, `styles.css`, `app.js`, `tree.js` and `sky.js` into `_site/`, then uploads and deploys that directory. Keep asset paths relative to the document and match filename case exactly. If you add an asset, include it in the workflow's copy step.

## Animation

`tree.js` keeps the Python model's 805-pixel square, 161 by 115 character grid, ten 5 by 7 glyphs, camera tilt, perspective, five tiers, red garland and six gift transforms. It spaces 20 ornaments around the five tiers, with smaller spheres near the crown. Visible surfaces share a depth buffer. The turntable runs at 0.5 radians per second from the start.

The renderer caches the rotationally symmetric canopy and rotates its texture coordinates. It intersects viewing rays with spheres and boxes for solid ornaments and gifts.

In `sky.js`, `TRANSIT_SECONDS` sets the time for one screen width of travel. The default is 72 seconds. The moon starts one eighth of the way across, reaches full at 27 seconds, then passes beyond the right edge. It fades out offscreen before returning from the left. Reduced motion and the S shortcut select the centered full moon.

`buildMoonAsciiGrid` uses a smooth sphere to define the light boundary and a separate height field for craters. `buildCloudAsciiPuffs` shades overlapping ellipsoids using the profiles in `CLOUD_LAYER_TEMPLATES`. Distant banks pass behind the moon while faster translucent wisps pass in front. Both layers use cached character sprites.

`app.js` runs one `requestAnimationFrame` clock. It advances snow in 1/60-second steps and samples the poses, moon glints and sparks at the fractional frame time. Each delta is capped at 50 ms. Hiding the page or pausing stops the loop. Resuming starts with a fresh timestamp.

On GitHub Pages and local HTTP servers, supported browsers can render the model in a worker with an offscreen canvas. The renderer reuses depth, glyph, color and pixel buffers and keeps only the latest pending pose. If a worker frame takes over 180 ms while the scene is playing, the page switches to main-thread rendering. Direct file previews, reduced-motion startup and browsers without worker canvas support use that same main-thread path.

To check playback, press R and pause during a drop. Switch tabs, return, and resume. The gift should continue from the same height. Press S to skip the entrance, then watch a full turn to check that boxes and ornaments pass behind the tree. For a static preview, enable reduced motion in the browser or operating system and reload.

## Original Windows version

`Run.bat` installs NumPy and runs `christmas_tree.py` using the Windows Python launcher. This separate desktop version requires Python with Tkinter. It keeps the original Space, R and Esc controls and is excluded from the Pages artifact.
