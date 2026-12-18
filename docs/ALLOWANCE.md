# Capped competition services

A public web deployment requires its own spending ledger. The invitation build and private development server can share a separate testing ledger while retaining their existing request caps and isolated workspaces. A web visitor cannot spend from the invitation ledger. The operator sets all financial limits before starting the service.

## First deployment

Verify the provider project, unexpired prepaid balance, competing use, automatic top-ups, expiry and current [GPT-6.3 Astra prices](https://developers.openai.com/api/docs/models/gpt-6.3-astra). Use standard processing. Reserve enough credit for other applications, reporting lag and a safety margin. A local cutoff only governs requests sent by these services.

On the server create the private directory `/srv/interastra-web/data` for the website or `/srv/interastra-competition/data` for a combined testing pool. Use mode 0700 and owner 11003. The two extension start scripts bind the testing pool when its parent directory exists. Keep it outside the two media and profile directories.

Create a private JSON file for each pool outside Git. All fields are required integers.

| Field | Unit and meaning |
| --- | --- |
| start, end | UTC Unix milliseconds, end exclusive, maximum window 30 days |
| lifetime, daily | Millionths of a US dollar across this pool and per UTC day |
| visitor, network, calls | Responses requests per UTC day for one installation or browser, one network and the whole pool |

Run `npm run allowance -- web /path/to/policy.json` or `npm run allowance -- testing /path/to/policy.json` once, then deploy the matching applications. Creation refuses to replace an existing ledger. Use the same command without a filename to view aggregate usage. The helper runs inside a network-disabled container without the provider mount. Never copy the policy, database or credentials into a release.

## How the cutoff works

Each model call, including a follow-up video read or repair, takes an immediate SQLite write transaction. Before sending, it reserves the documented maximum input at the most expensive standard cache-write rate and the maximum configured output at the long-context price, plus 10%. This requires about $41 of remaining headroom even for a small request. The service can pause before the nominal limit.

A response with valid usage settles once, using input, cache hits, cache writes by duration, and output. The report distinguishes calculated token cost (`amount`) from the conservative debit including the margin (`charged`). Missing cache detail uses the more expensive rate. Lost responses and invalid or missing usage retain the entire reservation (`held`). Compare the totals with the provider dashboard. Never clear a reservation to retry blindly.

Expiry, insufficient credit, an unreadable ledger or a `generation.paused` file beside the ledger stops new calls. Paid requests already in flight can settle. Existing examples, saved experiments and local controls remain available. Restarting, redeploying, and rolling over UTC midnight cannot reset lifetime totals. Keep the database, marker and any SQLite recovery files together on durable storage. Never use a fresh volume to recover a paused service.
