# Interastra test report

Verified on macOS on December 17–18, 2026 UTC. [Setup and troubleshooting](../README.md) · [Presentation script](DEMO.md) · [Local recording](Interastra-demo.mp4)

## Public website and optional extension 0.7.0

The [public site](https://interastra.dev/) is the starting point for new visitors. See the [web walkthrough, measurements and operational checks](WEB.md). The public extension has its own ID and public archive. The invited tester ZIP and its installation link remain separate.

## Invited tester build 0.6.4 and private build 0.5.4

The [public opening test](OPENINGS.md) measured ten fresh clicks at 0:00 in Chrome for Testing 160 on macOS. All ten produced an interactive scene within 20 seconds. The median was 15.306 seconds and the slowest took 18.038 seconds. No lessons in that set had a prepared file. All 21 sliders changed the drawing. All ten scenes reopened after a Chrome restart with a median of 204 ms and zero new model requests. Wider YouTube seeks stalled on all ten. The report distinguishes the two later rebuilds and the quality issue found in the original polar curve.

The opening survey, native sound capture, compact response and validation paths are live. The final server revision added a general polar-curve conversion and corrected the timestamp handling of prepared audio. In separate public rebuilds the new polar curve took 13.715 seconds and the prepared Transformers lesson took 12.631 seconds. The latter matched seven on-screen logits. The QA profile then reached its daily limit and both scenes reopened while model jobs were paused.

The public download matched `dist/Interastra.zip` at 367,398 bytes, SHA-256 `acd30c7be6322bd09fc8c7c2c163f3f36241c3c7af347ac2b7ab25d26e4d5c7a`. Clean installation and restart worked over public HTTPS with private DNS blocked. The featured satellite scene opened from cache in 441 ms. Circular changed eccentricity from 0.681 to zero. This walkthrough made zero new model requests.

Checks included TypeScript, 110 tests, Chrome navigation and saved scenes, the local audio and FFmpeg check, the invitation download, both timing reports, and Chrome review of the galleries at desktop and phone widths. The latest local gallery is `docs/screenshots/openings/index.html`. For a fresh demonstration, see the [judges’ script](DEMO.md#showing-a-fresh-result). Existing invited testers need to update their unpacked files and reload the extension and YouTube tab.

## Invited tester build 0.6.3 and private build 0.5.3

**[30 live clicks across ten unprepared lessons](RELIABILITY.md)** yielded 28 first-click experiments. Nine of nine public clicks and 19 of 21 private clicks passed. Both failures were recovered on separate reruns. Median successful generation took 27.76 seconds, with an opening median of 46.27 seconds. All 30 experiments subsequently reopened in Chrome twice without new model requests. The first full replay had a median of 389 ms. The final builds had a median of 198 ms and all 30 diagrams visibly changed when a slider moved. The report identifies which builds and server revisions were used.

Separately, the public 0.6.3 extension reopened the previously prepared [3Blue1Brown Transformers lesson](https://www.youtube.com/watch?v=wjZofJX0v4M) with private DNS blocked. Clicking at 0:00 reopened the 24:15 softmax experiment in 266 ms. At 7:24 the 8:41 regression experiment took 190 ms. At 8:42 the saved-scene choice appeared in 151 ms and reopening took 886 ms total. Controls worked, **Back** returned to each exact click time and no new model requests were made. These timings measure saved scenes only.

The player now retains verified frames after a slow seek and restores the paused video. New moment requests can use the current frame, up to 4.5 seconds of native sound and adjacent timestamped frames before the model chooses further reads. Sparse read rates and timestamps are rounded consistently. The evidence drawer distinguishes the initial samples, incomplete reads and full video tool coverage. Clips from the player stay in job memory apart from the saved comparison frame. The renderer fits the complete slider range, separates labels from arrowheads and points, and traces fractional frequency components over their common period when bounded.

The 0.6.3 invitation download matched `dist/Interastra.zip` at 367,157 bytes, SHA-256 `17b41b94c424e4600a812289d81930487cb87e750bff3078a0ffbd72fb497a6d`. A fresh Chrome 160 profile connected over public HTTPS with private DNS blocked and stayed connected after a browser restart. The cached welcome example opened in 429 ms at 03:15.42. **Circular** changed eccentricity from 0.681 to 0. **Back** restored the click time. No model calls were added.

Verification included `npm run check`, `npm test` (103 passing tests), `npm run browser` (mock navigation, menus and saved scenes), `npm run qa:demo -- --example`, the hosted Chrome benchmark and `npm run qa:report -- --check`. The gallery is local to the test machine under `docs/screenshots/reliability/index.html`. Installation links, private builds, third-party frames and access credentials stay out of the public source.

## Invited tester build 0.6.0

The [public HTTPS demo](TESTERS.md) ran through a separate Cloudflare Worker and tunnel to Oracle with private DNS names blocked. The browser retrieved a 365,992-byte ZIP matching the local build byte for byte. The installation was loaded into a clean Chrome for Testing 160 profile on macOS. It connected automatically and stayed connected after a full browser restart. No user account or locally running helper was needed. Tests used automated unpacked loading. Chrome Web Store distribution and organization-managed browsers were not tested.

The first [satellite video at 03:15](https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s) click reached an interactive orbit in 35.55 seconds and used two Responses requests. The server had no staged source. Astra requested six seconds of sound and six 800×450 frames at 1 fps from the open player. The resulting experiment was selected as the labeled welcome example. The headless test initially mixed a 1× browser with a 2× emulated page, clipping the extension frame. Matching the display scales fixed that test. The comparison, evidence and return checks then passed at 1× and 2× headless and 2× in a normal window. Cached loads measured 339, 323 and 317 ms, respectively.

The full public invitation walkthrough reopened the example at 03:15.39 in 1.15 s, including the saved-scene choice. Circular changed eccentricity from 0.681 to zero. Back restored the original time with no additional requests. The private library remained separate. Automated checks include rejected invitations and origins, job isolation, per-installation history, quota rollover and cache expiry. Real account exhaustion was not tested.

### Public Chrome test of the Transformers lesson, December 17, 2026

Chrome for Testing 160.0.8195.19 on macOS downloaded the public invitation ZIP. Its SHA-256 was `a72ceca58f46360e115be800a0f658e04e99321f923bc306d73bd4139416fa63`. All 18 unpacked files matched the tested extension. The browser used the public service with private Tailscale DNS names blocked.

**YouTube player only.** The initial 00:00 and 07:24 attempts stopped during the wider frame search. With Astra disconnected, long seeks on this lesson reproduced a YouTube playback error in both visible and headless Chrome. A direct 08:42 click succeeded with six frames and audio from 08:42–08:48. The regression scene took 29.96 s, used two model requests and reopened in 265 ms. Fit least squares reduced the displayed RMSE from 3.43 to 0.98. Unprepared lessons that require large jumps remain a risk.

**Full source on the judges’ server.** The host [prepared the authorized video](TESTERS.md#prepare-an-authorized-lesson-and-test-the-public-build) in 1080p with sound. A fresh Chrome profile began with zero requests and no scenes for this video. The extension and the public service code stayed unchanged. Each row is one measured click on **Make interactive** in the order shown.

| Where the viewer clicked | Result | Time to interact | New model requests | After Chrome restart |
| --- | --- | ---: | ---: | ---: |
| [00:00](https://www.youtube.com/watch?v=wjZofJX0v4M) | Found softmax temperature at 24:15 | 53.06 s | 1 | 314 ms |
| [07:24](https://www.youtube.com/watch?v=wjZofJX0v4M&t=444s) | Found house-price regression 77 seconds later at 08:41 | 37.34 s | 1 | 499 ms |
| [08:42](https://www.youtube.com/watch?v=wjZofJX0v4M&t=522s) | Offered **Reopen 8:41** in 214 ms | 1.21 s | 0 | 1.05 s |

Times include rendering. The first includes the source upload to the model provider. Both 08:42 timings include automated checks, a screenshot and choosing **Reopen**. Immediate repeat clicks at 00:00 and 07:24 took 255 and 323 ms. The request count stayed at two after restarting Chrome and visiting all three points again. A final pass in a visible Chrome window took 318 ms, 465 ms and 895 ms respectively. The saved-scene popup appeared above the player in 194 ms, and all three opens used zero new requests.

At the opening, Astra made four reads covering 43 frames. It sampled across the lesson, listened from 24:00 to 24:50 and inspected 24:14.5–24:16 more closely. All seven scores matched the visible example. At temperature 4, the leading probability was 49.3%. At zero it was 100%. For the 07:24 click, Astra read three intervals with audio through 08:51. Fit least squares reduced RMSE from 5.56 to 0.95. Sliders, reset, comparison, evidence and the original playback position, pause, mute and speed passed at all three points.

## Private Oracle build

The live tests below ran in Chrome for Testing 160 on the Mac with Oracle's private backend, the official OpenAI Node SDK 7.77.0 and GPT-6.3 Astra. They used the owner's API credits. No Mac companion, manual import or ChatGPT sign-in was running. The test used a separate extension pairing and media cache. See [operator guide](ORACLE.md) and [30-second walkthrough](DEMO.md).

| Where the viewer clicked | Result | Time to interact | Reopen |
| --- | --- | ---: | ---: |
| [Satellite, 03:15](https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s) | Equal-area sectors with launch speed and mass | 33.63 s | 189 ms |
| [Transformers, opening](https://www.youtube.com/watch?v=wjZofJX0v4M) | Softmax at 24:09 after a sparse visual survey and targeted sound read | 36.98 s | 201 ms |
| [Transformers, 07:24](https://www.youtube.com/watch?v=wjZofJX0v4M&t=444s) | Followed a transition into house-price regression at 08:40 | 52.21 s | 152 ms |
| [Transformers, 08:42](https://www.youtube.com/watch?v=wjZofJX0v4M&t=522s) | Offered the 08:40 result after 175 ms. Choosing **Reopen** kept 08:42 as the return time. | 483 ms with selection | No model call |
| [Fourier, 16:40](https://www.youtube.com/watch?v=r6sGWTCMz2k&t=1000s) | Unstaged player reads and animated Fourier vectors | 37.07 s | 177 ms |
| [Apparent size, 01:08](https://www.youtube.com/watch?v=2vFm9U4CSnc&t=68s) | Unstaged player reads and adjustable Moon and Earth sizes | 29.92 s | 167 ms |
| [Matrix, 02:15](https://www.youtube.com/watch?v=rHLEWRxRGiM&t=135s) | Three basis vectors. The connection dropped while polling. Oracle completed the result in 35.82 s. | Browser time unavailable | 446 ms |

These are individual runs. The three development lessons were prepared in 1080p on the server, with no pre-generated scenes. The 07:24 measurement includes a 13.63 s upload to OpenAI. The opening reused the upload. Later, a slower network produced one 2.08 s reopen. The unstaged holdouts had no media, scenes or manual mappings on Oracle. Both used ordinary, unprotected tab playback with native audio, one click and three stateless Responses requests each. The controls, comparison divider, saved choices and Back behavior were checked in Chrome. No clip was paired manually. Reopening, local controls and comparisons spent zero model requests.

**Direct evidence of adaptive reads.** At 16:40 on the Fourier lesson, Astra requested six seconds with audio and six 800×450 frames at 1 fps. It followed up with a half-second interval at 2 fps, 1280×720. The second holdout used a 6 s read with sound at 1 fps and a 1 s read at 4 fps. At a cold 08:42 in the initial 360p development cache, Astra requested 0.25 fps then a 4 fps close look and generated a fresh regression scene in 34.20 s. A larger request could not add detail to that source. Replacing it with 1080p invalidated the old results.

A 4 s synthetic clip was uploaded first. Astra correctly identified the color order and exact spoken phrase through video_read. The upload was deleted. The first 07:24 attempt proposed a control with no visible effect and was rejected. The updated validation path allows one same-model repair. The final live 07:24 scene passed on the first try. The repair path and real-quota behavior were simulated in tests. No real account was deliberately exhausted.

On the satellite lesson, a typed edit changed launch speed from 8.88 to 8.89 km/s in 2.85 s. Undo restored the previous value. **Explore entire video** returned four concepts from one request. A second visit reused the index. In the 28.88 s recording, the satellite scene is cached and a live question about the circular orbit takes 5.57 s. Exact comparisons and the illustrative quantities are visible in the evidence drawer.

The final deployment passed 82 automated tests. A new Chrome profile connected to the private backend, closed, and connected again on restart with no sign-in. The server count remained at 16 of 48 requests. A separate post-deploy check reopened the satellite experiment in 452 ms with zero new model calls. The test also verified the comparison control, evidence drawer and return time. The private service rejected web-page origins, invalid pairing credentials and requests to import files or start local login.

## Local editions and historical measurements

In the newer Mac build, the bundled ChatGPT CLI can accept short original sound clips in its app server. With the separate Mac competition launcher, it inspected audio together with FFmpeg frames, then generated scenes through Codex. This local workflow is independent of the Oracle installation. The results below document earlier standalone and CLI paths.

## Video and audio handoff

The installed Codex CLI 0.174.0 reported a ChatGPT login. Its app-server model catalog advertised text and image inputs for GPT-6.3 Astra. A four-second synthetic MP4 switched from navy to yellow at two seconds. The official Video Understanding tool in the active Codex conversation returned both colors and the spoken line “The copper kite has forty-seven stars.” The isolated app-server test recognized the colors, but both the local audio input and a media tool result failed the speech check. Direct app-server connector discovery listed the video tools, but the connector rejected the local MP4 path. No direct paid API was used.

For the [3Blue1Brown lesson](https://www.youtube.com/watch?v=wjZofJX0v4M), the active Codex conversation reviewed a sparse overview and video with audio around the opening, the deep-learning introduction, linear regression and softmax. The resulting JSON is a separate test artifact. Both editions use the same general rules to select scenes from a lesson. Each column below records one run in a fresh Chrome for Testing 160 profile after saving the response. Click-to-render times include browser automation overhead and exclude model time, user review and media acquisition.

| Click | Opened | Standalone | Paired Mac |
| --- | --- | ---: | ---: |
| 0:00 | Whole-lesson highlight at 24:12, temperature 2.29, leading probability 73.2% | 130 ms | 165 ms |
| 7:24 | Section example at 8:42, regression with two adjustable parameters | 117 ms | 97 ms |
| 8:42 | Current frame, slope 1.50 and intercept −1.63 | 108 ms | 97 ms |

The scatterplot uses approximate grid coordinates read from unlabeled ticks. The leading probability comes from the seven displayed logits. Both interactions recompute locally. Two experiments cover three requests. Changing the temperature, fitting a line, reopening after navigation, reviewing evidence, preserving a draft, choosing a different video by mistake and returning to the exact playback time were tested. The Mac companion prepared the complete MP4 from a cold cache in 10.6 seconds. **Save and open** showed the first experiment in 116 ms in standalone Chrome and 68 ms with the companion.

The Chrome test simulated successful and denied clipboard access without changing the system clipboard. It checked that the copied prompt omitted the local MP4 path, that manual selection worked when clipboard access was denied, and that the draft preview matched the Codex link.

Run `npm run qa:av -- path/to/lesson.json 0,444,522` with an authorized lesson and its own covered times. Add `--desktop` for a disposable paired companion with a cold cache. These tests inspect the generated Codex link and supply the result through the user-facing panel. They do not submit a draft or automate a private ChatGPT account. A fresh end-to-end desktop deep-link submission and total native generation latency remain unverified. Chrome alone cannot request native audio or video through the [subscription preview](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations).

## Standalone Chrome preview

The portable build is `dist/standalone`, packaged as `dist/Interastra-Chrome.zip`. It contains the account page, browser frame sampler, plan-authorized inference client, local scene library and renderer. It requires no desktop installation. The separately paired desktop extension remains in `dist/extension`. Keep that directory private.

| Check | Result |
| --- | --- |
| `npm run qa:package` | Loaded the unmodified ZIP after extraction in a new Chrome profile with external networking disabled. First launch and all four conic presets worked. |
| `npm run qa:package -- --handoff` | The production package reached OpenAI’s real login form and retrieved public configuration and signing keys. Closing the tab removed its one-time callback rule. Testing stopped before account entry. |
| `npm run qa:standalone` | A disposable provider issued a signed test identity through a browser redirect. Checked interrupted and concurrent sign-in, denial, missing permission, first-use notice, grant reuse, sign-out and revocation. Confirmed browser storage contained no test tokens. |
| `npm run qa:session` | Simulated a persistent file grant in a disposable Chrome profile. One sign-in lasted through an offscreen worker restart and four full browser restarts. Each new experiment used a freshly rotated token. Also checked cancellation, cross-tab updates, disabling persistence, corrupt files, rejected renewal, failed revocation and switching between accounts with identical email addresses. |
| `npm run qa:standalone -- --native-session` | Tested Chrome for Testing 152 and 160 on macOS with the native picker and a simulated account. Chrome offered **Allow on every visit** on the second and third returns respectively. The following restart restored the account automatically. On 160, the fourth launch went straight to a new experiment from a simulated YouTube page without an account tab or prompt. The fifth stayed signed out despite failed remote revocation. |
| Lesson recovery on Chrome 160 | After a temporary renewal outage, **Resume session** worked with the same encrypted file. **Return to lesson** restored the paused frame at 00:17 and 1.25× speed. Only **Retry** started the experiment. |
| File replaced while signed in | Changed the test file before renewal. The replacement stayed untouched, the old key was removed, the open session continued and the next launch required sign-in. |
| Browser interaction | Decoded the original sample video and timed captions. Checked exact and nearby reuse, edits, cancel, whole-lesson sampling, concept reuse, opt-in buffering, disabling preparation, manual resume, rerunning Chrome and clearing the library. |
| Two real watch pages | Chrome read one real frame per request with no captions available. Using a **local simulator**, controls appeared in 178 ms at 03:12.35 and 144 ms at 03:15 on the orbital lesson. On the matrix lesson they appeared in 149 ms at 02:09 and 147 ms at 02:15. Back restored each timestamp and playback rate. These times measure the test round trip with a fixed reply. They cannot predict Astra latency or scene quality. |

OpenAI [documents an HTTP loopback listener](https://developers.openai.com/siwc/token-sharing-open-source/sign-in). The browser implementation installs a [temporary Chrome redirect](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest) for that exact callback before navigating to OpenAI. The callback is bound to the initiating tab, random port, PKCE verifier, state and nonce. A dedicated worker in an [offscreen document](https://developer.chrome.com/docs/extensions/reference/api/offscreen) holds active tokens. **Stay signed in** writes an encrypted record to one user-selected local file. Chrome may ask for access to that file after restart. See [privacy and permissions](PRIVACY.md).

**File permissions on macOS.** [OpenAI recommends owner-only permissions](https://developers.openai.com/siwc/token-sharing-open-source/sign-in#5-store-credentials-in-a-local-file). Chrome controls the file mode. The test measured `0600` on Chrome 152 and `0644` on Chrome 160, both inside an owner-only directory (`0700`). The browser extension cannot enforce `0600`. Save the encrypted file in an unshared directory only you can open. Leave persistence off if that is unavailable.

**Pending live verification.** An eligible account owner must approve access on the real provider. The actual return through the Chrome rule, OAuth exchange, account catalog, subscription-funded Astra scene, edit, refresh, revocation and real quota behavior have not been confirmed. Never use a test build with a real account. No Chrome Web Store submission has been made.

For a live acceptance test, load the portable build into a separate Chrome profile, authorize plan usage with credit use off, and pause an authorized lesson on a clear diagram. Generate one scene, inspect the evidence, change a parameter and request one edit. Return to the lesson, reopen the scene without a model call, then sign out. Record only timing, scene accuracy and the result of each check. Keep credentials and authorization URLs out of reports.

## Results

The following results apply to the optional macOS companion.

The live measurements below used the existing ChatGPT login in Codex CLI 0.174.0. The CLI rejected native video and audio arguments. When given the synthetic MP4 through the image input, the model reported neither modality accessible. The fallback probe correctly identified an orange square and green horizontal rectangle from the frame, plus “47” and “dolphin” from local speech recognition. The final repeat confirmed the rectangle and both spoken clues. None of the live timing results imply native video or audio analysis.

| Source and time | What happened | Measurement |
| --- | --- | ---: |
| [Orbit, 03:15](https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s) | Two exact scene hits on YouTube, 1–2 ms companion, zero model calls | **121–128 ms browser, 55–60 ms in app** |
| [Orbit, 03:12.35](https://www.youtube.com/watch?v=fxgmMg-YnKw&t=192s) | Real YouTube click with cached media, new analysis and scene, one model call | **16.47 s** |
| Orbit, 03:12.65 | Same-second image match, 145 ms companion, zero model calls | **262 ms browser, 216 ms in app** |
| [Orbit follow-up](DEMO.md) | Live question about the two computed arc lengths after changing the launch speed | 5.74 s |
| [Matrix, 02:15](https://www.youtube.com/watch?v=rHLEWRxRGiM&t=135s) | Real watch page, cached, with image-based camera fit | 121 ms |
| [Matrix, 02:45](https://www.youtube.com/watch?v=rHLEWRxRGiM&t=165s) | Prepared media, new custom 1.5× scale request, local watch fixture | **20.61 s** |
| [Fourier, 16:40](https://www.youtube.com/watch?v=r6sGWTCMz2k&t=1000s) | Real YouTube click at an uncached timestamp, section download, local transcription and new scene | **30.55 s** |
| Same cold Fourier click | Companion breakdown | 10.39 s source, 3.94 s preparation, 15.59 s Codex, 30.07 s total |
| Uploaded network, 00:35 | New file uploaded through the player, then analyzed from local media | 19.16 s |
| Conic sample, 00:17 | Prepared frames and transcript, new Astra scene, companion only | 13.76 s |
| Conic recording | Live follow-up changing the tilt and explaining the result | 5.81 s |

These are individual runs on one Mac. Timing varies with the source, network and account. Browser timing starts before the test click and ends when the rendered workspace is available. The cold total includes local overhead, validation, transport and polling. Cached results report zero model calls. A cached scene initially waited 7.45 seconds behind a separate job. After moving exact cache hits outside the queue, another cached matrix request opened in 111 ms while a different Astra job was active.

## Saved scenes on YouTube

The local companion checks the current video for an exact match or a visually verified frame in the same second. Next it consults saved analysis and any existing public lesson index. A matching concept can be offered beyond ten seconds. If the topic is unclear, a nearby save within ten seconds still triggers a choice. Outside those ranges, the extension can miss a related scene. Reopen verifies the saved key, time, version and source again. It has no path to a model job. Create uses the requested time and can reuse prepared media.

History counts one entry per recognized concept. In the installed Chrome extension, the two orbit scenes at 03:12 and 03:15 appear under **Equal areas in equal times**. The version list shows each preview, time and settings. The active version retained 9 km/s and 2× Earth mass with the lesson paused at 03:21. The matrix scenes at 02:15 and 02:23 remain separate. Both were also reopened from the ten-concept lesson index.

| Chrome action | Observed result | Model calls |
| --- | --- | ---: |
| Orbit at 03:00, outside the proximity window | Concept choice in 194 ms, reopened 03:12 in 124 ms, exact repeat in 95 ms | 0 |
| Orbit at 03:21, outside the saved concept range | Nearby choice in 196 ms, reopened 03:15 in 385 ms | 0 |
| Matrix at 02:18, just after a topic change | Concept choice in 159 ms, reopened 02:23 in 125 ms even though 02:15 was closer | 0 |
| Matrix at 02:38, with a prepared index | Concept choice in 143 ms, reopened 02:23 in 124 ms | 0 |
| Make interactive at 03:16 on the orbit video | Nearby choice in 133 ms, with 03:15 suggested | 0 |
| Reopen 03:15 from that choice | Interactive in 124 ms, returned to 03:16 paused at 1.25× | 0 |
| Open history at 03:45 | Both 03:12 and 03:15 reopened, including a tab-local adjustment | 0 |
| Make interactive at exactly 03:15 | Cached workspace in 92 ms without a chooser | 0 |
| Choose Create at 02:23 on the matrix video | A quarter-turn around the y-axis in 20.43 s with prepared media, FFmpeg frames and a local Whisper transcript | 1 |
| Revisit 02:23, then reopen the earlier 02:15 scene | New result reopened in 129 ms and both scenes remained available | 0 |

These are individual measurements in Chrome with the unpacked extension. They exclude time deciding which button to press. The mock companion tests **Create another version**, the next exact repeat, an unavailable or expired result, a first generation, a new scene far from a save and changing to a different video. The live Create test above was performed separately. Automated live saved-scene tests require two valid cached scenes and an uncached point with a match. They check these conditions before clicking and verify that the model call count stays unchanged.

A rapid switch from the chooser into the experiment occasionally left the first click in the surrounding page. After synchronizing the parent and embedded frame layouts, 30 repetitions of the sequence with the mock companion passed. The installed extension in the dedicated Chrome profile also offered 03:15 with the lesson paused at 201.225763 seconds.

With the orbit experiment open at 03:21, YouTube's action row used to trap four of the five menu buttons behind the scene. The chevron now opens a native popover. Saved scenes and nearby choices open inside the current extension frame. The Chrome test checks the actual click target of each menu row, both submenus, Escape, outside clicks, unsent draft and slider retention, switching scenes and playback restoration. Custom and whole-video submissions use a mock companion in this test. The live run used only cached scenes.

In-app timing runs from the extension's click handler through drawing the first scene and registering controls. It excludes test automation and the time before the click. Look under **Evidence & assumptions**. The first fractional repeat took 903 ms in the browser harness, including 150 ms of companion work. I shortened the early polling interval and added in-app timing. The repeat in the table is a separate run. Both tests restored the original fractional playhead at 1.25×. The image match heuristic can miss a small visual or spoken change. Use **Rebuild from source** to force a new interpretation.

## What was verified

- The redesigned workspace was tested on the four watch pages with cached scenes. The matrix at 02:15 opened in 120 ms, the orbit at 03:15 in 106 ms, Fourier at 16:40 in 108 ms and apparent size at 01:08 in 149 ms. The corresponding in-app measurements were 77, 62, 55 and 96 ms. Each comparison used a decoded source frame, consumed zero model calls and returned to the paused time at 1.25×. A final orbital run took 133 ms in the browser and 66 ms in the app. The installed build in the dedicated Chrome profile reported 32 ms in the app with the same scene cached. These are individual repeat measurements, separate from the earlier cold runs.
- Chrome checks covered the player and three offline examples from 320 × 568 to 1440 × 900, landscape and portrait, keyboard and pointer comparison, precision input, undo, changing the theme during a scene, a cancelled edit and a cancelled rebuild. The local UI suite intercepts model requests. The two recordings use the running companion and real follow-up requests.

- The split button, initial scene and edited scene were tested in Google Chrome for Testing on a real watch page. At 03:15 Astra found the equal-area labels, returned a one-hour interval and identified missing physical dimensions. An analytic two-body solver reproduced equal-time geometry. The circular preset, drag, zoom, play, pause and exact return at 1.25× all worked.
- The arc lengths use numerical integration on the physical ellipse. Independent speed samples agreed. The prepared example gives 15,507 km and 5,909 km in equal intervals. At circular speed both are 23,958 km. The launch radius and initial speed are illustrative. The custom field offered two grounded options. Selecting one, typing player shortcut letters, Shift+Enter, Escape, turning media preparation on and off, and entering theater mode preserved the paused time and rate.
- [The matrix at 02:15](https://www.youtube.com/watch?v=rHLEWRxRGiM&t=135s) used the three observed columns (1, 0, −1), (1, 1, 0), (1, 0, 1). The determinant was 2. The custom result at 02:45 used a quarter-turn and scale 1.5. Its determinant was 3.375. A real edit after stopping Chrome service workers changed only the scale to 0.5. Undo, whole-video indexing, selecting a concept and returning to 02:15 succeeded. Two overlapping ranges yielded ten concepts.
- Both holdouts were first evaluated after the development scenes worked. Only duration was checked to choose the first timestamps at about 60%. The first passes at [14:52](https://www.youtube.com/watch?v=r6sGWTCMz2k&t=892s) and [01:08](https://www.youtube.com/watch?v=2vFm9U4CSnc&t=68s) returned generic diagrams in 42.68 and 30.94 seconds of cold companion time. The first interpolation could not preserve a rotating vector's length. General rotation and apparent-diameter solvers were then added. The revised results are follow-up tests on seen material, separate from the original blind evaluation. The rotation recovered t = 0.57 s and 1 Hz. The apparent-size comparison used an illustrative distance ratio and a 3.67× diameter ratio. Both worked on real watch pages. The additional [16:40 experiment](https://www.youtube.com/watch?v=r6sGWTCMz2k&t=1000s) produced a chain of rotating Fourier vectors with illustrative coefficients.
- The [conic demo](assets/conic-section.png) matched the visual-only 32° label and the spoken word “ellipse”. The hyperbola shows both branches. The [uploaded neural example](../samples/network.mp4) produced the expected 0.527 output and 0.112 loss. A deterministic training step reduced loss.
- The test-only watch page repeatedly changes videos and replaces its action row. Checks covered one button, native control survival, dark and light layouts, resizing, simulated ads and playlist changes, browser back and forward, opt-in persistence, two independent tabs and navigation without resuming the wrong video. The player checked paused and playing handoff, silent offline interaction, local file upload, cancellation during transcription, retry after a simulated outage, invalid import, export/reimport and narrow layout.
- The code tests cover solver invariants, finite-difference gradients, invalid control ranges, oversized data, evidence timestamps, private network destinations, source replacement, excerpt offsets, job sharing, release order, same-second scene cuts, private suggestions, quota pause persistence and package isolation. Saved-scene tests cover legacy entries, paging, exact and nearby times, source changes, expired or corrupt entries, private requests, concept boundaries, grouped versions, intentional variations and cache-only access during a quota pause. All 52 tests passed, including seven standalone checks and nine account and plan checks. Codex sign-in and the macOS execution guard passed preflight.

## Sign in with ChatGPT on the companion

The new connection uses [OpenAI’s sign-in flow for local open-source apps](https://developers.openai.com/siwc/token-sharing-open-source). The local companion holds the OAuth registration and tokens. It verifies the signed identity, granted scopes and Astra model availability. A sandboxed Codex process can reach a single-use loopback endpoint for one generation. The companion sends the filtered request to the plan-authorized Responses endpoint. No API key, automatic model substitution or billing fallback is configured.

- **Live browser checks.** A fresh Chrome for Testing profile reached OpenAI’s real sign-in page. Testing stopped before entering an email or granting permission. In the installed extension, the account menu opened above the saved orbit scene and showed the existing Codex connection. The video remained paused at 03:21 with launch speed 9 km/s and Earth mass 2×.
- **Isolated checks.** `npm run qa:signin` exercised Chrome, the extension, FFmpeg, the companion and the native CLI with simulated identity and model services. Cases included cancellation, an expired link, separate plan consent, the first-use notice, account reuse, unavailable Astra, a generated scene and edit, interrupted output, a service outage, a streamed limit, manual resume, sign-out and revocation. Returning after sign-in preserved the draft and required an explicit retry. Reopening a saved experiment while signed out preserved the original video time and playback rate.
- **Still unverified.** A real user's OAuth approval, model catalog, subscription-funded scene, live quota and credit behavior, refresh and revocation through the new flow. Interastra cannot inspect or change [ChatGPT credit settings](https://chatgpt.com/settings/usage).

## Main files

| Path | Responsibility |
| --- | --- |
| `src/extension/` | YouTube lifecycle, split button, handoff, isolated workspace and worker authorization |
| `src/standalone/` | Portable sign-in, optional encrypted session file, frame capture, plan requests and IndexedDB scene library |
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
npm run qa:ui
npm run qa:signin
node scripts/qa.mjs --live
node scripts/player.mjs
node scripts/build.mjs --fixture
node scripts/browser.mjs --lifecycle
node scripts/browser.mjs --video rHLEWRxRGiM 165 --custom
node scripts/browser.mjs --video rHLEWRxRGiM 135 --youtube --window --worker --edit --whole
node scripts/browser.mjs --video fxgmMg-YnKw 195 --youtube --window --hero
node scripts/browser.mjs --video fxgmMg-YnKw 196 --youtube --window --saved
node scripts/browser.mjs --video fxgmMg-YnKw 180 --saved --expect-concept --expect-groups 1 --expect-at 192.35 --youtube --window
node scripts/browser.mjs --video fxgmMg-YnKw 201 --saved --expect-groups 1 --expect-at 195 --youtube --window
node scripts/browser.mjs --video rHLEWRxRGiM 138 --saved --expect-concept --expect-groups 2 --expect-at 143 --check-index --youtube --window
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
- In the older local fallback, cached media and evidence remain local until expiry or clearing. Astra receives selected images, transcript and task data. The private Oracle build and the newer native-sound path are described above. A usage-limit response through either connection pauses new model jobs.
