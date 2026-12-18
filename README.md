# Interastra

[**Open Interastra in your browser**](https://interastra.dev/) · [Browser guide and measured results](docs/WEB.md) · [Optional Chrome download](https://interastra.dev/Interastra-for-Chrome.zip)

Turn a video lesson into a working experiment. Change a satellite’s launch speed, adjust softmax temperature or combine waves. No account, installation, API key or private network is required on the website.

[Watch the 30-second demo](docs/Interastra-demo.mp4) · [Presentation guide](docs/DEMO.md) · [Opening speed](docs/OPENINGS.md) · [30-click reliability test](docs/RELIABILITY.md) · [Handoff](docs/HANDOFF.md)

![Interastra showing a 32° cutting plane, the resulting ellipse and the controls for the experiment](docs/assets/conic-section.png)

GPT-6.3 Astra describes a scene as structured data. The website and extension validate it, then run the math and rendering locally. Moving a slider, rotating a view, stepping through a simulation and reopening an experiment use no model calls.

## Try it on the web

1. Open [interastra.dev](https://interastra.dev/). Move the slider on any of four pre-generated examples. These work even when live generation is paused.
2. Choose **Try a lesson**, paste a YouTube link you have permission to analyze, or open a video file. Click **Make interactive** for a link. At the beginning, Astra looks for a highlight. A timestamp such as `&t=444s` focuses on a particular part.
3. Choose **Compare** to check the source or explore another moment. Describe a change to the controls, or open **Saved** to resume your work. **Share** creates an optional, revocable snapshot of a YouTube experiment.

The website checks its media cache first. If the hosting server cannot retrieve an authorized public video, a [private download worker](docs/SOURCE.md) can try a second connection automatically. Visitors need no setup. Some links can still play in an embed while retrieval fails. In that case, use an authorized file or the [public Chrome extension](docs/WEB.md#optional-chrome-extension) on YouTube. The competition host covers a limited number of live requests. See [data handling](docs/PRIVACY.md) and [service limits](docs/WEB.md#availability).

## Use the public release on YouTube

[Download Interastra for Chrome](https://interastra.dev/Interastra-for-Chrome.zip), unzip it and load the extracted folder in `chrome://extensions` with Developer mode enabled. From this repository, `npm run build:web` creates the same extension in **`dist/web-extension`**. The extension card says **Interastra for YouTube**. The website and this extension use the hosted Astra API. Neither needs a local server, ChatGPT sign-in or a visitor API key.

**Switching from a local install?** If you see “Companion unavailable” or “Run npm run dev”, disable the older **Interastra** extension, leave **Interastra for YouTube** enabled and reload open YouTube tabs. Select the toolbar icon to check for **Demo connected**. The old library stays with the local installation. The public extension and website each have a separate saved list.

For a competition walkthrough on a development Mac, double-click **Start Competition.command**. With the development tools installed, it opens the website in a dedicated Chrome for Testing profile with the public extension loaded. The [browser guide](docs/WEB.md#competition-launcher) covers setup, checking the connection and opening a specific lesson.

## Judges and invited testers

Open the full invitation link from your host and download **Interastra.zip**. In desktop Chrome, unzip the archive, open `chrome://extensions`, turn on **Developer mode** and choose **Load unpacked**. Select the folder containing `manifest.json`. Disable any older Interastra build in that profile. The welcome page should say **Demo connected**. Reload any YouTube tabs that were open during installation. For an existing invitation install, replace the files in its existing folder with the new ZIP contents and click **Reload** on the extension.

The demo uses ordinary HTTPS. There is no VPN, ChatGPT sign-in, API key entry, desktop companion or file pairing. A host-provided example appears on the welcome page while it is cached. Open the example or another authorized lesson and click **Make interactive**. For an existing scene, choose **Reopen**. A click at the start can find a later example. Interastra can read timestamped frames and short clips of original sound from the open player while Oracle checks the source. Astra can request more samples. Keep the tab visible while a new experiment is being generated. **Lesson evidence** shows what loaded and **Back** returns to the original time. See [testing and access limits](docs/TESTERS.md).

In the [public 0:00 test](docs/OPENINGS.md), all ten new experiments were ready in 13.84–18.04 seconds. These measurements cover a single Mac and network. Wider seeks stalled in all ten runs, so selection used evidence from the first minute.

**For the host** — share the link in `dist/Interastra-invitation.txt` or attach `dist/Interastra.zip` directly. Each grants limited demo access. Keep the link and ZIP out of public repositories. The OpenAI key stays on Oracle.

## Owner’s private build on Oracle

For the original private library, connect to the private Tailscale network. On the configured Mac, double-click **Start Oracle.command** to open a dedicated Chrome for Testing profile. In an existing Chrome profile, disable older Interastra builds first, then open `chrome://extensions`, enable Developer mode, choose **Load unpacked** and select **`dist/oracle`**. Click the extension icon to check the connection.

Open the [satellite lesson at 03:15](https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s) and click **Make interactive**. Choose **Compare**, drag across the source frame, then select **Circular**. Both one-hour distances become equal. Enter a follow-up or return to the original frame with **Back**.

This private build uses the server owner's OpenAI API credits. It requires no ChatGPT sign-in, key entry in Chrome, local companion or manual import. The [native video tool](https://developers.openai.com/api/docs/guides/tools-video-understanding) lets GPT-6.3 Astra choose its own intervals, sound, frame rates, crops and resolutions. Expand **Lesson evidence → video reads** to see what happened.

Use only videos you have permission to process. Oracle tries an authorized download with yt-dlp and FFmpeg. A foreground request can use the unprotected video in the tab. At the opening, the player can start sampling while the server checks the download. Interastra briefly seeks through muted playback and restores your place. Keep the lesson open. A background preparation request never plays the tab.

**Keep the private folder and pairing private.** The browser contains a revocable service token. The OpenAI key remains on Oracle. A copy of this extension on the private network can use the server's allowance and see the shared experiments. Keep it out of public releases, submissions and source archives. See [deployment, privacy, limits and recovery](docs/ORACLE.md) and the [live test report](docs/HANDOFF.md#private-oracle-build).

## Other builds

The portable ChatGPT edition and the local companion have separate billing, media and storage behavior. Neither automatically switches to the Oracle backend.

### Manual video handoff in the portable and development editions

On an authorized YouTube lesson, open the arrow beside **Make interactive** and choose **Analyze video and audio**. This works even if Interastra itself is signed out. Enable **Use video and audio for new scenes with Make interactive** to keep this choice in the Chrome profile. Saved scenes are checked first.

1. In standalone Chrome, choose **Open Codex** to start a draft and attach the authorized MP4 or WebM. Alternatively, use **Copy prompt** and paste it alongside the video in ChatGPT Work.
2. With the paired Mac companion, choose **Prepare MP4** first. It obtains a supported YouTube video with yt-dlp, checks the duration and audio with FFmpeg tools, and caches it. The **Open Codex** draft includes the prepared file’s local path. Review the prompt and send it yourself in GPT-6.3 Astra. If the app cannot read the path, attach the file. **Copy prompt** omits the local path.
3. Paste the JSON response into Interastra or use **Open JSON**. Choose **Review scenes**, check the timestamps and previews, then **Save and open**. The importer checks the video ID, duration, timeline, controls and numerical model. Imported results remain labeled. This check cannot authenticate their author or factual accuracy.
4. Try **Make interactive** at the opening, during a covered section and directly at the experiment. The original time stays on **Back**. The evidence button shows where the visuals and audio came from. **Explore this moment** requests the current frame without jumping to a highlight.

[Astra Video Understanding](https://help.openai.com/en/articles/20001708-analyze-uploaded-videos-with-video-understanding) runs in an eligible ChatGPT Work or Codex chat. The [desktop link](https://learn.chatgpt.com/docs/app/commands) opens a draft. Review and submission stay with the user. The extension does not read chat history, sign-in cookies or credentials from that app. The external chat follows its own plan limits and privacy settings. Keep additional credit use disabled. There is no automatic retry through a paid endpoint.

The direct [Sign in with ChatGPT integration](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) currently supports the separate still-frame workflow. The portable build uses the handoff above for video and audio. After an import, opening its saved experiments and changing their controls run locally.

## Install the standalone Chrome extension

The standalone build needs desktop Chrome 125 or newer and an [eligible ChatGPT plan](https://developers.openai.com/siwc/quickstart) with access to Astra. No terminal, local server, Codex installation or API key is required to use the packaged extension. This is an unpacked preview. It has not been submitted to the Chrome Web Store.

1. Extract **Interastra-Chrome.zip** into a folder you can keep. If you have the developer build, use **`dist/standalone`** directly.
2. Disable any older Interastra extension in the same Chrome profile. In `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select the folder containing `manifest.json`. See [Chrome’s loading guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked).
3. The welcome tab opens automatically. Try the plane tilt slider offline or choose **Continue with ChatGPT**. Complete sign-in on OpenAI’s site and allow plan usage. To stay within the included allowance, keep credit use off for Interastra in [ChatGPT usage settings](https://chatgpt.com/settings/usage). Interastra cannot read or change this setting.
4. Choose **Open YouTube** or refresh an already-open watch page. Pause a video you have permission to analyze on a clear diagram and click **Make interactive** beside Like. For example, try [Kepler’s laws at 03:15](https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s). If you started sign-in from a lesson, choose **Return to lesson** and **Retry**. Sign-in alone never starts a model request.

**Stay signed in.** On a private device, open Interastra from the Chrome toolbar after signing in. Turn on **Stay signed in** and save the new encrypted `.iasession` file in a private folder outside the extension. Keep the file in place. If asked after a restart, choose **Resume session** and allow access to that file. When Chrome offers **Allow on every visit**, choose it for automatic restore. You can still reopen saved experiments while signed out.

Each Chrome profile has separate registrations and a scene library. Only the selected account can stay signed in. Switching accounts, signing out or turning the switch off removes the file’s key. On a shared computer leave the switch off. See [how the session is protected](docs/PRIVACY.md#stay-signed-in).

**Updating an unpacked copy.** Keep the same Chrome profile and extension folder. Replace the extension files there, click **Reload** for Interastra in `chrome://extensions` and refresh open lesson tabs. Version 0.2 kept sign-in in memory, so sign in once after upgrading before turning on **Stay signed in**.

**What goes to Astra.** Browser mode uses a video frame and available timed captions. The evidence label shows **Frames only** or **Frames + captions**. The [ChatGPT plan route](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) currently accepts still images and text for this use. It receives no raw video or audio. When you ask for a change, it receives the current simulation and request. Protected media, ads and live streams are unavailable. If no captions appear, try turning on YouTube captions before pausing.

**Optional preparation.** Choose **Prepare while watching → Include recent context** for a specific video to keep a rolling 72 seconds of sampled frames and visible captions in tab memory. Choose **Off** to discard the buffer. **Explore entire video** samples up to ten points by seeking in the paused player, then returns to your original position. Short events can be missed.

**Plan usage.** The extension checks for GPT-6.3 Astra before sending a generation. It uses [OpenAI’s plan-authorized Responses endpoint](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) directly from the extension. No alternate model or billing method is configured. A reported limit pauses model requests across restarts. Check **Manage usage**, then choose **Resume after reset** and retry manually. Read the [privacy and permissions guide](docs/PRIVACY.md) and [verification notes](docs/HANDOFF.md#standalone-chrome-preview) before distributing the preview.

### Build the portable ZIP from source

Developers need Node.js 24+, npm and the `zip` utility. From the source directory run the following commands.

```sh
npm ci
npm run build:standalone
```

Share only `dist/Interastra-Chrome.zip` or its exact unpacked contents. The build creates a fresh archive from bundled files with no local registration, profile, media or pairing secret. Keep the rest of `dist/` and `.interastra/` private.

## Optional macOS companion

Use the separate desktop edition for the local video player, file import, yt-dlp downloads, FFmpeg sampling, local Whisper transcription or an existing Codex sign-in. Its media cache, sessions and scene library are separate from the standalone build. Use only one edition in any given Chrome profile.

### Try the bundled lessons

With Node.js 24 or newer and npm, run these commands from a terminal.

```sh
git clone https://github.com/Phineas1500/Interastra.git
cd Interastra
npm ci
npm run dev
```

Open the [local player](http://127.0.0.1:47631/). Leave **Analyze with Astra** unchecked and click **Make interactive**. Start with **Cutting a double cone** and change the tilt from 32° to 45°. The ellipse opens into a parabola. The three original narrated lessons include offline examples you can use without a model login or a Chrome extension.

## Enable live analysis on macOS

Use only videos you are authorized to download and analyze. Live mode requires the Codex CLI and a ChatGPT account with access to GPT-6.3 Astra. Stop the development server before running setup. From the project root, run the installation steps you still need.

```sh
brew install node ffmpeg deno uv
npm install -g @openai/codex
npm run setup
npm run dev
```

Setup installs the locked npm dependencies, creates a Python 3.13 environment through uv, downloads the Whisper base.en weights and runs preflight. The companion uses a native macOS Codex executable. The usual npm installation is detected. If necessary, set `INTERASTRA_CODEX` to the executable path.

### Sign in with ChatGPT

Keep the terminal open. If Codex is already signed in with ChatGPT on this Mac, Interastra uses that connection by default. Otherwise you can sign in directly from Interastra.

1. Open [ChatGPT account](http://127.0.0.1:47631/account) from the local player’s settings or the arrow beside **Make interactive** on YouTube.
2. Choose **Continue with ChatGPT**. Sign in on OpenAI’s page and approve plan usage for Interastra. If you previously approved only identity access, choose **Enable plan usage**.
3. Return to your lesson and choose **Retry** if a request was waiting. You can also turn on **Analyze with Astra** for a sample or choose **Use a video file** for an authorized MP4 or WebM.

[Sign in with ChatGPT](https://developers.openai.com/siwc/quickstart) supports plan usage for eligible Plus and Pro accounts. Astra availability depends on the account. Interastra has no separate paid plan and accepts no API keys. For subscription-only usage, keep credit use off for Interastra in [ChatGPT usage settings](https://chatgpt.com/settings/usage). Interastra cannot read or change that setting.

All browsers paired with this companion share the selected account, cached scenes and local usage limits. **Sign out** clears that connection’s local tokens and requests revocation. **Disconnect** on the Codex row only disconnects Interastra. Neither action switches to another account. Signed-out users can still open cached experiments and bundled examples. To use the CLI login instead, run `codex login` with ChatGPT, check `codex login status` and select **Use Codex** if needed.

## Use the companion edition on YouTube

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

## Companion runtime and privacy

**Mac companion only.** On the tested Mac, the newer bundled Codex runtime accepts native sound clips and time-aligned FFmpeg frames for moment generation. The older CLI 0.174.0 supported the labeled fallback of FFmpeg frames and a timestamped local Whisper transcript. FFmpeg seeks the selected frame and samples context from up to 72 seconds before it. Near the start it can use a few seconds of later context. The companion gives GPT-6.3 Astra the images, absolute times, transcript, scope and optional request. A silent or untranscribed source is marked accordingly. A follow-up sends the current scene, elapsed time and your question or change. The fallback path sends neither a full video nor raw audio. The private API build uses a separate native video path.

Use only material you are authorized to download and analyze. There is no background download or analysis by default. For a supported watch URL, the service constructs a YouTube URL only from a validated video ID. It runs yt-dlp with configuration, plugin directories, cookies and remote components disabled. Short clips use section downloads via FFmpeg where practical. Some formats and sites still require more transfer. The service never borrows the browser's sign-in. If acquisition fails, use an authorized file.

Both connections run `codex exec -m gpt-6.3-astra` with structured output, ephemeral sessions, user configuration ignored and an allowlisted process environment.

- **Codex on this Mac** checks `codex login status` for ChatGPT and enforces ChatGPT login in the CLI.
- **Continue with ChatGPT** uses [OpenAI’s local open-source sign-in flow](https://developers.openai.com/siwc/token-sharing-open-source/sign-in). The companion checks the signed identity, plan permissions and Astra availability. An isolated CLI gets a one-use loopback ticket. The companion forwards only the lesson request, selected images and output schema to the [ChatGPT plan Responses endpoint](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) with streaming on and storage off. The OAuth credentials stay in the companion’s private `.interastra/chatgpt.json` file. Keep this directory private. The extension only sees connection status.

There is no automatic fallback to another account, model or billing method. A reported usage limit pauses model work across restarts and preserves completed media, transcripts, index chunks and scenes. Choose **Manage usage** to check the limit. Once it resets, select **Resume after reset** on the account page or run `npm run lab -- resume`, then **Retry** in the lesson. The local daily request cap is separate.

The service runs the native macOS Codex binary under an outer process policy that blocks spawning unrelated programs. Shell and unified execution, code-mode host, computer use, apps, hooks, plugins and web search are disabled. Output is data. No code supplied by a video or model is evaluated. The extension worker owns the local pairing token. YouTube receives neither that token nor Codex credentials. The page cannot use the companion as a general fetch or file bridge.

For an opt-in video, choose **▾ → Prepare while watching**. **Cache media locally** warms the full file on the current and subsequent visits. **Cache and find concepts** additionally consumes ChatGPT requests for a bounded index. **Off** revokes that video's opt-in. These settings live in the extension profile. Indexing samples overlapping 180-second ranges and saves each completed chunk. Explicit whole-video runs process up to eight new ranges at a time. Use **Index next section** for longer lessons. A foreground click takes priority at the next background chunk boundary. Exact scene hits bypass the job queue.

## Interaction

- **Make interactive** pauses the lesson at your click. An exact match or a visually verified frame in the same second opens immediately. If saved analysis or an existing lesson index identifies the same concept, choose **Reopen** or **Create another version**. This also works when selecting a concept from the whole-video list. A new version uses the active build’s model allowance and keeps the original available.
- If the topic is unclear, a save within 10 seconds still offers **Reopen** and **Create at**. Otherwise the one-click flow continues. Recognition depends on the portions already analyzed. A moment generally covers the previous 72 seconds and only a fraction of a second ahead, so later unindexed footage may still produce a similar experiment.
- The number on the history button counts entries after grouping. When several versions cover one concept, choose its row to see each timestamp, preview and settings. The open version is labeled **Current**. The group stays together even if an intentional variation gets a different title.
- **Saved scenes** opens from the history icon beside the main button or from the chevron menu. Choose a thumbnail at any point in the video. For example, you can reopen a 3:15 scene from 3:45 and **Back to 03:45** will return you to your place. To seek to the earlier time instead, use **Lesson evidence → Go to 03:15**. Reopening never starts a generation, even if the selected scene has expired.
- While an experiment is open, the chevron menu and history button still work. Press Escape or click outside a popup to return to the same experiment with your adjustments and unsent edit intact. Switching to another saved scene keeps the original return time.
- The chevron also offers an entire-video index, custom requests and preparation settings. Custom requests capture the time before typing. Enter submits, Shift+Enter adds a line and Escape closes. Once this tab has a relevant nonprivate analysis, up to three suggested requests appear. Selecting one fills the field. Reopen preparation settings to see progress, completion or a failure.
- When a frame is available, choose **Compare** and drag the divider or move it with the arrow keys. The left side shows the lesson frame and the right side shows the experiment. Press Escape to close the comparison. It uses the existing frame and keeps your adjustments.
- Drag or use arrow keys on the canvas. Scroll or use + and − to zoom spatial views. Select the zoom percentage to restore the original camera. The four-corner icon toggles focus view.
- Select a number beside a slider to type a value. Press Enter to apply it or Escape to discard it. The triangle below a changed slider restores its starting value. Arrow keys change a slider by one step, or ten with Shift. Controls, reset, undo, playback and training run locally.
- The title opens related concepts or evidence. Select the source thumbnail or **Evidence & assumptions** to see the input method, supporting observations and timing. The extension follows YouTube’s theme. The local player follows the browser’s theme.
- Use **What would you like to change?** for a question or typed change. The original experiment remains available through Reset. Small changes keep the camera. The menu includes title editing, source jump, rebuild and validated scene import/export. A portable JSON file contains the scene and a timestamp. Review visible text and labels before sharing them. Raw media, source paths, account credentials and request fields are excluded.
- **Escape** closes the innermost view. Returning restores the original position, speed and play/pause state if the same lesson is still mounted. **Go to** jumps explicitly to the displayed concept instead.

## Companion sources and limits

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

The YouTube extension asks the loopback companion for a count. Matching and grouping use existing local data only. They do not download media, start background preparation, record watch history or send anything to Astra. The extension renders thumbnails from validated scene data. The list includes default scenes and newly saved concept selections for the same video and source. Private custom requests and their indexes stay separate. Original scenes last until the source changes or the cache expires, is pruned or is cleared. Slider and title changes stay in the current tab. The companion must be running to browse or reopen scenes.

To clear local cached files, remembered uploads and analysis, close active workspaces and choose **Player settings → Clear data** in the [player](http://127.0.0.1:47631/). Configuration, the local pairing, usage accounting and YouTube opt-ins are separate. Close the corresponding tabs to discard their session storage. For a fresh single result choose **More options → Rebuild from source**. A fresh run can reacquire media and spend another ChatGPT request.

## Checks and troubleshooting

```sh
npm run build
npm run preflight
npm run check
npm test
npm run qa:package
npm run qa:standalone
npm run qa:session
npm run browser
npm run qa
npm run qa:ui
npm run qa:signin
```

Build before the tests. Unit tests require FFmpeg and ffprobe. The browser checks require Chrome for Testing as installed above. The browser command uses a separate mock on ports 47632 and 47633 with no live model. The QA command expects the companion on 47631 and the live-mode dependencies. The UI check uses the local player with intercepted model requests for keyboard navigation, comparison, themes, cancellation and eight viewport sizes. See [the test report](docs/HANDOFF.md) for optional live commands. Do not load `dist/mock` or `dist/testing` as the normal extension.

The package check extracts the production ZIP and tests first launch offline. Add `-- --handoff` to check the public OpenAI sign-in form without entering credentials. The standalone and desktop sign-in checks use disposable Chrome profiles and simulated identity and plan services. Run `npm run qa:session` to test browser restarts, token rotation and sign-out with a simulated persistent file grant. Run each browser suite separately since they use the same local ports. Never load `dist/standalone-test`, `dist/mock` or `dist/testing` as an everyday extension.

To verify real file permission prompts with a simulated account, run `npm run qa:standalone -- --native-session`. Save the suggested file in the temporary directory printed by the script. Grant access only to that test file and choose **Allow on every visit** when offered. The script expects automatic access by the fourth restart and removes its temporary directory at the end.

The three original MP4s are included. To regenerate them or repeat the media probe, install eSpeak with `brew install espeak`. Run `npm run samples` to replace the sample videos and change their cache fingerprints. Run `npm run probe` for a live check using one visual clue and two spoken clues. The probe uses the ChatGPT allowance.

- **Companion offline** — start `npm run dev` and visit the player. If the port is busy, check whether the player already opens. Reload the extension after rebuilding or rotating its pairing.
- **No button** — refresh a regular desktop watch page, finish any ad and check that the player has loaded a finite-duration video. Look below the player on a narrow page. Shorts and live broadcasts are excluded.
- **Source unavailable** — try a timestamped YouTube link. Update only the project downloader with `uv pip install --python .venv/bin/python --upgrade 'yt-dlp[default]'`. Access restrictions require an authorized local original.
- **No model access** — check [ChatGPT account](http://127.0.0.1:47631/account), plan permission and `npm run preflight`. Login alone does not guarantee Astra access. Try the offline examples when unavailable.
- **Low-quality speech or unsupported subjects** — inspect the evidence and assumptions, choose a clearer timestamp or give a focused request. The service supports bounded mathematical models and labeled diagrams, with one validation repair. It does not generate arbitrary executable simulations.

The sign-in button works with text alone. For a branded build, place [OpenAI’s ChatGPT button mark](https://github.com/openai/sign-in-with-chatgpt-devkit/blob/main/assets/brand/chatgpt-button-black-21.svg) in `static/chatgpt-button-black-21.svg` before building.

Implementation references include the [Codex CLI](https://developers.openai.com/codex/cli/reference/), [configuration](https://developers.openai.com/codex/config-reference/), [Chrome isolated content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts), [service-worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle), [extension network requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests), [MV3 guidance](https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements) and [YouTube terms](https://www.youtube.com/static?template=terms). Runtime claims above use the local probes described in the handoff.
