# Interastra privacy and permissions

## Website and public extension 0.7.0

[Interastra](https://interastra.dev/) is available without an account. Opening the site checks availability. The four bundled experiments, their controls and saved browser experiments work without generation. Use only material you have permission to analyze. Share links are optional.

**When you request an experiment.** The site sends a validated YouTube ID and position to the hosted service through Cloudflare. The service can retrieve and cache an authorized source. It decodes selected frames and sound with FFmpeg and sends samples through the host to OpenAI. GPT-6.3 Astra can request additional samples. A local file stays on your computer. The site uses a random file handle and sends samples from the file. It does not send its name, use the microphone, capture your screen or request YouTube credentials. A typed change sends the current experiment, its position and your message. Avoid confidential information.

**If the server cannot retrieve a YouTube video.** For eligible website requests, the operator can try a second, privately connected device. It receives just the video ID and one-time request authentication. It retrieves the public lesson signed out, passes the file back to the server and removes its temporary copy. YouTube sees the connection of the device making that request. The device gets no visitor IP address, timestamps from the video, browser cookies, prompts, local files, generated experiments or model credentials. See [how source retrieval works](SOURCE.md).

**Playback and comparisons.** The embedded player runs separately on the player subdomain and uses YouTube’s privacy-enhanced embed. Opening a player contacts YouTube and shares the video ID, start position and normal network information with that service. The player communicates timing and playback status. The site cannot read YouTube media from it. A new experiment can show a single JPEG near the selected moment in the requesting tab. This reference image is omitted from browser saves, changes and public share links.

**Storage.** Local storage keeps saved experiments and their settings until you remove them or clear site data. A secure, HTTP-only first-party cookie identifies the browser for up to 30 days. The server can retain sources, reference frames, experiments and interrupted work for up to seven days. Source media can be reused across visitors. The server uses pseudonymous browser and network identifiers for rate limits and a durable record of usage counts and costs for the spending cap. See [OpenAI data controls](https://platform.openai.com/docs/guides/your-data) and [Google’s privacy policy](https://policies.google.com/privacy).

**Sharing.** Selecting **Create link** stores the scene, current settings, YouTube ID, timestamp and attribution for up to 30 days. Anyone with the URL can access that snapshot. It excludes video and image files, prompts, edit history and credentials. File-based experiments cannot be shared. Under **Saved → Manage shared links**, revoke links before clearing browser data. Revoking a link stops subsequent opens. It cannot remove someone else’s saved copy.

**Public Chrome extension.** The [optional download](https://interastra.dev/Interastra-for-Chrome.zip) adds controls on YouTube. Its storage permission supports settings and a per-installation identity. Its host permissions cover YouTube and the public service. Playback sampling may temporarily seek, mute or change playback speed. The extension restores playback settings and returns to your position. Watching alone does not enable background preparation. The website and extension have separate saved libraries. Both use the same limited public allowance. The invited and private editions below use different services.

## Invited tester edition 0.6.4

The hosted demo connects through Cloudflare over public HTTPS to a dedicated Oracle service. The download invitation stays in the URL fragment until you click Download. The page then passes it in a request header. Cloudflare processes incoming requests, including the client IP address. The service temporarily counts requests using a hash of the network address. The browser creates a random installation identifier that persists through restarts. The server hashes it to separate usage, jobs, playback reads and saved scenes. Anyone with the invitation or the ZIP can use the remaining group allowance. The host can revoke access.

Opening the welcome screen checks the demo connection and request allowance. It does not start a model job. The simulated orbit on that page runs inside Chrome. When you ask for an experiment or opt into preparation, the extension sends the lesson ID, timestamp, optional question and relevant lesson content. The server can try to download an authorized lesson while the extension reads the open, unprotected player. For an automatic opening, the initial samples can include up to 16 timestamped frames and up to two 6.5-second audio clips from the player. With a prepared file, the server can supply up to 16 frames and three 6.5-second audio clips from across the lesson. Other player requests for a moment start with nearby frames and up to 4.5 seconds of audio. Astra can ask for additional frames, crops or sound. Other requests can send the authorized file to OpenAI. These reads go through the host to OpenAI. Playback can seek and temporarily run faster while muted. The extension restores position, playback rate, pitch correction and mute state. Opt-in background preparation never plays the tab. No microphone, session cookies or ChatGPT account are needed. The demo uses the host’s API credits and sends model inputs to OpenAI. Only use lessons you have permission to process.

The server can cache authorized media and generated experiments for up to seven days. It may reuse a download and an explicitly featured example across installations. When reading from the player, the host keeps the sampled media in memory during generation and can save a comparison frame, timestamps and lesson evidence with the result. Each installation has its own saved results, edits and jobs. OpenAI file uploads expire after one hour. See [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data) for provider-side retention. Removing the extension clears local access. Server data expires separately. See the [demo guide](TESTERS.md).

## Private Oracle edition

The private competition extension uses the operator's OpenAI API project and a shared library on Oracle. Only use it for authorized lesson material. It sends the video ID, time, optional intent and requests to Oracle. The same sampling limits and foreground playback behavior described above apply. For an opening, the service can extract the requested samples from a prepared file. Other requests can send a temporary copy of the authorized video to OpenAI. The extension seeks within the muted video and restores your place. It does not record a microphone, sign into YouTube or read cookies. It uses the video element only. Prepared media and experiments can remain on the VM for up to seven days by default. OpenAI file uploads expire after one hour. See [full data handling and deletion controls](ORACLE.md).

## Standalone Chrome preview 0.5.0 · December 17, 2026

Interastra helps you turn a diagram in a YouTube lesson into an interactive experiment. This page covers the standalone extension. The [optional macOS companion](../README.md#companion-runtime-and-privacy) has a separate cache and sign-in system.

## Your choices

- You can try the interactive example on the welcome page without signing in or connecting to a model.
- Use videos you have permission to analyze. Open an experiment to send selected lesson material to OpenAI. Signing in and watching a video do not start analysis. The extension does not send lesson material to an Interastra server.
- To use only your included allowance, keep credit use off for Interastra in [ChatGPT usage settings](https://chatgpt.com/settings/usage). Account and workspace eligibility, model availability, credits and plan limits are controlled by OpenAI. Interastra accepts no API keys and does not switch billing methods or models.
- Closing Chrome ends the session by default. **Stay signed in** is optional. **Sign out** ends the selected session and asks OpenAI to revoke it. You can also review connections in ChatGPT settings.

## Stay signed in

On your own device, turn on **Stay signed in** after connecting your plan. Create a new `.iasession` file in a private folder outside the extension, shared drives and source repositories. Keep the file there. Anyone who can use the same Chrome profile and access this file can use the connected plan.

Interastra encrypts the session with AES-256-GCM before writing it to the chosen file. A non-exportable Web Crypto key and a reference to that one file stay in the Chrome profile. The file is tied to the verified account and installation. Chrome and the operating system set the file permissions. Choose a folder only you can open. Interastra requests no folder access and does not send this file to an Interastra server.

When the extension restarts, it tries to read the file locally. If [Chrome needs permission](https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api), choose **Resume session** and allow access. On a private device, choose **Allow on every visit** when Chrome offers it. **Resume session** may contact OpenAI to renew an expiring sign-in while the file is open. Restoring a session never starts a lesson request. A missing or changed file or an expired or revoked grant can require a new sign-in.

Switching the active account, choosing **Forget session**, turning off **Stay signed in** or signing out discards the key and file reference. Turning off the switch keeps the current session open until Chrome closes. Only **Sign out** attempts remote revocation. The encrypted file stays on disk and can be deleted after the key is removed. If a device is lost, disconnect Interastra in ChatGPT settings.

## What leaves Chrome

**Sign-in.** OpenAI handles the sign-in page and consent. The extension identifies the installation with a random identifier and reuses the issued client ID for a saved account. A short-lived Chrome rule receives the return navigation on a random loopback port for the sign-in tab. The extension checks the response, signed identity, granted permissions and account association. It has no access to your password, Codex login files or ChatGPT conversations.

**Experiments.** The extension checks the model catalog before inference. For a new moment it sends selected JPEG images, timestamps, available captions, a selected concept if any and the request you enter. The default image is the paused frame. **Explore entire video** selects three to ten images across the lesson and can include up to 90 timestamped caption snippets. The extension samples the lesson video directly. It does not record your screen, microphone, other tabs or raw audio. It does not upload a video file. Interastra does not add browsing history, a video URL, your account email or YouTube cookies to the lesson request. People, text and other information visible in the video or included in your request can reach OpenAI.

**Changes.** An edit sends the current experiment, relevant simulation time and measurements, and the requested change. The extension accepts validated scene data and typed changes. It cannot run model-provided programs or shell commands.

OpenAI processes the material you submit. Interastra uses the [ChatGPT plan flow](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) with response storage disabled. This setting does not guarantee zero retention by OpenAI. See [OpenAI’s privacy policy](https://openai.com/policies/privacy-policy/). Interastra includes no advertising or analytics service.

## What stays in this Chrome profile

| Data | How long it stays |
| --- | --- |
| Access, refresh and ID tokens | The dedicated worker keeps the active tokens in memory. Only **Stay signed in** writes an encrypted copy to the file you select. Tokens stay out of Chrome storage, IndexedDB, local storage and logs. |
| Optional session key and file reference | IndexedDB stores a non-exportable key, a file handle and identifiers for the selected registration and latest revision. The file is replaced after successful renewal. |
| Account registration | The account label, verified subject, issued client ID, installation ID and first-use acknowledgement stay in this profile for returning sign-ins. Signing out preserves this registration. Chrome also remembers whether the welcome tab has already opened. |
| Preparation preference | Off by default. Selecting **Include recent context** remembers the choice for that YouTube video in this profile. Selecting **Off** stops collection. |
| Recent context | When opted in, up to 72 seconds of sampled frames and visible captions stay in tab memory while you watch. Switching lessons or disabling preparation discards that buffer. Sampled frames from a whole-lesson request can also be reused in the current tab. |
| Saved scenes and indexes | Up to 100 items, keyed by video and selection, including times, validated text, parameters and a still image for saved scenes. Entries expire after 30 days and are removed on startup or subsequent saves. Custom requests are excluded from this library. |
| Work in progress | An open lesson keeps its position, current request and edits in session memory. Closing the lesson or tab may discard unfinished work. Adjustments to a saved experiment are specific to that tab. |
| Usage guard | A count of local requests for the UTC day and the paused status stay in this profile. A reported plan limit pauses further jobs until you choose **Resume after reset**. |

The scene library belongs to the Chrome profile. People sharing the profile can open its saved scenes even when signed out. Use separate Chrome profiles for separate libraries. To clear stored experiments, open **Interastra → Privacy and local storage → Clear saved scenes**. Close open lesson tabs to discard tab state. Removing the extension removes its local extension data. Exported scene files are separate and stay wherever you saved them.

## Optional video and audio analysis

**Analyze video and audio** prepares instructions containing only the selected video ID, duration, playback position and the public scene format. **Open Codex** sends a draft to the app registered for the Codex link scheme. In the paired desktop edition, preparing an MP4 first adds its local file path to that draft. **Copy prompt** copies the generic instructions without the path. Interastra cannot submit the draft or read the resulting conversation. Choose a trusted app and review the draft before sending.

When you attach or submit an authorized video in [ChatGPT Work or Codex](https://help.openai.com/en/articles/20001708-analyze-uploaded-videos-with-video-understanding), that service can receive and analyze the file, including audio. Its account settings and usage limits apply. The user decides which response to bring back. Interastra never requests access to chat cookies or another app’s credentials.

Returning JSON is parsed locally. Review does not save it. **Save and open** stores the validated scene data and timestamped descriptions of visuals and sounds under the current video in the local library. One imported lesson can hold up to eight scenes. Reimporting at an existing source time updates that imported entry. The preference for new video-and-audio requests persists in Chrome’s local extension storage. You can turn it off in the same panel.

## Why Chrome asks for access

| Permission or site | Purpose |
| --- | --- |
| `storage` | Keep per-video opt-ins and coordinate short-lived requests between the extension’s own views. |
| `offscreen` | Host the dedicated worker for streamed replies, sign-in and local scene processing across service worker restarts. |
| `declarativeNetRequestWithHostAccess` | Receive the extension’s own OAuth return in the sign-in tab. Each rule matches a top-level GET for the exact temporary callback path and port. It is removed after the callback, tab closure, returning to the account screen or timeout. |
| `www.youtube.com` | Add controls, identify the lesson, read the selected video element and available captions, and restore playback. |
| `auth.openai.com` | Open the provider’s sign-in page, verify identity and handle token exchange, refresh and sign-out. |
| `api.openai.com` | Check Astra availability and send authorized ChatGPT plan requests. |
| `127.0.0.1` over HTTP | Match the [loopback callback](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) for the current login. No local server or general local-network access is needed for experiments. |

For help, use the [project issue tracker](https://github.com/Phineas1500/Interastra/issues). Keep account details, sign-in URLs, private video material and credentials out of public reports.
