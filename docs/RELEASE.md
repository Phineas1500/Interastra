# Interastra for Chrome

Local release candidate 0.5.0 · December 17, 2026

For judges, share the [invitation-only demo 0.6.0](TESTERS.md) using the full link in `dist/Interastra-invitation.txt` or the tester package `dist/Interastra.zip`. Keep the [owner’s private Oracle installation](ORACLE.md) private. The rest of this document applies only to the separate portable edition.

This package has not been published. The live account check in the [test report](HANDOFF.md#standalone-chrome-preview) is still open.

## Installation package

Use `dist/Interastra-Chrome.zip`. The files inside are the standalone extension, with `manifest.json` at the root. Unpack it for [manual installation](../README.md#install-the-standalone-chrome-extension). Keep the ZIP intact for a potential store submission. The desktop package and test fixtures must stay private.

## Suggested listing

**Interastra**

Turn a paused YouTube lesson into an interactive experiment with your ChatGPT plan.

What changes when a satellite speeds up? What happens when you tilt a plane through a cone? Pause an authorized video on a diagram and choose **Make interactive**. Adjust the model, compare it with the original frame, or ask for a change. When you’re done, jump back to where you paused.

- Drag, rotate and change values locally.
- Review the evidence and assumptions behind each experiment.
- Reopen a nearby saved experiment or choose to create a new version.
- Inspect the original video and sound in an eligible GPT-6.3 Astra Work or Codex chat, then bring the reviewed experiments back to the lesson. This requires a separate user-submitted chat and response import.
- Try the built-in conic section example offline, even before signing in.

New experiments and edits require an eligible ChatGPT plan with GPT-6.3 Astra access and use your plan allowance. To stay within that allowance, keep credit use off in ChatGPT usage settings. On a private device, choose **Stay signed in** to save an encrypted session file. Chrome may ask you to allow access to that file again after a restart. There is no separate Interastra subscription or API key.

Interastra sends selected video frames, available captions and your requests to OpenAI. It stores saved scenes in your Chrome profile. Use material you have permission to analyze. Results can include illustrative assumptions and mistakes. Live streams and protected media are unavailable.

## Listing files

| Asset | File |
| --- | --- |
| Extension icon | [128 pixels](../static/icon128.png) |
| Welcome page screenshot from the actual extracted build | 1280 × 800, kept with the release locally |
| Promotional tile from the example renderer | 440 × 280, kept with the release locally |
| Marquee from the example renderer | 1400 × 560, kept with the release locally |
| Privacy and permission descriptions | [Privacy guide](PRIVACY.md) |

## Review preparation

- Confirm real sign-in, plan authorization, Astra access, scene generation, editing and sign-out on the candidate before describing them as verified. Test in a new profile, without the desktop companion or any synthetic test build.
- Check the source release and license choice with the owner. The portable archive includes third-party dependency and font licenses. The project has no repository-level license file in this checkout.
- Publish the privacy guide at a stable public URL before linking it in the store. Check that the support destination, data disclosures and all required publisher information are accurate. Only the owner can make publisher declarations.
- For the single purpose, describe converting the selected YouTube lesson into an interactive learning experiment. Use the [permission table](PRIVACY.md#why-chrome-asks-for-access) to explain each scope. All executable code is bundled. The model returns structured data for fixed renderers. No remote executable code is loaded.
- Review [Chrome’s image requirements](https://developer.chrome.com/docs/webstore/images), [privacy disclosures](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) and [submission process](https://developer.chrome.com/docs/webstore/publish) before submitting. Store review and distribution require an explicit publishing decision.
