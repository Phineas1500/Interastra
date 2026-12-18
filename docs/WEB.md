# Interastra in the browser

[Open Interastra](https://interastra.dev/) with no installation, login, API key or private network. Use material you have permission to analyze. The host funds a temporary allowance for live experiments and edits.

## Instant experiments

These are genuine pre-generated Astra experiments with live controls. Each loads from the website bundle. They use no model calls, including during a pause. Opening an example alone does not contact YouTube.

| Experiment | Try this |
| --- | --- |
| [Satellite orbit](https://interastra.dev/#example=orbit) | Select **Circular**, then raise launch speed and compare equal-time arcs. |
| [Softmax](https://interastra.dev/#example=softmax) | Move temperature from 7 to 1, then 0. The leading probability approaches 100%. |
| [Fourier series](https://interastra.dev/#example=fourier) | Adjust the mix and compare the two cosine waves with their sum. |
| [Wave interference](https://interastra.dev/#example=interference) | Move the sources apart and follow the regions where waves cancel. |

## Create a new experiment

1. Choose **Try a lesson** to fill in a link, or paste a YouTube URL you are authorized to analyze. Press **Make interactive**. Starting at 0:00 lets Astra sample the lesson and find a highlight. A timestamp in the link focuses the search near that moment. The app never starts a paid job just because someone opened a link.
2. For the clearest demonstration, try [3Blue1Brown’s Transformers lesson](https://www.youtube.com/watch?v=wjZofJX0v4M) from the beginning. In testing, Astra selected a seven-bar softmax example at 25:35. Press **Compare** and move temperature from 7 to 0. The largest probability changes from 33% to 100%. A fresh generation may select another example.
3. **Compare** can show the reference frame beside a new experiment. Select **Video** for playback. Enter a time or use the current video time, then select **Explore moment** to request that specific point. Try [7:24](https://www.youtube.com/watch?v=wjZofJX0v4M&t=444s) and [8:42](https://www.youtube.com/watch?v=wjZofJX0v4M&t=522s).
4. Move the controls locally, or describe a change to the available controls. For a line fit, try “Set slope to 2 and explain the effect.” Use **How it works** to review evidence and assumptions. Generated models may be illustrative and can make mistakes.
5. Generated experiments save in the current browser. For an example or a shared experiment, select **Save**. Opening the same part again offers to restore your saved settings before a new request.
6. For a YouTube experiment, choose **Share** and **Create link**. This is an opt-in snapshot. Anyone with the URL can use it for 30 days or until you revoke it under **Saved → Manage shared links**. A copy saved by another visitor stays in their browser. Edits after sharing do not change the link. Clearing site data removes your saved list and ability to revoke existing links in that browser.

## If a video is unavailable

The embedded [YouTube player](https://developers.google.com/youtube/iframe_api_reference) provides playback and timing. Its cross-origin frames and audio are inaccessible to the website. The server checks its authorized source cache and attempts retrieval with yt-dlp, then samples the source with FFmpeg. Astra can request additional clips, frame rates, crops and resolutions through the video reader.

For repeat openings, the public service can reuse decoded samples of the same full, server-held YouTube source for up to 15 minutes. The memory cache holds at most 32 MiB and 512 items. A different file fingerprint, timestamp, clip length, crop or size needs a new decode. Browser files and player captures never enter this cache. The model still receives the original evidence and can request more.

When Oracle encounters a human verification prompt or a temporary connection failure, it can automatically ask the operator’s [private worker](SOURCE.md) to retrieve the authorized lesson signed out. You may see **Preparing the full lesson on a second connection** and a transfer percentage. Leave the tab open. Oracle checks the file before saving it for up to seven days. A later visitor can reuse the same source at another timestamp. Each visitor has a separate experiment library.

Some videos still require an account or cannot be retrieved within the service limits. If neither connection works, choose **Try a lesson**, open an authorized file or use the Chrome extension. A failed acquisition uses no model request. Submitting an empty link opens the lesson picker. No YouTube login cookies are copied to either server.

For a file you control, select **Open a video file** in desktop Chrome or Edge. Review what will be sent, then select **Choose video and start**. Keep the tab open. The browser supplies samples and the original file stays local. You can compare the original while the file is open. File-based experiments are excluded from public links.

Playback can fail separately from analysis. If YouTube stalls on a deep seek, use the sampled lesson frame when available, choose **Play from beginning**, type the timestamp, or follow the timestamped YouTube link. The browser keeps only the most recent five reference frames in tab memory. Reloaded and shared scenes have the embedded player and source link.

## Optional Chrome extension

[Download Interastra for Chrome](https://interastra.dev/Interastra-for-Chrome.zip). This is a public desktop competition build. Unzip it, open `chrome://extensions`, enable Developer mode and choose **Load unpacked**. Select the extracted folder that contains `manifest.json`. Disable other Interastra builds in that profile first. Reload YouTube and click **Make interactive** below an authorized lesson. Keep the tab visible while it reads the open player. Chrome may briefly seek and mute playback. **Back** restores the original time.

The public extension has a separate installation identity and saved library. The website and public extension share the public service and overall allowance. Judges with an existing invitation can continue using the [invited build](TESTERS.md) and its separate test pool.

## Competition launcher

For a normal visit, open [interastra.dev](https://interastra.dev/). The Mac launcher is for rehearsing the website and the extension together. In a checkout with Node.js 24+, npm and zip, run `npm ci` and `npx playwright install chromium` once. Double-click **Start Competition.command** or run `npm run competition`. Keep the terminal open until you close the browser. If Node, npm or the project’s Playwright package is missing, double-clicking the shortcut opens the public site in the default browser.

The launcher builds **Interastra for YouTube** in `dist/web-extension`, opens the public site and keeps a dedicated Chrome profile under `.interastra/public-chrome`. This profile has its own saved experiments. Do not distribute it. To check the public connection in a temporary profile or open an authorized timestamp, run either command below. Neither command clicks **Make interactive**.

```sh
npm run qa:competition
npm run competition -- 'https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s'
```

For the older local Codex workflow, use `npm run competition:local -- --chrome` and `npm run qa:competition:local` with the previous test arguments. **Start Interastra.command** still starts the local companion. **Start Oracle.command** opens the private installation.

## Availability

Live requests can run until **December 20, 2026 at 05:00 UTC**, or until the shared allowance runs out. Up to 50 Astra requests per browser or installation per UTC day are available within network, daily, lifetime and rate limits. One experiment can require multiple requests. If generation pauses, try an example, reopen an experiment or use an existing share. Model calls do not fall back to a visitor account or another provider.

See [privacy and permissions](PRIVACY.md) and [operator safeguards](ALLOWANCE.md).

## Automatic retrieval and cache reuse

On December 18, 2026 UTC, the public website in Chrome for Testing 160 opened [MIT at 3:22](https://www.youtube.com/watch?v=d8IDtE-Ea0o&t=202s) with no extension. This source had previously failed on Oracle and was absent from both of its media directories. Chrome saw the second connection, transfer progress and a fresh Gauss’s law experiment. It showed a 960×540 reference frame. Changing the charge changed the diagram, and reopening the saved experiment restored the new setting.

| Clean Chrome run | Time to retrieve the source | Click to interactive | Token cost |
| --- | ---: | ---: | ---: |
| Website, first visit with automatic fallback | 12.467 s | 27.504 s | $0.0959 |
| Public Chrome extension after a browser restart | 1 ms | 14.420 s | $0.0401 |
| Website after redeploying the Oracle service | 3 ms | 14.898 s | $0.0386 |

All three runs used the same 15,782,583-byte Oracle file. Each built a new experiment with audio and one model request. Oracle recorded one fallback attempt. The worker’s temporary directory was empty afterward. Another website profile checked an out-of-range timestamp against the cached duration without a model request. The ZIP matched the public build, needed no player uploads for this lesson and returned to 3:22. A separate simulated retrieval failure in Chrome verified the recovery options.

An isolated Oracle container with networking disabled and only that video mounted read-only recovered frames and audio at both 3:22 and 0:03. This checks media availability if the worker goes offline. A new Astra generation still requires a connection to OpenAI.

In isolated Oracle containers with empty caches, the same automatic fallback retrieved [NASA at 3:15](https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s) in 15.969 seconds and [3Blue1Brown at 7:24](https://www.youtube.com/watch?v=wjZofJX0v4M&t=444s) in 45.421 seconds. Both passed frame and sound checks. Their repeated media lookups took under 2 ms. These two timings measure retrieval alone. The tests cover three authorized videos and do not predict availability or sustained throughput for other sources.

## Measured Chrome results

December 18, 2026 UTC. Chrome for Testing 160 on macOS, a fresh website profile, extensions disabled, no proxy and private Tailscale domains blocked. Timings run from form submission to a painted, interactive model, including network and rendering. These are individual observations. They exclude acquiring the previously prepared sources. Each measured generation below used fresh model output and one GPT-6.3 Astra request. The edit needed one additional request.

| Action | Result | Elapsed | Token cost |
| --- | --- | ---: | ---: |
| 3Blue1Brown at 0:00 | Seven-input softmax at 25:35 with 16 frames and audio | 13.896 s | $0.1430 |
| Pasted timestamp at 7:24 | Place transformers in the deep learning diagram | 16.397 s | $0.0934 |
| Explore moment at 8:42 | Adjust slope and intercept in a house-price regression | 14.365 s | $0.0842 |
| Request slope 2 and an explanation | Applied and restored the edited setting | 3.465 s | $0.0090 |
| Local orbit file, retest | Orbit controls and playable source in Compare | 13.361 s | $0.0163 |
| 0:00 with the reference-frame update | Softmax with a 960×540 source image in Compare | 13.897 s | $0.1430 |
| Public extension on the MIT link at 3:22 before the second connection was available | Gauss’s law, a responsive diagram and return to 3:22 | 21.958 s | $0.0963 |

Costs use API-reported input, cache, cache-write and output counts at the [published standard rates](https://developers.openai.com/api/docs/models/gpt-6.3-astra). They exclude the service’s internal reservation margin. The local retest had a prompt-cache hit. The first local experiment took 14.407 seconds and cost $0.1181. The retest also verified a fix for hidden local playback controls. Both generated a new experiment.

### From the lesson picker

In a separate clean Chrome session, every **Try a lesson** choice filled the input with an untimed link. Each **Make interactive** click started at 0:00 and used a new model response, 16 frames and audio from the prepared source. The result opened beside its 960×540 reference image, responded to a control and restored the setting from Saved. The four choices used five API requests in total. These are individual runs and other clicks may select a different example or need another pass.

| Lesson | Selected experiment | Time to controls | Requests | Token cost |
| --- | --- | ---: | ---: | ---: |
| Orbits | Equal areas at 3:10 | 14.914 s | 1 | $0.1455 |
| Transformers | Softmax at 25:35 | 13.398 s | 1 | $0.0152 |
| Fourier series | Cosine coefficients at 15:35 | 22.996 s | 2 | $0.1895 |
| Waves | Single-slit diffraction at 52:16 | 16.411 s | 1 | $0.1536 |

The lower softmax cost reflects cached API input tokens. The slowest run spent 2.767 seconds sampling and 19.281 seconds on two model requests. It made no additional audio or frame reads. The first run used Chrome Secure DNS. With system DNS a fresh Transformers click took 12.914 seconds and a new Fourier click took 13.916 seconds. Each used one request. The original source frame, sharing, revocation, reloading and a duplicate prompt all worked.

### After adding sample reuse

The next two runs used different clean Chrome profiles after deploying the sample cache. Both started at 0:00 with system DNS and used the same prepared sources. The first profile started with an empty decode cache. The second could reuse the source samples. All eight clicks produced new experiments, each with one model request, 16 frames, audio, comparison, an interactive control and a saved copy. No scene was retrieved from a result cache. The synthetic media check verified byte-identical model inputs before and after sample reuse.

| Lesson | First click | Second profile | First sampling | Reused sampling |
| --- | ---: | ---: | ---: | ---: |
| Orbits | 13.429 s | 9.832 s | 4,172 ms | 10 ms |
| Transformers | 13.399 s | 8.865 s | 4,789 ms | 14 ms |
| Fourier series | 13.394 s | 10.365 s | 2,713 ms | 18 ms |
| Waves | 14.411 s | 11.411 s | 3,481 ms | 16 ms |

The median click-to-interactive time went from 13.414 to 10.099 seconds. Sampling measures the server’s opening survey alone. Model time also varied. The eight runs cost $0.2797 together, with provider input-cache hits. The same number of input tokens reached Astra in each pair. The live Fourier comparison showed the two nonconstant terms summing to 0.637 at the center, consistent with 2/π. Timing a larger set of new sources could yield different results.

### Other checks

- Compared all seven logits with the sampled video frame. Lowering temperature to zero selected the largest logit. All four pre-generated models changed in response to slider input.
- Reopened a generated experiment through its duplicate prompt without another generation. Opened a shared snapshot in a fresh context, reloaded it, revoked the link from the creator’s browser and confirmed the link stopped working.
- Verified the live pause before enabling model calls. A separate rate-limit check returned HTTP 429 on the seventh rapid attempt using out-of-range times. It consumed zero model calls. Saved experiments still opened. The automated service tests exercise daily and lifetime caps and expiry without draining the live allowance.
- Tested the actual static assets with API requests blocked in Chrome. The four examples still opened at 320, 390, 768, 1024 and 1440 CSS pixels. These are simulated viewport widths. Physical phones and other browser engines were not tested.
- The embedded Fourier lesson reported playback progress from 0:37. On two other lessons, deep seeks returned [YouTube player error 5](https://developers.google.com/youtube/iframe_api_reference#onError). Starting playback from zero worked. The recovery control kept 3:15 selected while the restarted player advanced past one second.
- Before the second connection was enabled, the [unstaged MIT link](https://www.youtube.com/watch?v=d8IDtE-Ea0o&t=202s) offered alternatives in 1.881 seconds with no model call. The public ZIP downloaded through the website matched the local build byte-for-byte and connected in a fresh Chrome profile before and after a restart. The extension generated the experiment using samples from the authorized open tab.
- In another test of that original failure, the same link returned in 2.363 seconds with no change to the browser’s request count. Selecting the prepared Transformers lesson directly from that screen filled the form without starting another job. Clicking **Make interactive** generated a fresh softmax experiment in 5.816 seconds with decoded samples available. Compare, saved controls, sharing and revocation passed. The live Fourier player and its controls fit at 1100, 840, 390 and 320 CSS pixels.
- A final clean profile generated an orbit from a local file in 13.422 seconds. The same browser opened 7:24 in 15.929 seconds and generated an 8:42 regression in 15.415 seconds. A natural-language edit changed the slope to 2 in 2.666 seconds. Saved restored the edited value.

## Build and operational checks

Use Node 24 or later, npm, zip and unzip. Run `npm ci`, `npm run check`, `npm test` and `npm run build:web`. The site assets and only the public extension archive are in `dist/web/site`. The isolated backend is `dist/web/service.mjs`. Never expose the server bundle or publish the entire distribution directory.

The operator prepares the [spending ledger](ALLOWANCE.md), Oracle service, restricted credential mount, media image and private network before deploying. `npm run deploy:web -- --check` verifies the release archive locally. `npm run deploy:web` transfers the release to the configured host, checks health and retains the previous container for rollback. This command handles Oracle only.

The edge Worker is in [deploy/web/edge.mjs](../deploy/web/edge.mjs). Bind the [static asset directory](https://developers.cloudflare.com/workers/static-assets/direct-upload/) as `ASSETS` and run the Worker first with HTML rewriting disabled. Use a [VPC service](https://developers.cloudflare.com/workers-vpc/configuration/vpc-services/) binding named `API` for the private Oracle service. Set `EXTENSION_ID` to the public ID in `static/web/identity.json`. Use [custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) for the apex, www redirect and dedicated player host. Keep preview URLs and unrelated development routes off. Verify that the homepage, isolated player, health check and public download respond through HTTPS. The invitation ZIP must remain inaccessible from this site.

To prepare an authorized source from the operator’s machine, use `npm run stage:web -- "YOUTUBE_URL"`. This verifies the complete source, duration, size and transfer checksum. No source media belongs in the repository. The examples are bundled scene data. Operator staging does not preload generated results into a visitor’s saved list.

| Command | Behavior |
| --- | --- |
| `npm run qa:web -- --gallery --play` | Checks live examples, saves, a temporary revoked link, playback and a separate API-outage simulation. No generation. |
| `npm run qa:web -- --paused` | Checks example access and the pause response while the operator has generation paused. |
| `npm run qa:web -- --generate --share --compare` | Uses the live allowance for a fresh 0:00 experiment. Tests a temporary share, comparison and duplicate prompt. |
| `npm run qa:web -- --lessons` | Generates and reopens each lesson from the picker using the live allowance. Add `--only=fourier` to limit it to one choice. |
| `npm run qa:web -- --blocked` | Simulates an unavailable source in Chrome and verifies recovery without generation. To exercise a real unavailable URL, add `"--source=YOUTUBE_URL"`. A real link can use the allowance if retrieval succeeds. |
| `npm run qa:web -- "--source=YOUTUBE_URL" --expect-fallback` | Uses a real, authorized, uncached URL. Checks for a second connection, a new experiment, the reference frame, a working control, a saved copy and another browser’s duration check. Use `--expect-prepared` instead for an already cached source. |
| `npm run qa:web -- --generate --at=444 --moment --edit` | Uses the live allowance for the timestamp, explicit 8:42 moment and edit. |
| `npm run qa:web -- --file` | Uses the live allowance for a local video and tests privacy and playback. |
| `npm run qa:web:extension` | Downloads the public ZIP, checks the hash, installs it and restarts Chrome. Adding `-- --generate "--source=YOUTUBE_URL"` requests a real experiment. Add `--expect-prepared` for a server copy or `--expect-player` for tab sampling. |
| `npm run allowance -- web` | Shows aggregate request counts, outstanding reservations and settled costs for the operator. |

The [judges’ first-click benchmark](OPENINGS.md) covers the separate invited build and unprepared videos. Its results should be reported separately from these prepared web runs.
