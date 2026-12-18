# Running the private Astra Challenge extension

This page is for the host's private profile. Judges and external testers can use the [public HTTPS demo](TESTERS.md) without Tailscale. The two services have separate extension identities, data and usage limits.

## Use the configured installation

Connect both devices to the same Tailscale network. Double-click **Start Oracle.command** on the demo Mac or install **dist/oracle** with **Load unpacked** in Chrome. Disable other Interastra builds in that profile. The launcher opens Chrome and exits. The extension icon opens the **Private server** page with the connection and UTC request count. No local companion process, account chooser or file import is involved.

Only open **Make interactive** for lessons you are authorized to process. Try **Compare** to see the original, **Lesson evidence** to see the visual and spoken evidence, and **Back** to restore the original YouTube time. The source readout shows where Astra sampled the lesson, the requested resolutions and how many frames were returned. A source can have no audio or a read can return only one modality.

## What runs where

- **Chrome** pauses the video and keeps the return time, rate, controls and per-profile edits. It displays a locally bundled, validated scene. A first visit to an unfamiliar video sends no video ID for a saved-count query. The server receives the ID once you request an experiment, request saved scenes or opt into preparation. Subsequent visits can refresh that count.
- **Oracle** runs one isolated Linux container. The API has an allowlist of operations, checks a specific extension origin and verifies a 256-bit capability. It validates video IDs, job leases, read tickets, timestamps, schemas, numerical invariants and control bindings. Only the private Tailscale service on HTTPS port 10443 forwards to the Docker port on 127.0.0.1. No public DNS or inbound public firewall rule is needed.
- **OpenAI** receives the authorized lesson file or timestamped samples from a prepared file or the player, prompt and educational intent. GPT-6.3 Astra is the only model. Its sole media tool is [video_read](https://developers.openai.com/api/docs/guides/tools-video-understanding). Scene text and numbers are validated before display. Edits send the current scene, simulation time, relevant measurements and request with tools disabled. Sliders, simulation, view controls, Undo and cache hits use no model requests.

### Two ways to read a lesson

1. The backend uses a complete, bounded source when one is available. It can run yt-dlp without browser cookies, user configuration or remote plugins, checks the file with ffprobe, and uses FFmpeg for the comparison image. For an automatic opening, FFmpeg decodes samples on demand and keeps the full source available for follow-up reads. Other requests can upload the video. A Files API upload uses `purpose=user_data` and [one-hour expiry](https://developers.openai.com/api/reference/resources/files/methods/create). A matching reference can be reused during that hour. Failed jobs attempt deletion. Responses use `store:false`. This does not change OpenAI’s [data controls](https://developers.openai.com/api/docs/guides/your-data).
2. YouTube can require sign-in from a datacenter. A foreground click can serve Astra's client-side reads from the open, unprotected video. The extension seeks, draws requested crops and frames, and samples audio from the media element while muted. It sends those samples through Oracle and restores the paused position, mute setting and rate. No microphone, surrounding tab, browser cookies, account tokens or system audio are collected. A seek can affect YouTube’s viewing history. Keep the tab visible. Protected video, ad transitions, disabled media capture or interrupted playback can stop a job. This route keeps the requested media in memory and caches the resulting scene and comparison frame. A cached browser scene is identified by video ID, duration and audio presence. If a creator replaces the contents at the same duration, use **Rebuild from source**.

An automatic opening is a default moment request during the first 5% of the lesson, capped at 15 seconds. On a fresh request, Oracle can try a download while Chrome starts sampling the player. The player aims for 12 frames up to 58 seconds after the click, then attempts up to four later samples. It can supply two sound clips of up to 6.5 seconds each. Chrome reads opening audio at three times normal speed with pitch correction off and samples at 48 kHz for a 16 kHz recording on the original timeline. Interastra restores pitch correction as well as the mute setting, speed and position. An available file can supply up to 16 frames and three 6.5-second sound clips across the lesson. Other new player moments start with nearby frames and up to 4.5 seconds of audio.

Astra can request additional intervals at its chosen frame rate, resolution and crop. A slow seek returns only the frames that loaded. If a read fails partway through, the server reports gaps and checks the selected moment against actual frame timestamps. A missing sample never counts as visual or spoken evidence. If no usable evidence remains, the job stops. The initial samples count toward the same read limits.

**Frames + audio** means the initial samples from the player or prepared source were enough. **Video + audio** means native video reads contributed evidence. The evidence panel lists the delivered frames for partial reads and the intervals where audio was available. **Found at** can point to a different time from the click. **Back** always uses the original click time.

The client path uses encrypted reasoning for stateless replay, up to six requests and ten read or metadata calls. Reads are limited to 28 frames per interval, 58 overall, output up to 1920×1080 and 36 seconds of audio in total. The maximum for one sound read is 15 seconds. An out-of-bounds read gets a diagnostic. Each continuation uses API credits and replays earlier input. An invalid experiment may receive one bounded, text-only repair using the same model and existing evidence. There are no automatic provider retries, changes of account or alternative paid models.

### Preparation and limits

**Prepare while watching** starts off. **Cache media on Oracle** prepares only the authorized file. **Cache and find concepts** additionally spends API credits to discover useful concepts. Background processing never seeks through the watch page. If Oracle cannot acquire a file, a foreground click can still use the player.

One job runs at a time. The default server cap is 48 Responses requests per UTC day across this private installation. The cost of each request varies with the amount of media processed. Check [OpenAI usage](https://platform.openai.com/usage) for actual billing. The SDK sends requests only to OpenAI. Missing or denied credentials fail closed. Rate limits temporarily pause work and exhausted quota pauses new model work until the operator resumes it. Saved scenes remain available. Completed media, index entries and pending repair drafts survive a restart. In-flight browser reads are transient.

## Operator setup

The configured installation is already deployed. For a fresh environment, use Node 24+, npm, a Tailscale-connected Linux VM with Docker, Python 3, curl and non-interactive sudo, and a verified SSH host alias named `oracle-vm`. Enable private HTTPS for the tailnet. Use a dedicated OpenAI project key with Files and Responses access for GPT-6.3 Astra. Keep it out of chat, browser code, command arguments and version control. The deploy script reads an existing `OPENAI_API_KEY` from the operator environment on first provision or rotation only.

```sh
npm ci
npx playwright install chromium
npm run deploy:oracle -- --init --provision
node scripts/oracle-client.mjs
```

The deployment sends the isolated runtime recipe, a bundled backend and the provider key over authenticated SSH. It installs the key in a restricted directory as a separate read-only mount. It sends a hash of the private extension capability. It does not copy your Codex home or browser profile. No extension build needs the provider key. Later code-only changes use `npm run deploy:oracle`, which restarts only the dedicated container. Wait for active jobs to finish before replacing it. Use `npm run build:oracle` for extension-only changes and reload the unpacked extension and YouTube tab.

For optional preparation on this Mac, install yt-dlp and FFmpeg, then use the following with a permitted watch URL. The script obtains the video entirely from the URL, verifies the media and transfers it with a checksum. No filename pairing, cookies or model calls are needed.

```sh
npm run stage:oracle -- 'https://www.youtube.com/watch?v=fxgmMg-YnKw'
npm run qa:oracle -- fxgmMg-YnKw 195 --cached
```

Use `npm run qa:oracle:startup` to check the extension connection across a full Chrome restart in a disposable profile. This uses no model requests. Remove `--cached` from the video check for a live run when a timestamp has no saved result. Use `--edit` or `--whole` to exercise a live text edit or a concept index. Cache keys include the source identity and the model, prompt and renderer versions. The demo recording uses a cached orbit scene and one live question.

```sh
npm run record:youtube -- 'https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s' --hosted
```

### Server care

- Data lives under `/srv/interastra/data`. By default, `api-cache` expires after seven days and is capped at 1,600 MiB. The default per-video limit is 320 MiB. Put server-only settings such as `{"budget":48,"cacheMB":1600,"mediaMB":320,"hours":168}` in `config.json` there and restart the service. The orbit, transformer and matrix lessons were staged in 1080p for the private demo. Their scene results were generated through the API.
- To inspect service health, run `node scripts/oracle-client.mjs`. It tests authentication and rejection of forbidden operations without a model call. The extension icon checks the private service. A connected server can still have an unavailable OpenAI project.
- After restoring quota, remove only `/srv/interastra/data/api-paused.json` over SSH and retry the job from YouTube. Leave `api-usage.json` in place. When a poll drops, read-only checks retry using the original job ID. A fresh click checks the cache before spending.
- To clear the private library, stop the `interastra-private` container, move its `api-cache` directory to a private backup, then start the container. Remove the backup after verifying the reset. Expiring OpenAI files have their own one-hour lifetime. Chrome profile storage can be cleared by removing the extension.
- To disable access immediately, run `ssh oracle-vm 'sudo docker stop interastra-private'`. To remove only this private route, run `ssh oracle-vm 'sudo tailscale serve --https=10443 off'`. Preserve any other routes.
- To rotate access, move `.interastra/oracle/pair.json` to a protected backup and run `npm run deploy:oracle`. Load the new private build and remove any older copies. Rotate the provider key independently with `npm run deploy:oracle -- --provision` and revoke the old key after verification.

Keep `dist/oracle`, `.interastra`, screenshots, recordings and private sources off public distribution channels. Anyone on the tailnet with this paired extension can access the shared library and spend the server's credits.
