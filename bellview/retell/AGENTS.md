# Bellview Retell work

Paid Retell testing is paused at the owner's request. Before any billable Retell action, explain its purpose, estimated cost and proposed spending cap, and obtain the owner's approval. Do not treat restored credits, a request to fix code, or a request for local testing as approval to spend. Even a playground preflight can be billable. Never purchase credits or change auto-recharge without explicit authorization.

Use `npm run retell:offline` for local validation. It does not call Retell or another model. The network tripwire applies inside the test process; it is not a sandbox for untrusted code. Preserve the original failed results and distinguish mocked route checks from live model behavior. Do not claim call readiness from offline passes. Retell deployment, phone calls and paid simulations are not part of the offline command.
