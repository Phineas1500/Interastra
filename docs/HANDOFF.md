# Interastra test report

Local macOS build verified December 17, 2026 UTC. The unpacked build is generated in `dist/extension`. [Setup and troubleshooting](../README.md) · [Presentation script](DEMO.md) · [Local recording](Interastra-demo.mp4)

## Results

Astra ran through ChatGPT-authenticated Codex CLI 0.174.0. No external generation API, API key or provider fallback was added. The CLI rejected native video and audio arguments. When given the synthetic MP4 through the image input, the model reported neither modality accessible. The fallback probe correctly identified an orange square and green horizontal rectangle from the frame, plus “47” and “dolphin” from local speech recognition. The final repeat confirmed the rectangle and both spoken clues. None of the live timing results imply native video or audio analysis.

| Source and time | What happened | Measurement |
| --- | --- | ---: |
| [Orbit, 03:15](https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s) | Two exact scene hits on YouTube, 1–2 ms companion, zero model calls | **121–128 ms browser, 55–60 ms in app** |
| [Orbit, 03:12.35](https://www.youtube.com/watch?v=fxgmMg-YnKw&t=192s) | Real YouTube click with cached media, new analysis and scene, one model call | **16.47 s** |
| Orbit, 03:12.65 | Same-second image match, 145 ms companion, zero model calls | **262 ms browser, 216 ms in app** |
| [Orbit follow-up](DEMO.md) | Live question about the two computed arc lengths after changing the launch speed | 6.60 s |
| [Matrix, 02:15](https://www.youtube.com/watch?v=rHLEWRxRGiM&t=135s) | Real watch page, cached, with image-based camera fit | 121 ms |
| [Matrix, 02:45](https://www.youtube.com/watch?v=rHLEWRxRGiM&t=165s) | Prepared media, new custom 1.5× scale request, local watch fixture | **20.61 s** |
| [Fourier, 16:40](https://www.youtube.com/watch?v=r6sGWTCMz2k&t=1000s) | Real YouTube click at an uncached timestamp, section download, local transcription and new scene | **30.55 s** |
| Same cold Fourier click | Companion breakdown | 10.39 s source, 3.94 s preparation, 15.59 s Codex, 30.07 s total |
| Uploaded network, 00:35 | New file uploaded through the player, then analyzed from local media | 19.16 s |
| Conic sample, 00:17 | Prepared frames and transcript, new Astra scene, companion only | 13.76 s |
| Conic recording | Live follow-up changing the tilt and explaining the result | 4.81 s |

These are individual runs on one Mac. Timing varies with the source, network and account. Browser timing starts before the test click and ends when the rendered workspace is available. The cold total includes local overhead, validation, transport and polling. Cached results report zero model calls. A cached scene initially waited 7.45 seconds behind a separate job. After moving exact cache hits outside the queue, another cached matrix request opened in 111 ms while a different Astra job was active.

In-app timing runs from the extension's click handler through drawing the first scene and registering controls. It excludes test automation and the time before the click. Look under **Evidence & assumptions**. The first fractional repeat took 903 ms in the browser harness, including 150 ms of companion work. I shortened the early polling interval and added in-app timing. The repeat in the table is a separate run. Both tests restored the original fractional playhead at 1.25×. The image match heuristic can miss a small visual or spoken change. Use **Rebuild from source** to force a new interpretation.

## What was verified

- The split button, initial scene and edited scene were tested in Google Chrome for Testing on a real watch page. At 03:15 Astra found the equal-area labels, returned a one-hour interval and identified missing physical dimensions. An analytic two-body solver reproduced equal-time geometry. The circular preset, drag, zoom, play, pause and exact return at 1.25× all worked.
- The arc lengths use numerical integration on the physical ellipse. Independent speed samples agreed. The prepared example gives 15,507 km and 5,909 km in equal intervals. At circular speed both are 23,958 km. The launch radius and initial speed are illustrative. The custom field offered two grounded options. Selecting one, typing player shortcut letters, Shift+Enter, Escape, turning media preparation on and off, and entering theater mode preserved the paused time and rate.
- [The matrix at 02:15](https://www.youtube.com/watch?v=rHLEWRxRGiM&t=135s) used the three observed columns (1, 0, −1), (1, 1, 0), (1, 0, 1). The determinant was 2. The custom result at 02:45 used a quarter-turn and scale 1.5. Its determinant was 3.375. A real edit after stopping Chrome service workers changed only the scale to 0.5. Undo, whole-video indexing, selecting a concept and returning to 02:15 succeeded. Two overlapping ranges yielded ten concepts.
- Both holdouts were first evaluated after the development scenes worked. Only duration was checked to choose the first timestamps at about 60%. The first passes at [14:52](https://www.youtube.com/watch?v=r6sGWTCMz2k&t=892s) and [01:08](https://www.youtube.com/watch?v=2vFm9U4CSnc&t=68s) returned generic diagrams in 42.68 and 30.94 seconds of cold companion time. The first interpolation could not preserve a rotating vector's length. General rotation and apparent-diameter solvers were then added. The revised results are follow-up tests on seen material, separate from the original blind evaluation. The rotation recovered t = 0.57 s and 1 Hz. The apparent-size comparison used an illustrative distance ratio and a 3.67× diameter ratio. Both worked on real watch pages. The additional [16:40 experiment](https://www.youtube.com/watch?v=r6sGWTCMz2k&t=1000s) produced a chain of rotating Fourier vectors with illustrative coefficients.
- The [conic demo](assets/conic-section.png) matched the visual-only 32° label and the spoken word “ellipse”. The hyperbola shows both branches. The [uploaded neural example](../samples/network.mp4) produced the expected 0.527 output and 0.112 loss. A deterministic training step reduced loss.
- The test-only watch page repeatedly changes videos and replaces its action row. Checks covered one button, native control survival, dark and light layouts, resizing, simulated ads and playlist changes, browser back and forward, opt-in persistence, two independent tabs and navigation without resuming the wrong video. The player checked paused and playing handoff, silent offline interaction, local file upload, cancellation during transcription, retry after a simulated outage, invalid import, export/reimport and narrow layout.
- The code tests cover solver invariants, finite-difference gradients, invalid control ranges, oversized data, evidence timestamps, private network destinations, source replacement, excerpt offsets, job sharing, release order, same-second scene cuts, private suggestions, quota pause persistence and package isolation. All 24 passed. Sign-in and the macOS execution guard passed preflight. Quota exhaustion was simulated.

## Main files

| Path | Responsibility |
| --- | --- |
| `src/extension/` | YouTube lifecycle, split button, handoff, isolated workspace and worker authorization |
| `src/companion/` | Loopback service, source resolution, scheduler, CLI isolation, versioned prompts, validation and cache |
| `src/core/` | Shared runtime contracts, analytical math, numerical checks and camera estimation |
| `src/client/` | Local player, controls, questions and edits, evidence, export and renderer |
| `static/`, `samples/` | Bundled artwork, icons and three original narrated MP4s |
| `scripts/`, `tests/` | Build, setup, local Whisper, CLI helpers, Chrome verification and numerical tests |

## Reproduction commands

Run these commands from the project root after [setting up live analysis](../README.md#enable-live-analysis-on-macos). Use only media you are authorized to analyze. Live checks require a ChatGPT login. New generations, edits and the probe use the allowance. The probe also needs eSpeak. Keep the service running in a separate terminal for browser checks.

```sh
npm run build
npm run check
npm test
npm run preflight
npm run probe
npm start
```

```sh
npm run browser
npm run qa
node scripts/qa.mjs --live
node scripts/player.mjs
node scripts/build.mjs --fixture
node scripts/browser.mjs --lifecycle
node scripts/browser.mjs --video rHLEWRxRGiM 165 --custom
node scripts/browser.mjs --video rHLEWRxRGiM 135 --youtube --window --worker --edit --whole
node scripts/browser.mjs --video fxgmMg-YnKw 195 --youtube --window --hero
node scripts/browser.mjs --video fxgmMg-YnKw 192.35 --youtube --window --verify-source
node scripts/browser.mjs --video fxgmMg-YnKw 192.65 --youtube --window --verify-source
node scripts/browser.mjs --video fxgmMg-YnKw 195 --youtube --window --verify-source --hero --menus
node scripts/browser.mjs --video r6sGWTCMz2k 892 --youtube --window
node scripts/browser.mjs --video 2vFm9U4CSnc 68 --youtube --window
node scripts/browser.mjs --video r6sGWTCMz2k 1000 --youtube --window
node scripts/record.mjs
npm run preview -- 'https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s' --check
npm run record:youtube -- 'https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s'
```

The offline browser test uses `dist/mock`. The separate live fixture commands use `dist/testing` and the cached full originals created by `node scripts/inspect.ts rHLEWRxRGiM fxgmMg-YnKw`. That command downloads authorized full videos when absent. Headed tests use disposable profiles and do not modify the user's everyday Chrome profile. Earlier headless YouTube playback failed on a long seek. Direct timestamp links in visible Chrome succeeded.

## Boundaries

- The repository contains source and original sample media. YouTube recordings, downloaded lessons, the browser profile and the paired extension build stay on the local machine. No production deployment or Chrome Web Store submission was performed.
- Live tests ran on one Mac and these authorized videos. Other operating systems, private or restricted YouTube sources, all ad and playlist variants, real-world quota exhaustion and a live creator-hosted HTTPS source were not verified. The trusted-host adapter was checked for rejection of unsafe destinations.
- FFmpeg stills and Whisper can miss short events or mistranscribe speech. The base.en checkpoint is English-oriented. The orbital excerpt had no detected speech. The companion does not claim continuous audiovisual coverage.
- The renderer uses Three.js spatial math, orthographic projection and Canvas 2D drawing. It does not require WebGL. Source matching is approximate. The orbital solver treats one central body and one satellite in Newtonian gravity. The compact-body option only changes the visual and collision approximation. The network uses a 2–2–1 sigmoid model with one training example. More complex material can become a labeled diagram or an unsupported result.
- Cached media and evidence remain local until expiry or clearing. Codex receives selected images, transcript and task data. A CLI usage-limit report pauses new jobs. Interastra cannot audit account-side credit or subscription settings.
