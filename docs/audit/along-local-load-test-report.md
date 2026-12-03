# Along local API load test

Executed **24 November 2026, 13:09–13:11 IST**. This is a measured local API benchmark, separate from the 315 regression tests. Production services were not targeted.

## Result

**1,515 measured requests succeeded, with zero failed response validations, HTTP errors, rate-limit responses or client timeouts.** The bounded ramp reached 40 virtual users. At 40 users, achieved throughput was **33.13 requests/second**, overall p95 latency **1,031 ms**, p99 **1,227 ms**, and maximum **1,342 ms**.

Latency increased substantially between 20 and 40 users. The API process averaged approximately one CPU core at the highest stage. Discovery was consistently the slowest endpoint. These observations identify a useful local profiling target; they do not establish a production user limit or prove the exact bottleneck.

## Workload and environment

- Windows laptop, AMD Ryzen 5 5600U, 12 logical CPUs, approximately 7.31 GiB total RAM. About 0.9 GiB was free during initial inspection; existing development applications remained running. The load generator, API and database shared this machine.
- Node.js 22.14.0. The API ran in a separate process via `tsx`, in test mode, with a 384 MiB JavaScript heap ceiling and MongoDB connection pool capped at 30.
- Disposable local MongoDB 8.2.6 single-node replica set, WiredTiger cache capped at 0.25 GiB. All Mongoose models initialized before serving requests. No external database or configurable target URL is accepted by the harness.
- **500 eligible synthetic users**, **2,500 conversations**, **50,000 existing direct messages**, one community with **500 memberships** and **1,000 existing community messages**. Each conversation initially contained 20 messages; the inbox distribution was approximately 10 conversations per user. This does not test deep per-user histories or very large inboxes.
- Successive stages of 1, 5, 10, 20 and 40 virtual users. Each stage admitted work for 20 seconds and drained in-flight requests before recording elapsed time. A worker waited 750 ms after each completed request. This is a **closed-loop** workload: offered traffic slows when responses slow. It does not measure a fixed arrival-rate overload ceiling.
- Intended mix: discovery 20%, inbox 20%, direct history 20%, community history 20%, direct message sends 10%, profile completion 10%. Finite stages produce slightly different actual proportions; endpoint counts are in the raw results.
- Unique authenticated fixtures and simulated client IPs per stage through a loopback-only trusted proxy. Normal API/member/message rate limits remained enabled. The test does **not** model hundreds of users sharing one airport/Wi-Fi IP; the aggregate per-IP quota was not stressed.
- Requests used real HTTP, authentication/session validation, database queries, transactional message writes and read updates. Responses were fully consumed and checked for expected data structure and, where applicable, conversation identity. No automatic retries concealed failures. This benchmark did not perform a post-run database reconciliation of every acknowledged write; functional transaction/idempotency coverage belongs to the regression suite.
- Push delivery disabled; production startup, scheduled workers and socket attachment were not started. SMTP, media hosting, APNs/FCM, payment services and production APIs were not exercised. Tokens stayed in process memory and are absent from the results files.

## Measured ramp

Percentiles include response download and JSON parsing. RPS includes the final drain/think interval, so it is achieved throughput for this harness rather than a configured arrival rate.

| Virtual users | Requests | Failed | Requests/sec | p50 ms | p95 ms | p99 ms | Max ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 23 | 0 | 1.14 | 41 | 421 | 431 | 431 |
| 5 | 115 | 0 | 5.60 | 43 | 449 | 562 | 586 |
| 10 | 230 | 0 | 11.11 | 45 | 465 | 501 | 549 |
| 20 | 448 | 0 | 21.32 | 68 | 533 | 607 | 655 |
| 40 | 699 | 0 | 33.13 | 352 | 1,031 | 1,227 | 1,342 |

## Endpoints at 40 virtual users

| Endpoint | Samples | p50 ms | p95 ms | p99 ms |
| --- | ---: | ---: | ---: | ---: |
| Discovery | 139 | 917 | 1,227 | 1,325 |
| Inbox | 137 | 302 | 681 | 1,035 |
| Direct history | 139 | 175 | 720 | 1,026 |
| Community history | 146 | 365 | 718 | 1,002 |
| Send direct message | 69 | 377 | 821 | 1,054 |
| Profile completion | 69 | 43 | 323 | 676 |

## API process resources

CPU percentages are relative to **one logical core**, not the entire 12-thread machine, and can exceed 100% through native/background work. Memory values are sampled process RSS during each stage; they exclude the database, load generator and existing development servers. Event-loop values are the largest one-second sampled p95 within a stage, not a single percentile over the entire run.

| Virtual users | Peak API RSS MiB | Mean CPU, one core % | Max sampled event-loop p95 ms |
| --- | ---: | ---: | ---: |
| 1 | 193 | 8.4 | 32.3 |
| 5 | 167 | 24.7 | 33.2 |
| 10 | 171 | 38.8 | 32.4 |
| 20 | 159 | 64.9 | 37.7 |
| 40 | 174 | 103.1 | 97.3 |

## Interpretation and outstanding coverage

No errors occurred in the tested workload. At 20 users, overall p95 was 533 ms; at 40 users it approximately doubled while throughput grew by only 55%. That is evidence of increasing contention under this local configuration. The measurements alone cannot separate API CPU, query cost, database contention and interference from other local applications. Discovery warrants targeted profiling first because it had the largest latencies even at low concurrency.

No production latency SLO was agreed before the run, so this report does not declare a production pass/fail. Percentiles from these short stages, especially low-count endpoint samples, are approximate and not statistically strong capacity evidence. No maximum sustainable throughput, production concurrent-user capacity or long-term memory-leak conclusion can be drawn.

Still untested: a sustained soak; fixed arrival-rate overload and recovery; a larger user catalog; hundreds of inbox threads and long histories per member; a shared community write hotspot; login/password hashing; registration; uploads; airport transitions; group message writes; socket/game traffic; push queue/provider delivery; restart/failover; multiple API instances; production network, TLS, proxy and Atlas latency. These require representative staging runs and explicit acceptance targets.

No application behavior was changed to improve the numbers. New files are local test tooling and this report. The disposable database and test API process were stopped after the run; existing development services were preserved.

## Reproduce and evidence

From `D:\Along\apps\api`:

```powershell
$env:MONGOMS_SYSTEM_BINARY='D:\Along\mongodb-binaries\mongod-x64-win32-8.2.6.exe'
$env:MONGOMS_SYSTEM_BINARY_VERSION_CHECK='false'
npm run test:load:local
```

The harness creates its own loopback server and database. It stops the ramp above a 5% failure rate or when sampled free host memory falls below 150 MiB after a stage. This is a bounded guard, not continuous host resource protection.

- Raw measured results: [along-local-load-test-results.json](./along-local-load-test-results.json).
- Harness: [load-test.ts](../../apps/api/scripts/load-test.ts), [load-server.ts](../../apps/api/scripts/load-server.ts).
- Ignored local logs: `.tmp/load-test-run.log`, `.tmp/load-test/server.log`.
- Total measured requests exclude the ten warmup requests. All measured outcomes were HTTP 200 or 201 and passed the harness's response checks. The highest tested level was chosen to bound this laptop's resource use; higher concurrency was not attempted.
