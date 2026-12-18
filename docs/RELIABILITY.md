# Can you click before the diagram appears?

For the newer build, see the [0:00 public retest](OPENINGS.md). All ten openings finished under 20 seconds. The results below describe the earlier builds and include the middle and later timestamps.

**28 of 30 first clicks produced a new, interactive experiment (93.3%).** All nine clicks from the public invitation build worked. Nineteen of 21 worked on the private development service. Both failed clicks worked in separate reruns after fixes. The first-click target was 90%.

The strongest public example of recovery was [Diffraction and resolution at 0:00](https://www.youtube.com/watch?v=FY6iXM9X5Fo). A long seek stalled. Astra asked for the sound and two frames between 0:48 and 0:58. It chose two ripple sources at 0:53. Changing the separation moves the rings and the intersections. **Back** returned to 0:00. That first render took 45.75 seconds. New installations have their own scene history and may get different results.

For a quick presentation, use the featured satellite experiment on the welcome page while it is available. It is explicitly cached. For a new result with a shorter measured wait, try [the point charge at 3:22](https://www.youtube.com/watch?v=d8IDtE-Ea0o&t=202s). Moving the charge through zero changes the field direction. The public test took 20.78 seconds.

## Method

Chrome for Testing 160.0.8195.19 on macOS ran the unpacked extensions on ten previously untested [MIT OpenCourseWare](https://ocw.mit.edu/) lessons, December 17–18, 2026 UTC. The [list of lessons](../tests/fixtures/reliability.json) is a QA fixture. There are no scene templates, runtime branches or prompts tied to their IDs. Lessons and captures remain subject to the [source terms](https://ocw.mit.edu/pages/privacy-and-terms-of-use/).

- The three positions were set before the run. The test used the opening and the whole second at or just before 40% and 75% of each duration. It opened a real YouTube watch page for each click. No host staging, advance preparation, manual pairing, custom prompts or precomputed experiment was used. Later clicks on a lesson could reuse its metadata. All successful first clicks generated live results using player samples.
- The public build used one dedicated installation with private DNS blocked. The private build used the same hosted generation code with its own service, data and limits. The two cohorts used different lessons. The split respected existing limits. These timings do not measure the difference between the networks.
- Initial clicks used demo 0.6.1 and private 0.5.1. The service received a frame-rate fix during the run. The second recovery and first round of reopens used the revised player and renderer in private 0.5.2 and demo 0.6.2 as applicable. A subsequent renderer pass adjusted labels in 0.5.3 and 0.6.3. This was an iterative engineering test. The full matrix was not regenerated on the final build.
- A pass required a live result, a new model request, returned frames and native lesson audio, a visible workspace, a working slider and reset, a movable comparison divider, lesson evidence, and return to the paused time within 0.05 seconds with the prior mute state and 1.25× playback speed. The checks also verified that local controls did not increase the request count.
- A read-only QA connection to the private service dropped before the Monty Hall opening button could be pressed. No job started. Its first actual click ran after the two other positions. Counting the interrupted setup as a missed test slot as well gives 27/30 (90%). The QA script now retries only dropped read-only observations.
- The clock runs from immediately before clicking the toolbar through the first rendered experiment, loaded fonts and one animation frame. It excludes opening the page, ads, and later assertions. Reopen timings include the automated choice when a nearby saved scene was offered. Both failed generations remain in the denominator and are excluded from successful latency percentiles.

| Cohort | Passes | Median | 90th percentile | Range |
| --- | ---: | ---: | ---: | ---: |
| Public invitation | 9/9 | 27.73 s | 46.64 s | 20.78–46.64 s |
| Private development | 19/21 | 27.80 s | 47.67 s | 19.77–63.49 s |
| All | 28/30 | 27.76 s | 46.64 s | 19.77–63.49 s |
| At the opening | 9/10 | 46.27 s | 63.49 s | 24.67–63.49 s |
| Later in the lesson | 19/20 | 24.73 s | 29.57 s | 19.77–35.64 s |
| First saved replay after restart | 30/30 | 389 ms | 556 ms | 258–1,239 ms |
| Saved replay on 0.6.3 and 0.5.3 | 30/30 | 198 ms | 390 ms | 142–2,285 ms |

## Results by video

The opening column shows the selected source moment. Later columns show the click time. All later experiments stayed at the click, within player clock precision. Numbers are seconds to interact. A failed first click has its successful rerun labeled.

| Lesson | Service | From 0:00 | At 40% | At 75% |
| --- | --- | --- | --- | --- |
| [Diffraction and resolution](https://www.youtube.com/watch?v=FY6iXM9X5Fo) | Public | 0:53 in 45.75 s | 29:26 in 27.73 s | 55:13 in 28.25 s |
| [Fourier series](https://www.youtube.com/watch?v=vA9dfINW4Rg) | Public | 0:00 in 24.67 s | 6:38 in 21.04 s | 12:26 in 28.70 s |
| [Electric and magnetic fields](https://www.youtube.com/watch?v=d8IDtE-Ea0o) | Public | 0:35 in 46.64 s | 1:47 in 26.84 s | 3:22 in 20.78 s |
| [Eigenvalues and eigenvectors](https://www.youtube.com/watch?v=ighcncy6qQ8) | Private | 0:22 in 63.49 s | 3:44 in 20.03 s | 7:01 in 21.88 s |
| [Wave equation and standing waves](https://www.youtube.com/watch?v=1JeBWHzrRD4) | Private | Failed. Rerun at 0:37 in 39.98 s | 30:19 in 27.19 s | 56:51 in 29.57 s |
| [Rotating frames of reference](https://www.youtube.com/watch?v=IOcrHOc23N4) | Private | 0:09 in 46.41 s | 6:06 in 19.77 s | 11:28 in 24.06 s |
| [Introduction to neural networks](https://www.youtube.com/watch?v=kyQ0CRkYhy4) | Private | 0:23 in 43.95 s | 22:49 failed. Rerun in 38.84 s | 42:48 in 23.93 s |
| [Graphing a polar curve](https://www.youtube.com/watch?v=E7oR_JBgUzA) | Private | 0:12 in 46.27 s | 7:51 in 24.56 s | 14:44 in 24.73 s |
| [The Monty Hall problem](https://www.youtube.com/watch?v=UgKrQ2ywVfs) | Private | 0:12 in 30.84 s | 6:23 in 35.64 s | 11:58 in 27.80 s |
| [Rolling wheel](https://www.youtube.com/watch?v=WxkwkGEVu-E) | Private | 0:36 in 47.67 s | 0:57 in 24.54 s | 1:47 in 28.76 s |

## Failure analysis and limits

**Sparse reads.** The 76-minute wave lecture exposed an HTTP 400 on a long scan. Rounding only the frame timestamps did not solve it. A second attempt identified excess decimals in the requested frame rate itself. The player and stateless API replay now use the same rate, rounded to three decimals. The next run used a shorter segment after a wide seek stalled and found the wave example at 0:37.

**Presenter without a diagram.** At [22:49 in the neural networks lecture](https://www.youtube.com/watch?v=kyQ0CRkYhy4&t=1369s), a stalled search left too little evidence. Capturing the initial frame and playing the short muted sound sample before forward seeks let YouTube buffer more frames. The revised prompt encourages a short nearby listen when a speaker is visible and the original audio is inconclusive. Astra asked for 22:53–23:01, received five frames from a partially successful survey, and built an illustration of training coverage. The evidence drawer explains that the plot and values are illustrative.

**Coverage.** Ten of the 28 successful first clicks recovered despite unavailable playback. Of those 28, 21 used only the initial player frames and sound. Seven used additional returned media from Astra's video tool. There were 25 paraphrases of speech. Hearing an audio sample does not guarantee useful narration. The 30 initial clicks accounted for 49 Responses request attempts. Three explicit reruns used eight more. These counts include rejected requests and do not establish charges. Model calls never automatically switched providers or accounts.

**Quality.** Each saved result was reopened in Chrome. The first slider changed the drawing, verified by comparing canvas pixel hashes. Replays made zero new model requests. The renderer now fits diagrams across the slider range, accounts for ring radii, keeps captions clear of points, and traces common periods of fractional frequency components. The older 6:38 Fourier scene still defaults to sine despite the title referring to cosine. Choose **Cosine** for that example. The revised wave prompt now specifies the basis explicitly. The tests establish usability and evidence availability. They do not independently verify the mathematics of every generated illustration. Of the 30 usable results, 23 used the illustrative diagram renderer.

**Remaining limits.** Only one channel and one computer were tested. The median for new scenes on these earlier builds exceeded 20 seconds. An opening can resolve to a nearby verified example when the best example elsewhere is unreachable. Playback remains subject to YouTube buffering, sign-in, ads, DRM and the availability of media capture. On the previously prepared Transformers lesson, a separate player-only test at 0:00 and 7:24 preserved six frames, audio and the original playback state at both times after failed long seeks. No new unstaged model generation was measured on that already prepared video.

## Reproduction

On a configured host, use only an authorized lesson. The first two commands below can spend API credits for uncached clicks. Substitute a new ID for a fresh test. Use the same dedicated public profile on subsequent runs. The saved-only check requires existing verified results. The report reads local files and makes no model calls.

```sh
npm run qa:demo:lesson -- FY6iXM9X5Fo 0,40,75 --benchmark --headless --reuse-profile=unseen
npm run qa:oracle -- 1JeBWHzrRD4 0,40,75 --benchmark --headless
npm run qa:demo:lesson -- FY6iXM9X5Fo 0,40,75 --benchmark --headless --reuse-profile=unseen --cached
npm run qa:report -- --check
```

The report command expects local logs and images for the full test set. It writes `docs/screenshots/reliability/index.html`. Keep this folder local. It contains screenshots from third-party lessons. The gallery allows switching between the saved view, the first live render or rerun, the evidence drawer and the comparison. The logs preserve failures separately. To check only the original long seek without using the service, run `node scripts/qa-playback.mjs wjZofJX0v4M 444 0,2,6,16,36,56,77,98`. This uses a disposable YouTube player. Captures are discarded unless `--inspect` is supplied.
