# Interastra in 30 seconds

[Original 29-second demo](Interastra-demo.mp4) · [Setup](../README.md) · [Test report](HANDOFF.md)

## Strongest live presentation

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
| 4–6 s | Point to the two distance bars. | “Equal areas, different distances.” |
| 6–12 s | Choose **Circular**, drag to rotate and press Play, then Pause. | “Only the launch speed changed. Now equal times give equal arcs, too.” |
| 12–21 s | Type **Why are the two distances equal now?** and press Enter. | “Astra can see the values in this experiment. The dashed path is where we started.” |
| 21–27 s | Compare the live answer to the bars. | “Gravity changes direction. The speed stays constant.” |
| 27–30 s | Click **Back to 03:15**. | “The lesson is still here, at the same frame.” |

The opening is a labeled cache hit. The follow-up is live and can take longer than the allotted time. For a deterministic presentation without a network, use the offline player examples and their controls. The [bundled demo](Interastra-demo.mp4) shows a live edit to a conic section. You can record the orbital follow-up locally using the instructions below.

## Reproduce the recordings

The 28.92-second YouTube test used the actual extension on NASA Scientific Visualization Studio’s watch page in a disposable Chrome profile. The view is cropped to the lesson column. The opening is cached. The two arcs initially measure 15,507 km and 5,909 km in the illustrative model. After **Circular**, both measure 23,958 km. The live follow-up took 6.602 seconds and used those computed measurements. The test confirmed that the paused time and rate matched on return. A second run in the same tab may remember edits. Use **Reset** to restore the original.

With the companion and cache ready, this command makes a live follow-up and saves the interaction to `docs/Interastra-YouTube.mp4`. This recording stays local. Append `--check` to exercise the cached interaction without the follow-up or recording.

```sh
npm run record:youtube -- 'https://www.youtube.com/watch?v=fxgmMg-YnKw&t=195s'
```

The 29.44-second [local recording](Interastra-demo.mp4) uses our original narrated conic clip paused at 00:17 in the [local player](http://127.0.0.1:47631/?live=1). It shows a cached Astra reconstruction, the circle and hyperbola presets, camera drag, a live 45° edit, source evidence and the exact return. The recorded edit took 4.806 seconds. Both recordings are silent. Playwright operated the actual product. A pointer marker makes the cursor visible. No waiting time was removed.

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
