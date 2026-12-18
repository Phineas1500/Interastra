# From 0:00 to a working experiment

**All 10 first clicks took under 20 seconds on the public judges’ build.** The median was **15.306 s**, the 90th percentile was **17.199 s**, and the slowest took **18.038 s**. Each new experiment used one GPT-6.3 Astra request. These are measured times on one Mac and network. Other lessons or a busy service can take longer.

## What to show

Try [MIT’s eigenvector lesson](https://www.youtube.com/watch?v=ighcncy6qQ8) at 0:00. A first click took 13.902 s. Astra picked the matrix at 0:11 and reproduced all nine entries. Drag **Transformation progress** back from 100%. The first basis vector stays fixed while the other two move. At 100%, the determinant is 6. Choose **Compare** to check the numbers against the board, then **Back** to return to 0:00.

For a lesson with a prepared source, try [3Blue1Brown’s Transformers video](https://www.youtube.com/watch?v=wjZofJX0v4M). The public rebuild found the temperature example at 25:35. Lowering the temperature from 7 to 0 changed the largest probability from 33% to 100%. A fresh generation can choose a different example. A **Cached** badge means a saved experiment opened.

## Public Chrome results

All new first clicks used 0.6.4 on public HTTPS with private DNS blocked. The earlier column comes from the [previous 30-click run](RELIABILITY.md). The first three earlier tests used the public build, and the other seven used the private service.

| Lesson | Earlier first click | Public 0.6.4 | Selected time | Sliders | Reopened |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Diffraction and resolution](https://www.youtube.com/watch?v=FY6iXM9X5Fo) | 45.750 s | 18.038 s | 0:53 | 1 | 211 ms |
| [Fourier series](https://www.youtube.com/watch?v=vA9dfINW4Rg) | 24.674 s | 15.070 s | 0:37 | 4 | 255 ms |
| [Electric and magnetic fields](https://www.youtube.com/watch?v=d8IDtE-Ea0o) | 46.637 s | 16.802 s | 0:42 | 1 | 392 ms |
| [Eigenvalues and eigenvectors](https://www.youtube.com/watch?v=ighcncy6qQ8) | 63.493 s | 13.902 s | 0:11 | 2 | 202 ms |
| [Wave equation, standing waves and Fourier series](https://www.youtube.com/watch?v=1JeBWHzrRD4) | Failed | 14.785 s | 0:53 | 4 | 408 ms |
| [Rotating frames](https://www.youtube.com/watch?v=IOcrHOc23N4) | 46.414 s | 15.511 s | 0:21 | 3 | 198 ms |
| [Neural networks and deep learning](https://www.youtube.com/watch?v=kyQ0CRkYhy4) | 43.947 s | 15.101 s | 0:21 | 1 | 206 ms |
| [Graphing a polar curve](https://www.youtube.com/watch?v=E7oR_JBgUzA) | 46.269 s | 16.020 s | 0:53 | 1 | 176 ms |
| [Monty Hall](https://www.youtube.com/watch?v=UgKrQ2ywVfs) | 30.843 s | 17.199 s | 0:11 | 1 | 155 ms |
| [Rolling wheel](https://www.youtube.com/watch?v=WxkwkGEVu-E) | 47.672 s | 13.836 s | 0:58 | 3 | 179 ms |

The same three public lessons improved from a median of **45.750 s to 16.802 s**. Across the nine lessons that succeeded in both runs the median fell from **46.269 s to 15.511 s**. The 76-minute wave lecture failed on the earlier first attempt. Its successful new result is included in the ten-lesson median.

### How we timed it

On December 18, 2026 UTC, headless Chrome for Testing 160.0.8195.19 on macOS ran the unpacked judges’ extension with Tailscale DNS blocked and proxies disabled. It used one existing tester identity. None of the ten lessons had a saved scene in that installation. Neither manual preparation nor a local companion supplied their media. All ten returned live results from the actual YouTube player.

The clock began at the **Make interactive** click and stopped after the experiment rendered with its controls, loaded fonts and an animation frame. Time includes the extension, server, media reads, model, validation and display. Opening YouTube, waiting for ads and navigating the browser happened before the click. One visible browser session ended before the first click with zero requests. The ten first clicks above were all measured in headless Chrome. The percentile uses the nearest rank. There was one trial per lesson.

### What the quality checks covered

- All ten requests delivered 12 timestamped frames through 0:58 and 11 seconds of original lesson audio in two clips. Eight results cited specific speech. The other two made no speech claim. On every lesson the wider seek stalled. The player returned the available evidence and the UI disclosed the gap. A better example could exist outside the sampled region.
- All 21 sliders changed the canvas. Chrome tested keyboard input, reset, the comparison divider, the evidence panel and return to the paused video at 0:00 with the original playback rate, mute and pitch settings. The ten saved scenes reopened after restarting Chrome with a median of 204 ms and zero model requests.
- Reviewed the live results alongside their source frames. Checks included the exact matrix, the cosine basis, visible changes in ripple spacing and the rolling wheel’s center-of-mass reference frame. An illustrative diagram can simplify the mechanism. A working control does not establish that every generated scientific explanation is correct.

### Separate quality retests

The polar-curve first click showed two radii along the same ray. It lost the earlier experiment’s continuous curve. The server now translates bounded trigonometric polar equations into sums of rotating vectors. This works by decomposing each cosine into two complex exponentials and covers fractional frequencies. Tests compare the rendered solver’s positions against the original equations at 482 sample points.

After the ten first clicks, the same public installation used **More options → Rebuild from source** for two separate checks. Both requests specified 0:00, produced a new scene and used one model request each. The timer started at **Rebuild from source**. These checks include the revised solver instructions and leave the earlier table unchanged.

| Source at 0:00 | New render | Evidence | After restart |
| --- | ---: | --- | ---: |
| Unprepared polar curve | 13.715 s | Board at 0:11, speech at 0:15, both turns of r = 1 + cos(θ/2), three controls | 244 ms |
| Prepared Transformers video | 12.631 s | Seven matching logits at 25:35, 16 frames across the video, 19.5 seconds of audio, no attributed speech | 245 ms |

The [earlier Transformers test](HANDOFF.md#public-chrome-test-of-the-transformers-lesson-december-17-2026) took 53.06 s from a first click using the same prepared source. The new measurement starts inside an existing scene and includes fresh model work. It excludes the original file transfer and toolbar startup. After the two rebuilds, the QA installation reached 12 of 12 daily requests. Both cache-only checks succeeded with jobs paused. No limits changed.

In a private development check the first frequency assertion failed because it compared speeds at exactly t = 0. The same saved curve passed when comparing both speeds one step later. The public rebuild started at a nonzero time and passed without stepping. An earlier private calibration of the opening path also took 22.665 s before the sampling and response changes. No private calibration or cached timing contributes to the public first-click measurements.

## Why it is faster

A fresh opening now starts the authorized server fetch and player survey together. The player reads nearby frames and speech before attempting distant seeks. Chrome samples accelerated playback at 48 kHz with pitch correction disabled and supplies the original timeline at 16 kHz. An eight-second synthetic clip took 2.761 s to capture this way and 8.002 s at regular speed in the local check. The three tone frequencies, duration, cancellation and restoration passed. The public median for obtaining the survey was 6.949 s and the median model time was 7.586 s. Medians of individual stages need not add to the total median.

When Oracle already has a complete file, FFmpeg samples the opening and later parts directly. Astra can ask for additional intervals, crops, frame rates and resolutions on either path. It returns a compact experiment description. The service derives repeated fields locally and checks the same scene schema, solver bounds and evidence timestamps. There is no model downgrade or video-specific selection rule. Explicit moment requests, custom requests, edits and whole-video indexing keep their separate paths.

## Reproduce and review

The local gallery at `docs/screenshots/openings/index.html` includes the original rendering, saved view, source, comparison and earlier build where available. The raw logs and lesson screenshots stay out of version control. The report needs a local capture set. The ten IDs live only in the [QA fixture](../tests/fixtures/reliability.json) and documentation.

Run the first command below for each authorized, unsaved lesson in one QA installation. A fresh click and each optional rebuild use credits. Keep the same profile and respect the configured request limits. Run the second command after restarting Chrome. The final two checks are local.

```sh
npm run qa:demo:lesson -- "$VIDEO_ID" 0 --opening --headless --reuse-profile=timing
npm run qa:demo:lesson -- "$VIDEO_ID" 0 --opening --headless --reuse-profile=timing --cached
npm run qa:report -- --opening --check
npm run qa:opening:media
```

For a previously saved automatic opening in the QA profile, use `--rebuild` in place of `--cached` to time an explicit regeneration. Use `--cached --after-rebuild` to check it after restarting. Rebuild logs and captures are separate from the first-click set. The report fails if any first click misses the target, lacks required evidence or controls, or fails to reopen.
