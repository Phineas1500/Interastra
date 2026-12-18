# Private video retrieval for the website

Visitors paste an authorized YouTube link at [interastra.dev](https://interastra.dev/) and click **Make interactive**. No extension, sign-in, VPN or local process is required for the website. The optional worker runs on the operator’s Raspberry Pi.

## What happens on a click

1. Oracle checks for a fresh, complete video, including any source the operator already staged. A different timestamp or an explicit new experiment can reuse the same media. Experiments, edits and browser identities remain separate.
2. On a miss, Oracle tries its signed-out YouTube downloader. The public website may make one private attempt after a server-side human check or a recognized connection failure. Explicit private, membership, age, region, copyright, size and rate-limit errors stop retrieval. The worker has no account cookies.
3. Oracle signs the video ID and a single-use time-limited nonce. The Pi receives those values over Tailscale. It can fetch only a canonical YouTube video ID. It never receives the visitor’s URL, IP address, selected moment, edits, local files or model credentials. YouTube sees the worker’s internet connection during retrieval.
4. The Pi downloads the complete lesson into temporary memory-backed storage, sends its length, SHA-256 digest and contents, then removes its copy. Oracle checks the length, digest and media with FFprobe before publishing the file with an atomic rename. FFmpeg supplies the requested frames and audio on Oracle.
5. If retrieval fails, the visitor can choose a prepared lesson, open an authorized file or use the extension on YouTube. A source failure uses no model request. The public extension can reuse a completed server download and retains its foreground playback path. The invitation and private deployments do not use this worker.

## Limits and storage

| Resource | Default behavior |
| --- | --- |
| Original video | Up to 320 MiB and 24 hours. The downloader prefers a bounded AVC stream up to 1080p and can choose a lower resolution. |
| New web downloads | Up to 3,200 MiB in `/srv/interastra-web/data/api-cache/acquired`, separate from the existing staged library. Expiry is seven days from receipt. Use does not extend expiry. |
| Eviction | Remove expired sources and favor recent access when space is needed. Protect sources in use during a job. Interrupted transfers stay out of the cache. |
| Concurrent visitors | Share a transfer for the same video. Cancel it when the last requester leaves. The Pi runs one download at a time. |
| Private fallback attempts | Up to 6 per network and 12 overall in a rolling hour, 50 overall in 24 hours. Failures and cancellations count. Oracle persists times and hashed network identifiers without video IDs. A failed transfer also has a two-minute cooldown per video. |
| Model usage | The [existing spending cutoff](ALLOWANCE.md) applies independently. A cached file can save download time while a new experiment still uses model credits. Downloading the file makes no model call. |

These are attempt limits. At the maximum file size, 50 completed transfers would send about 15.6 GiB of video from the worker to Oracle in a day, plus network overhead. The worker also downloads the lessons from YouTube. No other server or visitor traffic is routed through the Pi.

## Operator checks

From a configured checkout, `npm run deploy:source -- --status` reports whether the running web API has the worker enabled, the count and bytes of acquired media, and the last hour and day of attempts. When enabled it also checks the signed connection. It prints no video IDs, addresses or credentials. For a signed health check alone run `npm run deploy:source -- --health`. Neither command downloads a video or calls a model.

To pause new private attempts immediately on Oracle, run the following on the Oracle host. In-flight transfers may finish. The site can still use its cache and direct connection.

```sh
sudo touch /srv/interastra-web/source/client/disabled
```

To resume, remove just that marker on Oracle, then run the status command again from the checkout.

```sh
sudo unlink /srv/interastra-web/source/client/disabled
```

On the Pi, `systemctl is-active interastra-source interastra-source-link` checks the two services. To take the device out of service, pause new attempts on Oracle first, then run `sudo systemctl disable --now interastra-source.service` on the Pi. The listener follows the worker. To bring it back, use `sudo systemctl enable --now interastra-source.service` and resume from Oracle. These controls leave Tailscale routing and other containers alone.

## Installing or updating a worker

The deployment targets a configured Oracle web service and a trusted Linux worker on the same private Tailscale network. Use SSH aliases with verified host keys and noninteractive sudo. The script uses the existing `oracle-vm` alias for the web host. Supply the worker’s SSH alias yourself. Keep hostnames, keys and credentials outside the checkout.

The worker needs systemd, Docker, Tailscale, socat, setpriv and an unused numeric UID and GID 11004. Both hosts need the same compatible `interastra-media:20261212` image from [the media recipe](../deploy/oracle/Dockerfile). Transfer the clean image with Docker save and load if necessary. The installer compares the filesystem layers before activation. Keep both clocks synchronized.

```sh
npm run deploy:source -- --check
npm run deploy:source -- --install WORKER_SSH_ALIAS
npm run deploy:web -- --check
npm run deploy:web
npm run deploy:source -- --status
```

The install creates a dedicated Ed25519 key on Oracle and transfers only its public half to the worker. A signed check from Oracle must pass before the install is marked ready. On a failed check the installer restores the last confirmed worker release if available. The web release mounts the signing directory read-only when configured. A default deployment without a configured worker continues with direct retrieval.

The worker container has a read-only root, no published ports, no added capabilities, bounded CPU, process and file sizes, and temporary storage. A restricted host listener binds to the Pi’s Tailscale address on TCP 47639, accepts the exact Oracle peer address and connects to one owner-only Unix socket. The worker verifies the signature, clock and nonce before starting a download. This requires no exit node, inbound router port or general-purpose proxy.

The deployed Pi kernel lacks Docker memory-controller support. A watchdog stops a job when the container process RSS exceeds 1 GiB or host available memory falls below 768 MiB. It samples pressure periodically, so memory use can briefly exceed these thresholds. The temporary filesystem is capped at 680 MiB.

For live QA, see the [Chrome results and commands](WEB.md#automatic-retrieval-and-cache-reuse). Use an authorized source and check the spending allowance first. A new visitor profile isolates saved scenes but does not clear the shared Oracle media cache.
