# Interastra in 30 seconds

[30-second conic demo](Interastra-demo.mp4) · [Setup](../README.md) · [Test report](HANDOFF.md)

## Public release

Open [Interastra](https://interastra.dev/) or use [Start Competition.command](WEB.md#competition-launcher) on the development Mac. On the website, open **Satellite orbit** for an instant, pre-generated example. For a fresh experiment in the public extension, open [NASA’s Kepler lesson](https://www.youtube.com/watch?v=fxgmMg-YnKw) and click **Make interactive** at the beginning. Leave the tab visible.

In one test at 0:02, the public extension used the prepared lesson and selected the equal-area diagram at 3:11. The controls appeared in 14.0 seconds. **Compare** showed the original yellow sectors. **Circular** changed the two distance readings to 3,665 km each. **Undo** restored the ellipse. **Back** returned to 0:02 and the saved scene reopened in under a second. A fresh run can choose a different moment.

## Invited judges’ demo

Use the [tester build](TESTERS.md). In the welcome tab choose **Try a YouTube example** while the saved example is available. Pause the video, click **Make interactive**, then **Reopen** if prompted. The example is a cached, API-generated experiment. Drag the **Compare** divider and try **Circular**. A question or fresh scene uses the host’s demo credits. Click **Back** to return to the video. The example expires after seven days. Other authorized lessons work independently of it.

### Showing a fresh result

Start [MIT’s eigenvector lesson](https://www.youtube.com/watch?v=ighcncy6qQ8) at 0:00 and click **Make interactive**. In the [public Chrome run](OPENINGS.md), Astra found the matrix at 0:11 and rendered it in 13.90 seconds. Drag **Transformation progress** from 100% toward zero. The first basis vector stays in place as the other two move. Use **Compare** to show the original matrix. Open **Lesson evidence** to see which frames and sound reached the model. **Back** returns to the start. A new run can select a different example. If Chrome shows **Cached**, describe it as a replay.

For a visual alternative, open [the MIT optics lecture](https://www.youtube.com/watch?v=FY6iXM9X5Fo) at 0:00. The new run took 18.04 seconds. Drag **Source separation** and watch the intersections of the wave fronts move. Leave extra time for buffering or additional reads.

## Private Oracle demo

Use **Start Oracle.command** on the configured Mac, or load **dist/oracle** in Chrome with Tailscale connected. The first build needs time to watch and hear the lesson. For a 30-second presentation, verify the saved experiment before you start and say that it is cached. The question is live. See the [API setup](ORACLE.md) and [measured runs](HANDOFF.md#private-oracle-build).

| Seconds | Action |
| --- | --- |
| 0–4 | Show [Kepler’s second law at 03:15](https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s) and click **Make interactive**. |
| 4–8 | Choose **Compare**. Sweep the divider across the one-hour sectors, then close it. |
| 8–14 | Point to 15,209 km and 6,168 km. Choose **Circular**. Both distances become 24,653 km. Rotate the scene and play it briefly. |
| 14–26 | Type “Why are the two distances equal now?” Astra receives the current experiment and the numerical measurements. |
| 26–30 | Choose **Back to 03:15**. The lesson is still at the original frame. |

A local silent screen recording of this flow is in `docs/Interastra-Oracle.mp4`. It runs at normal speed for 28.88 seconds. The recording stays out of version control. To explain the perception step, open **Lesson evidence** and expand **video reads**. The [Fourier example at 16:40](https://www.youtube.com/watch?v=r6sGWTCMz2k&t=1000s) captures two different resolutions and frame rates chosen by Astra directly from playback.

## Standalone Chrome preview

Install the [standalone build](../README.md#install-the-standalone-chrome-extension). On the welcome page choose **Parabola** and **Hyperbola** to show the local controls without spending any allowance. Then choose **Continue with ChatGPT** to enable experiments on authorized YouTube lessons. Confirm live account access and scene quality before presenting. The standalone library starts empty and is separate from the desktop demo cache.

## Strongest live presentation with the companion

Use the [orbital mechanics lesson at 03:15](https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s). Two bright yellow sectors meet at Earth. Changing the launch speed turns the uneven arcs into equal arcs. You can see how the same law applies in both cases.

For an authorized lesson, start the companion and prepare the exact moment from the project root. The first command uses the same disk cache as Chrome. It can consume a ChatGPT job on a miss. The second opens a temporary Chrome for Testing window with the extension loaded. You can also use the timestamped link in a Chrome profile with the unpacked extension installed.

```sh
npm run lab -- fxgmMg-YnKw 195 268
npm run preview -- 'https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s'
```

In regular Chrome, let any ad finish and pause at 03:15. The lesson at this moment has no intelligible speech detected. The yellow geometry and one-hour labels come from frames. The 9,000 km launch radius and 8.63 km/s initial speed in the prepared result are illustrative. Review **Evidence & assumptions** before presenting. A new generation can select different illustrative numbers.

| Time | Action | Suggested narration |
| --- | --- | --- |
| 0–4 s | Show the paused yellow diagram and click **Make interactive**. | “I prepared this frame with Astra. Now I can change the orbit.” |
| 4–7 s | Choose **Compare**, drag the divider and press Escape. Point to the distance bars. | “Here’s the original frame beside the model. Equal areas, different distances.” |
| 7–12 s | Choose **Circular**, drag to rotate and press Play, then Pause. | “Only the launch speed changed. Now equal times give equal arcs, too.” |
| 12–21 s | Type **Why are the two distances equal now?** and press Enter. | “Astra can see the values in this experiment. The dashed path is where we started.” |
| 21–27 s | Compare the live answer to the bars. | “Gravity changes direction. The speed stays constant.” |
| 27–30 s | Click **Back to 03:15**. | “The lesson is still here, at the same frame.” |

The opening is a labeled cache hit. The follow-up is live and can take longer than the allotted time. For a deterministic presentation without a network, use the offline player examples and their controls. The [bundled demo](Interastra-demo.mp4) shows a live edit to a conic section. You can record the orbital follow-up locally using the instructions below.

## Reopen a saved experiment

With 03:12 and 03:15 already saved, pause the [orbit lesson at 03:00](https://www.youtube.com/watch?v=fxgmMg-YnKw&t=180s). Choose **Make interactive**. The saved analysis covers this time, so the extension offers **Reopen 3:12** or **Create another version**. Choose **View 2 versions** to compare both experiments, then select one. The history button counts one concept. **Back to 03:00** returns to the original frame.

With the matrix index prepared and the 02:15 and 02:23 scenes saved, try [02:38](https://www.youtube.com/watch?v=rHLEWRxRGiM&t=158s). The index links this point to the rotation experiment at 02:23. The basis-vector experiment at 02:15 remains a separate entry. Checking matches and reopening saved versions use zero model calls.

With 03:15 already saved and 03:16 uncached, pause the [orbit lesson at 03:16](https://www.youtube.com/watch?v=fxgmMg-YnKw&t=196s). Choose **Make interactive → Reopen 3:15**. Try **Circular**, then **Back to 03:16**. At 03:45, click the history icon and choose the same scene. The tab keeps the new speed. The video stays at 03:45. **Reset** restores the original orbit. These steps use zero model calls.

For a new scene at the paused time, choose **Create at** for a nearby save or **Create another version** for a concept match. This can use the ChatGPT allowance. The next default click at that same time opens the new cached result.

## Reproduce the recordings

The 29.84-second YouTube test used the extension on NASA Scientific Visualization Studio’s watch page in a disposable Chrome profile. The view is cropped to the lesson column. The opening is cached. The divider shows the source next to the simulation. The two arcs initially measure 15,507 km and 5,909 km in the illustrative model. After **Circular**, both measure 23,958 km. The live follow-up took 5.738 seconds. The test confirmed that the paused time and rate matched on return. A second run in the same tab may remember edits. Use **Reset** to restore the original.

With the companion and cache ready, this command makes a live follow-up and saves the interaction to `docs/Interastra-YouTube.mp4`. This recording stays local. Append `--check` to exercise the cached interaction without the follow-up or recording.

```sh
npm run record:youtube -- 'https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s'
```

The 29.72-second [local recording](Interastra-demo.mp4) uses our original narrated conic clip paused at 00:17 in the [local player](http://127.0.0.1:47631/?live=1). It shows a cached Astra reconstruction, comparison with the source frame, the circle and hyperbola presets, camera drag, a live 45° edit, source evidence and the exact return. The recorded edit took 5.810 seconds. Both recordings are silent. Playwright operated the actual product. A pointer marker makes the cursor visible. No waiting time was removed.

To reproduce it with Chrome for Testing installed and the companion running, run these commands. The first command may use Astra if the cache has expired. The second uses a live edit and overwrites the demo recording.

```sh
npm run lab -- sample-cone 17 40
npm run record
```

## Cold test

Use **More options → Rebuild from source** on a live experiment to force source preparation and analysis. To exercise a brand-new timestamp, open an authorized lesson at a point the cache does not cover and click the main button. Pre-existing full media can still be reused. The CLI equivalent of a forced cold job is below. It uses the same source and model pipeline, and reports companion time without Chrome startup or rendering.

```sh
npm run lab -- r6sGWTCMz2k 1000 1487 moment --fresh
```

A source rebuild may change the file fingerprint. Rewarm the intended presentation timestamp afterward. The [test report](HANDOFF.md) separates the cold, prepared and cached measurements.
