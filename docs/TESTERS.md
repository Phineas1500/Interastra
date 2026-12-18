# Interastra for judges and testers

## Install in desktop Chrome

1. Open the full link from the host. Choose **Download for Chrome**. If you already received **Interastra.zip**, use that file directly.
2. Extract the ZIP to a permanent folder. Visit `chrome://extensions` and enable **Developer mode**. Disable other Interastra versions in the same profile.
3. Choose **Load unpacked** and select the folder containing `manifest.json`. Keep this folder on disk. Chrome should open the welcome page and show **Demo connected**. Reload any YouTube tabs that were open during installation.

This is the [Chrome unpacked installation flow](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked). It works over HTTPS without a VPN, Tailscale, a ChatGPT account, an API key or a helper on the tester's machine. Chrome policies or a managed computer may prevent unpacked installs. The extension is not in the Chrome Web Store.

**Updating an existing tester install.** Download the current ZIP from the same invitation, replace the files in the existing unpacked folder and click **Reload** on Interastra in `chrome://extensions`. Refresh YouTube. Keep the extension installed so Chrome can retain the local identity associated with your saved scenes.

## Try it

Choose **Try a YouTube example** if the host has featured a saved scene. Pause the linked video and click **Make interactive** below it. When a previous result is nearby, choose **Reopen**. The **Cached** label identifies precomputed work. For the satellite example, drag **Compare**, select **Circular** and see the two distance bars line up. **Back** returns to the position where you clicked.

To run a new experiment, use an authorized public YouTube lesson with a diagram or worked example. Pause the video, click **Make interactive** and keep the tab visible. You can start at 0:00. The [public Chrome test](OPENINGS.md) took a median of 15.31 seconds across ten new openings. Network conditions, queued jobs and additional reads can increase the wait. The extension can sample the unprotected player while muted, including during the server’s own source check. At the opening it starts with timestamped frames and up to two short clips of lesson audio. Astra can request more detail. A slow seek can leave some parts unavailable. The evidence panel lists the samples that loaded. Ads, protected video and unavailable media capture can interrupt this. Wait for the lesson to be visible before starting. **Prepare while watching** is optional and off initially.

Clicking at the opening lets Interastra look for an example. **Found at** or **Video highlight** shows where it landed. **Back** takes you to the time you clicked. To limit the search to your current moment, choose **Explore this moment**. **Frames + audio** means the first samples from the player or prepared source were enough. **Video + audio** means Astra also used its video tool or read the uploaded video.

Click the extension icon to see the server connection and request count. A new experiment may need multiple requests for video, follow-up reads or a repair. Edits and questions also use the host's credits. Reopening an existing result, comparison, playback and controls need no model calls. See [privacy and retention](PRIVACY.md) and the [30-click Chrome test](RELIABILITY.md).

## Host controls

The tester URL is in `dist/Interastra-invitation.txt`. Copy it in full, including the fragment after the hash sign. A visitor who only knows the bare site address cannot download the extension. The installer posts the invitation to the same origin only when Download is clicked. Attach `dist/Interastra.zip` if the submission site strips URL fragments. For direct local testing, use `dist/demo`. The differently named `dist/Interastra-Chrome.zip` uses the previous standalone connection.

Treat the download link and ZIP like group invitations. Anyone with either can use the capped demo, including people a tester forwards them to. The ZIP includes revocable group access. It contains no OpenAI key, Codex credentials, private Oracle access or installation ID. Each installation generates a random ID in extension storage. Clearing that storage starts a new local identity. Personal limits are a fairness measure. The shared and lifetime totals protect the whole demo against repeated installation. Do not publish the ZIP or its invitation in the source repository.

The default limits are 12 Responses requests per installation per UTC day, 48 across testers per UTC day and 240 total for the demo. These are request counts. Charges depend on the amount of input, tool work and generated output. The private service has a separate ledger against the same OpenAI project. Check [OpenAI usage](https://platform.openai.com/usage) for billing. Exhausted quota pauses new model jobs. Previously cached experiments stay available while valid.

The public endpoint uses a [Cloudflare Worker](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) and one [VPC Service binding](https://developers.cloudflare.com/workers-vpc/configuration/vpc-services/) through an outbound tunnel. The Worker accepts a fixed set of public page assets, an invite-protected ZIP and six extension operations. The host and request path are constrained. No arbitrary proxy, private API route, local login or file import is served. The dedicated Docker network has no public VM port. No change to the existing Nginx sites or private service is needed. Files and settings for this service are under `/srv/interastra-demo` on the VM. The OpenAI credential is a read-only mount from the existing server key. Tunnel credentials are restricted to the connector.

### Prepare an authorized lesson and test the public build

The host can cache the original for a demonstration when Oracle cannot download it directly or the YouTube player stalls on long seeks. On the configured Mac, run the following with an authorized watch URL. Only the host needs SSH access.

```sh
npm run stage:demo -- 'https://www.youtube.com/watch?v=wjZofJX0v4M'
```

The command obtains the full lesson by URL, verifies the media, and checks its SHA-256 digest after transfer to the demo's private media directory. It creates no scenes or model requests. The demo reuses the source across installations under the usual cache limits (seven days by default). Each installation has its own generated scenes. Results from player capture use a different source identity and may need regeneration after preparation.

Run the live check in Chrome with the video ID and comma-separated times in seconds. Uncached clicks use the demo's API allowance. The optional profile name preserves results across test runs under the ignored `.interastra` directory. Omit it to use a disposable profile. The last command checks reopening after a browser restart.

```sh
npm run qa:demo:lesson -- wjZofJX0v4M 0,444,522 --headless --reuse-profile=prepared --trace-reads
npm run qa:demo:lesson -- wjZofJX0v4M 0,444,522 --headless --reuse-profile=prepared --cached
```

For a timed first click at 0:00, see the [opening test and replay commands](OPENINGS.md#reproduce-and-review). They verify that a cached scene cannot count as a new generation.

### Check or update the configured deployment

Run these commands in the project directory on the configured Mac. Only the host needs SSH access to the VM. The tests below download the actual public ZIP, launch two fresh Chrome processes and perform a local package check. The second test requires a currently featured example.

```sh
npm run qa:demo
npm run qa:demo -- --example
npm run check
npm test
```

After a change to the client or service, wait for active experiments to finish, then use these commands. The build command alone does not make a release live. Testers who already installed the unpacked extension can replace their local files and reload it in Chrome.

```sh
npm run build:demo
npm run deploy:demo -- --check
npm run deploy:demo
npm run qa:demo
```

The deployment command updates only the demo API container and installation files. It verifies the local service and rolls back on startup failure. The edge gateway is a separate deployment of `deploy/demo/edge.mjs`. Use a module Worker with the existing `DEMO` HTTP VPC Service binding for the isolated Oracle container, `SITE` set to the exact HTTPS origin, and `EXTENSION_ID` set to the stable ID from the demo manifest key. Keep preview URLs disabled. The stable public URL and pairing are maintained under the ignored `.interastra/demo` directory. Losing these files requires issuing new invitations and updating the edge ID.

### Change limits or stop access

- Change `installBudget`, `budget` and `demoBudget` in `/srv/interastra-demo/data/config.json` on the VM and restart just `interastra-demo-api`. The service reads these settings on startup. A zero limit pauses new model work. Preserve the usage ledger. To extend an exhausted demo, raise the cumulative cap above the amount already consumed.
- To immediately take the demo offline, run `ssh oracle-vm 'sudo docker stop interastra-demo-api'`. To resume without changing the invitation, run `ssh oracle-vm 'sudo docker start interastra-demo-api'`. The owner's private service is independent.
- To revoke the old link **and all copies of its ZIP**, run `npm run build:demo -- --rotate`, then `npm run deploy:demo`. The old link and old ZIP stop authorizing requests after the replacement service is live. Share the newly generated invitation. Rotation preserves the extension ID, the cumulative request ledger and the private installation.
- If provider quota runs out, restore allowance first. The demo's pause file is `/srv/interastra-demo/data/api-paused.json`. Clear only that pause state after confirming quota has returned. The usage ledger is `api-usage.json`. Keep it in place.
- Server downloads can be reused. Generated scenes, caches from the player, saved versions, repair drafts and job leases are isolated per installation. The optional featured example is a copy of an approved default result from an operator test. It is separate from all user profiles. New installations inherit only the selected scene and its source metadata with their original expiry. After seven days the welcome page returns to **Open YouTube** and users can continue generating their own experiments.
