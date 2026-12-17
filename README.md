# Interastra

Pause a YouTube lesson, click **Make interactive**, and experiment with the diagram on screen. Change a satellite’s launch speed, tilt a plane through a cone, or trace a neural network. When you’re done, return to the same frame.

[Watch the 29-second demo](docs/Interastra-demo.mp4) · [Presentation guide](docs/DEMO.md) · [Measurements and limitations](docs/HANDOFF.md)

![Interastra showing a 32° cutting plane, the resulting ellipse and the controls for the experiment](docs/assets/conic-section.png)

Interastra is a Manifest V3 Chrome extension with a local Node.js companion. Live experiments use GPT-6.3 Astra through a ChatGPT-authenticated Codex CLI on macOS. The model describes a scene as structured data. The companion checks it, then bundled code handles the math and rendering. Moving a slider, rotating a view or stepping through a simulation uses no model calls.

## Try the bundled lessons

With Node.js 24 or newer and npm, run these commands from a terminal.

```sh
git clone https://github.com/Phineas1500/Interastra.git
cd Interastra
npm ci
npm run dev
```

Open the [local player](http://127.0.0.1:47631/). Leave **Analyze with Astra** unchecked and click **Make interactive**. Start with **Cutting a double cone** and change the tilt from 32° to 45°. The ellipse opens into a parabola. The three original narrated lessons include offline examples you can use without a model login or a Chrome extension.

## Enable live analysis on macOS

Use only videos you are authorized to download and analyze. Live mode requires ChatGPT access to GPT-6.3 Astra through Codex. Sign in through the CLI and leave API keys unset. Stop the development server before running setup. From the project root, run the installation steps you still need.

```sh
brew install node ffmpeg deno uv
npm install -g @openai/codex
codex login
codex login status
npm run setup
npm run dev
```

Setup installs the locked npm dependencies, creates a Python 3.13 environment through uv, downloads the Whisper base.en weights and runs preflight. The companion uses a native macOS Codex executable. The usual npm installation is detected. If necessary, set `INTERASTRA_CODEX` to the executable path.

Keep the terminal open. In the local player, check **Analyze with Astra** to generate a scene from a sample, or choose **Use a video file** to try a local MP4 or WebM. The first uncached analysis consumes your ChatGPT allowance.

## Use the extension on YouTube

1. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**.
2. Select **`dist/extension`** inside the cloned repository. Refresh any existing YouTube tabs.
3. Open an authorized desktop watch page. Pause on a diagram and click **Make interactive** beside the Like button. The companion obtains the source automatically for supported videos.
4. Try [Kepler’s laws at 03:15](https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s). Choose **Circular** and compare the distances traveled in two one-hour intervals. Drag to tilt the view and press Play. **Back to 03:15** returns to the saved position.

The companion listens on IPv4 loopback. The build pairs the extension automatically. Keep `.interastra/` and `dist/` private. Rebuild on each Mac. After a rebuild, click **Reload** on the extension card and refresh the watch page. On later launches, double-click **Start Interastra.command** or run `npm run dev`.

### Optional temporary Chrome profile

With the companion running, use a second terminal in the repository to launch Chrome for Testing with Interastra already loaded. The optional timestamp cues the video and pauses it. The preview waits for your click.

```sh
npx playwright install chromium --no-shell
npm run preview -- 'https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s'
```

Without a URL, `npm run preview` opens the local player. Closing the preview discards its temporary Chrome profile. The companion keeps its own cache.

## Runtime and privacy

**The tested input path uses FFmpeg frames and a timestamped local Whisper transcript.** Codex CLI 0.174.0 did not deliver native MP4 video or audio in the input probe. FFmpeg seeks the selected frame and samples context from up to 72 seconds before it. Near the start it can use a few seconds of later context. The companion gives GPT-6.3 Astra the images, absolute times, transcript, scope and optional request. A silent or untranscribed source is marked accordingly. A follow-up sends the current scene, elapsed time and your question or change. The current implementation does not send raw video or raw audio to the model.

Use only material you are authorized to download and analyze. There is no background download or analysis by default. For a supported watch URL, the service constructs a YouTube URL only from a validated video ID. It runs yt-dlp with configuration, plugin directories, cookies and remote components disabled. Short clips use section downloads via FFmpeg where practical. Some formats and sites still require more transfer. The service never borrows the browser's sign-in. If acquisition fails, use an authorized file.

Live jobs check `codex login status` for ChatGPT and run `codex exec -m gpt-6.3-astra` with structured output, ephemeral sessions, user configuration ignored, standard login enforced and an allowlisted process environment. No API key, SDK billing path, separate model provider or automatic paid retry is configured. Interastra cannot inspect the balance or override billing choices on the ChatGPT account. The local request cap is a separate ceiling. On a reported allowance or rate limit it persists a pause, keeps completed media, transcripts, index chunks and scenes, and stops launching model jobs. Cached scenes and offline examples still work. Once the allowance has reset, run the following and click **Retry**.

```sh
npm run lab -- resume
```

The service runs the native macOS Codex binary under an outer process policy that blocks spawning unrelated programs. Shell and unified execution, code-mode host, computer use, apps, hooks, plugins and web search are disabled. Output is data. No code supplied by a video or model is evaluated. The extension worker owns the local pairing token. YouTube receives neither that token nor Codex credentials. The page cannot use the companion as a general fetch or file bridge.

For an opt-in video, choose **▾ → Prepare while watching**. **Cache media locally** warms the full file on the current and subsequent visits. **Cache and find concepts** additionally consumes ChatGPT requests for a bounded index. **Off** revokes that video's opt-in. These settings live in the extension profile. Indexing samples overlapping 180-second ranges and saves each completed chunk. Explicit whole-video runs process up to eight new ranges at a time. Use **Index next section** for longer lessons. A foreground click takes priority at the next background chunk boundary. Exact scene hits bypass the job queue.

## Interaction

- **Make interactive** captures the lesson, pauses it, and opens the workspace. The chevron offers a timestamp, a whole-video index, a custom request and preparation settings. Custom requests capture the time before typing. Enter submits, Shift+Enter adds a line and Escape closes. Once this tab has a relevant nonprivate analysis, up to three suggested requests appear. Selecting one fills the field. Reopen preparation settings to see progress, completion or a failure.
- Drag or use arrow keys on the canvas. Scroll or use + and − to zoom the spatial views. Change sliders with the keyboard. Controls, reset, undo, playback and training run locally. The title opens related concepts or evidence. The square video icon opens the frame and supporting observations. The four-corner icon toggles focus view.
- Use **What would you like to change?** for a question or typed change. The original experiment remains available through Reset. Small changes keep the camera. The menu includes title editing, source jump, rebuild and validated scene import/export. A portable JSON file contains the scene and a timestamp. Review visible text and labels before sharing them. Raw media, source paths, account credentials and request fields are excluded.
- **Escape** closes the innermost view. Returning restores the original position, speed and play/pause state if the same lesson is still mounted. **Go to** jumps explicitly to the displayed concept instead.

## Sources and limits

No mapping is needed for an authorized, supported YouTube link. Optional overrides are in `.interastra/config.json`. See [config.example.json](config.example.json). If a local source starts 80 seconds into the full lesson, associate it using the original video ID and offset. Restart the companion after editing the configuration.

```sh
npm run map -- EXAMPLE1234 "/absolute/path/to/your-excerpt.mp4" 80
npm run map -- EXAMPLE1234 --remove
```

For creator-provided direct media, first configure an exact trusted hostname in `hosts`, then run the same command with an HTTPS URL. Every redirect is rechecked. Only public IPv4 connections on HTTPS port 443 with accepted video content types are allowed. Alternatively, after a failed YouTube request select **Use a video file** and opt to remember the original. Remembered file overrides take priority over config, then configured paths or hosts, then YouTube.

| Setting | Default | Meaning |
| --- | ---: | --- |
| mediaMB | 320 | Limit for a single acquired file |
| cacheMB | 1200 | Disk target, pruned when idle |
| hours | 168 | Cache lifetime |
| budget | 48 | Local model invocation cap per UTC day, including repairs |
| chunkLimit | 2 | Maximum new chunks in a background index pass |
| modelSeconds | 135 | Timeout per Codex invocation |
| whisper | base.en | Local checkpoint, primarily for English |

One uncached job runs at a time in the service. Use a single companion. Foreground requests join identical work. Cache keys include the file fingerprint, range, moment, private intent, selection and version information. For default clicks, a previously analyzed frame within the same second may be reused after an FFmpeg image-difference check. A local comparison can run alongside a busy queue. The evidence panel reports this reuse, time to interactive controls, companion processing time and model call count. Private requests, selected concepts and explicit fresh runs skip the nearby-frame optimization. Session-only modifications are stored separately in the isolated view and can be reset.

To clear local cached files, remembered uploads and analysis, close active workspaces and choose **Clear data** in the [player](http://127.0.0.1:47631/). Configuration, the local pairing, usage accounting and YouTube opt-ins are separate. Close the corresponding tabs to discard their session storage. For a fresh single result choose **More options → Rebuild from source**. A fresh run can reacquire media and spend another ChatGPT request.

## Checks and troubleshooting

```sh
npm run build
npm run preflight
npm run check
npm test
npm run browser
npm run qa
```

Build before the tests. Unit tests require FFmpeg and ffprobe. The browser checks require Chrome for Testing as installed above. The browser command uses a separate mock on ports 47632 and 47633 with no live model. The QA command expects the companion on 47631 and the live-mode dependencies. See [the test report](docs/HANDOFF.md) for optional live commands. Do not load `dist/mock` or `dist/testing` as the normal extension.

The three original MP4s are included. To regenerate them or repeat the media probe, install eSpeak with `brew install espeak`. Run `npm run samples` to replace the sample videos and change their cache fingerprints. Run `npm run probe` for a live check using one visual clue and two spoken clues. The probe uses the ChatGPT allowance.

- **Companion offline** — start `npm run dev` and visit the player. If the port is busy, check whether the player already opens. Reload the extension after rebuilding or rotating its pairing.
- **No button** — refresh a regular desktop watch page, finish any ad and check that the player has loaded a finite-duration video. Look below the player on a narrow page. Shorts and live broadcasts are excluded.
- **Source unavailable** — try a timestamped YouTube link. Update only the project downloader with `uv pip install --python .venv/bin/python --upgrade 'yt-dlp[default]'`. Access restrictions require an authorized local original.
- **No model access** — run `codex login status` and `npm run preflight`. Use `codex login` with ChatGPT if needed. Login alone does not guarantee Astra access. Try the offline examples when unavailable.
- **Low-quality speech or unsupported subjects** — inspect the evidence and assumptions, choose a clearer timestamp or give a focused request. The service supports bounded mathematical models and labeled diagrams, with one validation repair. It does not generate arbitrary executable simulations.

Implementation references include the [Codex CLI](https://developers.openai.com/codex/cli/reference/), [configuration](https://developers.openai.com/codex/config-reference/), [Chrome isolated content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts), [service-worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle), [extension network requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests), [MV3 guidance](https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements) and [YouTube terms](https://www.youtube.com/static?template=terms). Runtime claims above use the local probes described in the handoff.
