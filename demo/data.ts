/**
 * Fictional demo data for the offline IssueClip playground.
 * Synthetic secrets are assembled at runtime from fragments so that no
 * credential-looking string exists in the repository (keeps check:secrets green).
 */

export interface DemoComment {
  id: string;
  author: string;
  role?: string;
  bot?: boolean;
  created: string;
  review?: boolean;
  file?: string;
  body: string;
}

export interface DemoDiffFile {
  path: string;
  additions: number;
  deletions: number;
  patch?: string;
}

export interface DemoThread {
  kind: "issue" | "pr";
  repo: string;
  number: number;
  state: string;
  url: string;
  title: string;
  author: string;
  created: string;
  labels: string[];
  body: string;
  comments: DemoComment[];
  diffFiles?: DemoDiffFile[];
}

export interface DemoSecrets {
  gh: string;
  openai: string;
  pg: string;
  jwt: string;
}

export function demoSecrets(): DemoSecrets {
  const gh = ["ghp", "_", "DemoFake", "0123456789", "abcdefghij", "KLMNOP"].join("");
  const openai = ["sk", "-", "proj", "-", "DemoFake", "Key0123456789", "abcdefghijkl"].join("");
  const pg = ["postgres", "://", "cache_app", ":", "DemoFake", "DbPass77", "@", "db.internal:5432/edge_cache"].join("");
  const jwt = ["Bearer ", "eyJ", "hbGciOiJIUzI1NiJ9", ".", "eyJzdWIiOiJkZW1vLWZha2UifQ", ".", "demoFakeSig0123456789"].join("");
  return { gh, openai, pg, jwt };
}

function ciLog(): string {
  const lines = [
    "2026-12-18T09:14:02.113Z ##[group]Run npm test",
    "2026-12-18T09:14:02.402Z > edge-cache@2.4.1 test",
    "2026-12-18T09:14:02.403Z > vitest run --reporter=verbose",
    "2026-12-18T09:14:04.881Z RUN  v3.2.4 /home/runner/work/edge-cache/edge-cache",
    "2026-12-18T09:14:06.120Z  ✓ test/lru.test.ts (14 tests) 212ms",
    "2026-12-18T09:14:06.904Z  ✓ test/ttl.test.ts (9 tests) 188ms",
    "2026-12-18T09:14:07.551Z  ✓ test/metrics.test.ts (6 tests) 97ms",
    "2026-12-18T09:14:08.230Z  ✓ test/config.test.ts (11 tests) 64ms",
  ];
  for (let i = 1; i <= 22; i++) {
    lines.push(`2026-12-18T09:14:${String(9 + Math.floor(i / 3)).padStart(2, "0")}.${String(100 + i * 7).slice(0, 3)}Z  ✓ test/pool/shard-${String(i).padStart(2, "0")}.test.ts (4 tests) ${40 + i}ms`);
  }
  lines.push(
    "2026-12-18T09:14:21.004Z  ❯ test/pool/invalidate.test.ts (7 tests | 2 failed) 1842ms",
    "2026-12-18T09:14:21.006Z    × invalidates all replicas after a write > times out waiting for ack 1503ms",
    "2026-12-18T09:14:21.007Z    × reuses pooled connections after invalidation > expected 3 to be 0",
    "2026-12-18T09:14:21.010Z ",
    "2026-12-18T09:14:21.011Z ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯",
    "2026-12-18T09:14:21.012Z Error: Connection pool exhausted: timed out acquiring a client after 1500ms",
    "2026-12-18T09:14:21.013Z     at Pool.acquire (/home/runner/work/edge-cache/edge-cache/src/pool/pool.ts:142:13)",
    "2026-12-18T09:14:21.014Z     at Invalidator.broadcast (/home/runner/work/edge-cache/edge-cache/src/invalidate.ts:88:24)",
    "2026-12-18T09:14:21.015Z     at processTicksAndRejections (node:internal/process/task_queues:95:5)",
    "2026-12-18T09:14:21.016Z     at runTest (/home/runner/work/edge-cache/edge-cache/node_modules/vitest/dist/run.js:311:9)",
    "2026-12-18T09:14:21.020Z AssertionError: expected 3 to be 0 // Object.is equality",
    "2026-12-18T09:14:21.021Z     at /home/runner/work/edge-cache/edge-cache/test/pool/invalidate.test.ts:77:21",
    "2026-12-18T09:14:22.400Z  Test Files  1 failed | 26 passed (27)",
    "2026-12-18T09:14:22.401Z       Tests  2 failed | 131 passed (133)",
    "2026-12-18T09:14:22.410Z ##[error]Process completed with exit code 1.",
  );
  return ["<details><summary>CI log: test (ubuntu-latest, node 22)</summary>", "", "```", ...lines, "```", "", "</details>"].join("\n");
}

export function issueThread(s: DemoSecrets): DemoThread {
  return {
    kind: "issue",
    repo: "acme-lab/edge-cache",
    number: 418,
    state: "open",
    url: "https://github.com/acme-lab/edge-cache/issues/418",
    title: "Connection pool exhausted after cache invalidation under burst writes",
    author: "mira-chen",
    created: "2026-12-17T08:12:00Z",
    labels: ["bug", "performance", "pool"],
    body: [
      "### Summary",
      "",
      "After deploying 2.4.1, burst writes to a hot key cause every edge replica to invalidate at the same moment. Each invalidation opens a fresh connection instead of reusing the pooled one, and the pool (`max = 20`) is exhausted within ~2 seconds. Reads then fail with `Connection pool exhausted`.",
      "",
      "### Reproduction",
      "",
      "1. Start 3 replicas with `POOL_MAX=20`.",
      "2. Run `npm run bench:burst -- --writes 500 --key hot`.",
      "3. Watch `edge_pool_waiting` climb while `edge_pool_idle` drops to 0.",
      "",
      "### Environment (staging)",
      "",
      "I exported the staging env to compare; please ignore the credentials, they are rotated:",
      "",
      "```",
      `DATABASE_URL=${s.pg}`,
      `GITHUB_TOKEN=${s.gh}`,
      "POOL_MAX=20",
      "INVALIDATION_FANOUT=all",
      "```",
      "",
      "### Expected",
      "",
      "Invalidation messages reuse idle pooled connections; waiting clients are bounded and time out cleanly.",
    ].join("\n"),
    comments: [
      {
        id: "c1",
        author: "dependabot[bot]",
        bot: true,
        created: "2026-12-17T08:30:00Z",
        body: [
          "Dependabot couldn't find a dependency named for this issue. Here are the open update PRs:",
          "",
          "| Package | From | To | PR |",
          "| --- | --- | --- | --- |",
          "| vitest | 3.2.1 | 3.2.4 | #401 |",
          "| pg | 8.12.0 | 8.13.1 | #409 |",
          "| typescript | 5.8.2 | 5.9.0 | #412 |",
        ].join("\n"),
      },
      {
        id: "c2",
        author: "jonas-wei",
        role: "Contributor",
        created: "2026-12-17T10:05:00Z",
        body: "I can reproduce on 2.4.1 but not on 2.3.x. Bisecting points at #397, which moved invalidation onto its own client factory. That factory calls `new Client()` directly and never returns the socket to the pool.",
      },
      {
        id: "c3",
        author: "mira-chen",
        role: "Author",
        created: "2026-12-17T10:40:00Z",
        body: "Thanks!",
      },
      {
        id: "c4",
        author: "github-actions[bot]",
        bot: true,
        created: "2026-12-18T09:15:00Z",
        body: ["Nightly regression run on `main` failed for this scenario.", "", ciLog()].join("\n"),
      },
      {
        id: "c5",
        author: "lena-ortiz",
        role: "Maintainer",
        created: "2026-12-18T11:22:00Z",
        body: [
          "Confirmed the root cause Jonas described. Two separate problems:",
          "",
          "- `InvalidationClientFactory.create()` bypasses `Pool.acquire()`, so released sockets are closed rather than recycled.",
          "- The fan-out sends one invalidation per replica per write, so a burst of 500 writes produces 1,500 invalidations.",
          "",
          "Proposed fix: route invalidation through the shared pool and coalesce invalidations for the same key within a 50 ms window. I'll open a PR.",
        ].join("\n"),
      },
      {
        id: "c6",
        author: "tomas-berg",
        role: "Contributor",
        created: "2026-12-18T14:02:00Z",
        body: [
          "While debugging I captured a request from the staging admin API. The auth header leaked into my terminal history:",
          "",
          "```",
          `curl -H "Authorization: ${s.jwt}" https://staging.edge.internal/admin/pool`,
          "```",
          "",
          "Response showed `waiting: 47, idle: 0, total: 20`, which matches the leak theory.",
        ].join("\n"),
      },
      {
        id: "c7",
        author: "jonas-wei",
        role: "Contributor",
        created: "2026-12-19T09:10:00Z",
        body: [
          "One more data point: setting `INVALIDATION_FANOUT=owner` reduces the failures but stale reads go up to ~300 ms on non-owner replicas, so it is only a mitigation.",
          "",
          "I pulled the failing job log from the PR checks to compare with the nightly run:",
          "",
          ciLog(),
        ].join("\n"),
      },
      {
        id: "c9",
        author: "priya-nair",
        role: "Contributor",
        created: "2026-12-20T08:05:00Z",
        body: [
          "I profiled the pool on the 2.4.1 branch with `--inspect` and async hooks. The timeline for a single burst looks like this:",
          "",
          "- t+0 ms: write lands on replica A, invalidation broadcast starts for B and C.",
          "- t+40 ms: each broadcast creates a dedicated client; sockets in `CLOSE_WAIT` start accumulating.",
          "- t+900 ms: `total` reaches `max`, new acquires queue in `_pendingQueue`.",
          "- t+1500 ms: queued acquires reject with the timeout error from `Pool.acquire()`.",
          "",
          "The important detail is that the dedicated clients are never registered in `pool._clients`, so the pool believes its capacity is free while the server is already at `max_connections` for this role. That explains why `edge_pool_idle` reads 0 while Postgres shows many idle sessions from the same application name.",
          "",
          "A server-side check: `select application_name, state, count(*) from pg_stat_activity group by 1, 2;` showed 61 idle sessions labelled `edge-cache-invalidator` during the burst, versus 20 allowed by the pool. So the leak is on the client side bookkeeping, not a slow query.",
        ].join("\n"),
      },
      {
        id: "c10",
        author: "mira-chen",
        role: "Author",
        created: "2026-12-20T10:30:00Z",
        body: [
          "Thanks Priya, that matches what I saw in the metrics dashboard. I also checked whether raising `POOL_MAX` helps. It delays the failure but does not prevent it:",
          "",
          "| POOL_MAX | burst writes | timeouts | p99 read latency |",
          "| --- | --- | --- | --- |",
          "| 20 | 500 | 143 | 1.9 s |",
          "| 40 | 500 | 88 | 1.6 s |",
          "| 80 | 500 | 12 | 1.1 s |",
          "| 80 | 1000 | 205 | 2.4 s |",
          "",
          "So capacity tuning only moves the threshold. Coalescing plus pooled reuse is the right fix. I would also like a metric for invalidation clients that bypass the pool, so a regression is visible before users report timeouts.",
        ].join("\n"),
      },
      {
        id: "c11",
        author: "lena-ortiz",
        role: "Maintainer",
        created: "2026-12-21T09:00:00Z",
        body: [
          "Design notes for the coalescing window, so reviewers know what to look for in #422:",
          "",
          "1. Invalidations are keyed by cache key plus namespace. A second invalidation for the same key inside 50 ms joins the pending broadcast instead of starting a new one.",
          "2. The window is trailing, not fixed: it extends while writes keep arriving, capped at 250 ms so a sustained write stream still propagates invalidations.",
          "3. Each broadcast acquires one pooled client per target replica and releases it in `finally`, including when the replica returns an error.",
          "4. Failed broadcasts are retried once with jitter; after that the key is marked suspect and the next read revalidates it.",
          "",
          "Open question: should the coalescing window be configurable per namespace? Multi-tenant deployments may want a shorter window for namespaces where staleness is more expensive than connection churn. I lean towards a single default for 2.4.2 and a config knob later.",
        ].join("\n"),
      },
      {
        id: "c12",
        author: "tomas-berg",
        role: "Contributor",
        created: "2026-12-21T13:20:00Z",
        body: [
          "On the configurable window: I would keep it fixed for now. We already have `INVALIDATION_FANOUT`, `POOL_MAX`, and `POOL_IDLE_TIMEOUT`, and operators told us in the last survey that pool tuning is the most confusing part of deployment.",
          "",
          "What would help more is documentation that explains the relationship between burst size, replica count and pool size. A short table in the operations guide would have saved me a day of debugging this week.",
          "",
          "Also, can we add the suspect-key path to the regression suite? It is easy to break silently because reads still succeed, just with older data.",
        ].join("\n"),
      },
      {
        id: "c13",
        author: "jonas-wei",
        role: "Contributor",
        created: "2026-12-22T07:45:00Z",
        body: [
          "I ran the branch from #422 through a longer soak: 30 minutes of mixed traffic with bursts every 20 seconds, 3 replicas, `POOL_MAX=20`.",
          "",
          "- pool timeouts: 0 (baseline on 2.4.1: 1,870)",
          "- invalidation broadcasts: reduced by 71% thanks to coalescing",
          "- stale read window: p99 62 ms, max 240 ms during the largest burst",
          "- idle sessions on Postgres: stable at 20 or fewer",
          "",
          "One regression: the suspect-key counter never increments in the soak, even when I killed a replica mid-broadcast. Either the retry always succeeds in this setup or the counter is not wired up. Worth checking before release.",
        ].join("\n"),
      },
      {
        id: "c14",
        author: "lena-ortiz",
        role: "Maintainer",
        created: "2026-12-22T15:10:00Z",
        body: [
          "Good catch on the suspect-key counter. It was incremented only in the fan-out path for `owner` mode, so `all` mode never touched it. Fixed on the branch, with a test that drops the replica connection between broadcast and ack.",
          "",
          "Plan for 2.4.2: merge #422 after one more review, backport to the 2.3 line only if someone asks, and add the operations guide table Tomas suggested as a follow-up docs issue. I will keep this issue open until the release is published so the benchmark numbers stay easy to find.",
        ].join("\n"),
      },
      {
        id: "c15",
        author: "priya-nair",
        role: "Contributor",
        created: "2026-12-23T08:10:00Z",
        body: [
          "Following up on the suspect-key fix, I checked how the retry path interacts with read-your-writes guarantees for clients that pin to a replica.",
          "",
          "When a pinned client writes and then immediately reads the same key, the local replica applies the invalidation synchronously, so the writer always sees its own update. The risk is on the other replicas: if the broadcast is coalesced and the window extends to the 250 ms cap, a reader on replica C can observe the previous value for up to that cap plus network latency. In the soak this stayed under 240 ms, which is acceptable for our edge use case, but it should be documented as a bound rather than left implicit.",
          "",
          "I would propose stating the bound as `coalescing cap + broadcast RTT + retry delay` in the operations guide, with the defaults spelled out. That gives operators a number they can compare against their staleness budget.",
        ].join("\n"),
      },
      {
        id: "c16",
        author: "tomas-berg",
        role: "Contributor",
        created: "2026-12-23T11:40:00Z",
        body: [
          "I agree with documenting the bound. I also looked at memory usage of the coalescing map under a key-cardinality stress test: 200,000 distinct keys written once each, so nothing coalesces.",
          "",
          "- peak heap growth from the pending map: about 38 MB",
          "- entries were released within one window after the timer fired",
          "- no growth after the traffic stopped, so timers are being cleared correctly",
          "",
          "The map stores the key string, a timer handle and the list of target replicas per entry. If we ever support per-namespace windows, the timer bookkeeping should stay shared, otherwise the per-entry overhead grows. For now the numbers look fine.",
        ].join("\n"),
      },
      {
        id: "c17",
        author: "mira-chen",
        role: "Author",
        created: "2026-12-24T06:55:00Z",
        body: [
          "Thanks both. I added the staleness bound to the draft release notes and linked this issue. One question for Lena: does the retry use the same pooled client acquisition path, or does it create a new acquisition that could queue behind normal reads?",
          "",
          "If retries share the queue with reads, a burst of failures could still starve reads even though the leak itself is fixed. It might be worth giving invalidation acquisitions a separate, smaller limit so reads always keep some capacity.",
        ].join("\n"),
      },
      {
        id: "c18",
        author: "lena-ortiz",
        role: "Maintainer",
        created: "2026-12-24T14:25:00Z",
        body: [
          "Retries go through the same `Pool.acquire()`, so yes, they share the queue. I like the idea of reserving capacity for reads. A simple approach is to cap concurrent invalidation acquisitions at half of `POOL_MAX`, with invalidation work waiting on its own semaphore before it touches the pool.",
          "",
          "That keeps the change small and avoids a second pool. I will prototype it on top of #422 and post the burst numbers here. If it does not measurably improve tail latency under failure injection, we will leave it out of 2.4.2 and track it separately.",
        ].join("\n"),
      },
      {
        id: "c19",
        author: "jonas-wei",
        role: "Contributor",
        created: "2026-12-24T18:05:00Z",
        body: [
          "I tested the reserved-capacity prototype from Lena on the failure-injection setup: one replica is paused for 3 seconds every minute while burst writes continue.",
          "",
          "| variant | read p99 | read timeouts | invalidation backlog peak |",
          "| --- | --- | --- | --- |",
          "| no reservation | 840 ms | 37 | 26 |",
          "| 50% reservation | 310 ms | 0 | 41 |",
          "| 25% reservation | 520 ms | 4 | 33 |",
          "",
          "Reserving half of the pool for reads removes read timeouts entirely, at the cost of a larger invalidation backlog that drains within about 2 seconds after the replica resumes. The backlog is bounded because coalescing merges repeated invalidations for the same key while it waits. I think 50% is a reasonable default, but it should be expressed as a fraction so small pools with `POOL_MAX=4` still leave at least one connection for invalidations.",
        ].join("\n"),
      },
      {
        id: "c20",
        author: "priya-nair",
        role: "Contributor",
        created: "2026-12-25T09:30:00Z",
        body: [
          "Small pools are a good point. With `POOL_MAX=4`, half reserved means two connections for invalidations, which is fine, but with `POOL_MAX=2` rounding matters. I would compute the invalidation limit as `max(1, floor(POOL_MAX * fraction))` and clamp it so reads always keep at least one connection.",
          "",
          "Also, the semaphore wait should respect the same acquisition timeout as the pool, otherwise invalidation work can pile up indefinitely when a replica is unreachable. If the wait times out, the key should be marked suspect and the broadcast skipped, which matches the existing fallback behaviour.",
          "",
          "I can add tests for the `POOL_MAX=2` and `POOL_MAX=3` edge cases if we decide to include the reservation in 2.4.2.",
        ].join("\n"),
      },
      {
        id: "c21",
        author: "lena-ortiz",
        role: "Maintainer",
        created: "2026-12-25T15:45:00Z",
        body: [
          "Decision: include the reservation in 2.4.2 behind the existing #422 branch, with the fraction defaulting to 0.5 and the clamping rules Priya described. Jonas, please add the failure-injection scenario to the nightly workflow so we notice if the backlog stops draining.",
          "",
          "Summary of what 2.4.2 will contain for this issue: pooled invalidation clients, coalescing with a 50 ms trailing window capped at 250 ms, the suspect-key counter fix for `all` mode, reserved read capacity, and the documented staleness bound. Docs for the operations guide table follow in a separate issue.",
        ].join("\n"),
      },
      {
        id: "c22",
        author: "tomas-berg",
        role: "Contributor",
        created: "2026-12-25T19:20:00Z",
        body: [
          "I reviewed the updated branch. The clamping logic reads clearly, and the tests for small pools cover the rounding cases. Two observations from running the benchmark on ARM runners as well as x86:",
          "",
          "- the coalescing window behaves the same on both architectures, with the p99 stale window within 5 ms",
          "- acquisition timeouts on ARM were slightly longer under load, around 1.7 s versus 1.5 s, which looks like scheduler noise rather than a logic difference",
          "- the reserved-capacity semaphore did not change throughput for read-heavy traffic without failures",
          "",
          "Nothing blocking from my side. I will approve once the nightly failure-injection job has run green twice in a row, so we have evidence that the backlog drains reliably outside the local benchmark.",
        ].join("\n"),
      },
      {
        id: "c23",
        author: "jonas-wei",
        role: "Contributor",
        created: "2026-12-26T02:10:00Z",
        body: [
          "The nightly job is wired up. It runs the failure-injection scenario three times per night and fails if any read times out or if the invalidation backlog has not drained 10 seconds after the paused replica resumes.",
          "",
          "First run was green on both architectures, and the second run finished overnight without a single acquisition timeout or suspect-key fallback, which is the result we wanted before tagging the release candidate. I also added the backlog depth as a metric, `edge_invalidation_backlog`, so the dashboard from the original report now shows whether invalidations are waiting on the semaphore or on the pool itself. That distinction was impossible to see before and would have shortened this investigation considerably.",
        ].join("\n"),
      },
      {
        id: "c8",
        author: "lena-ortiz",
        role: "Maintainer",
        created: "2026-12-19T16:45:00Z",
        body: "Fix is up in #422. Please re-run the burst benchmark against that branch before we cut 2.4.2.",
      },
    ],
  };
}

export function prThread(s: DemoSecrets): DemoThread {
  return {
    kind: "pr",
    repo: "acme-lab/edge-cache",
    number: 422,
    state: "open",
    url: "https://github.com/acme-lab/edge-cache/pull/422",
    title: "Reuse pooled connections for invalidation and coalesce bursts",
    author: "lena-ortiz",
    created: "2026-12-19T16:40:00Z",
    labels: ["bug", "pool"],
    body: [
      "Fixes #418.",
      "",
      "- Route `InvalidationClientFactory` through the shared `Pool.acquire()` / `release()` path.",
      "- Coalesce invalidations for the same key within a 50 ms window.",
      "- Add a regression test for burst writes across 3 replicas.",
      "",
      "Benchmark after the change: 0 pool timeouts over 10 runs of 500 burst writes (previously 10/10 failed).",
    ].join("\n"),
    comments: [
      {
        id: "p1",
        author: "github-actions[bot]",
        bot: true,
        created: "2026-12-19T16:44:00Z",
        body: ["✅ **Preview deployment ready**", "", "| Name | Status | Preview |", "| --- | --- | --- |", "| docs | Ready | staging preview |"].join("\n"),
      },
      {
        id: "p2",
        author: "jonas-wei",
        role: "Contributor",
        created: "2026-12-19T18:02:00Z",
        review: true,
        file: "src/pool/invalidation-factory.ts",
        body: "Nit: `release()` should be in a `finally` block, otherwise a rejected broadcast leaks the client again.",
      },
      {
        id: "p3",
        author: "codecov[bot]",
        bot: true,
        created: "2026-12-19T18:10:00Z",
        body: ["## Codecov Report", "", "| Files | Coverage |", "| --- | --- |", "| src/pool | 94.1% |", "| src/invalidate.ts | 91.7% |"].join("\n"),
      },
      {
        id: "p4",
        author: "mira-chen",
        role: "Contributor",
        created: "2026-12-20T07:30:00Z",
        body: [
          "Tested on staging. My local script used this key by mistake, rotating now:",
          "",
          "```",
          `OPENAI_API_KEY=${s.openai}`,
          "```",
          "",
          "Burst benchmark passes 10/10. LGTM once the `finally` nit is addressed.",
        ].join("\n"),
      },
      {
        id: "p5",
        author: "lena-ortiz",
        role: "Maintainer",
        created: "2026-12-20T09:12:00Z",
        body: "Moved `release()` into `finally` in 3f9c2ab and added a test that rejects the broadcast on purpose.",
      },
    ],
    diffFiles: [
      {
        path: "src/pool/invalidation-factory.ts",
        additions: 18,
        deletions: 9,
        patch: [
          "@@ -12,9 +12,18 @@ export class InvalidationClientFactory {",
          "-    const client = new Client(this.config);",
          "-    await client.connect();",
          "-    return client;",
          "+    const client = await this.pool.acquire();",
          "+    return client;",
        ].join("\n"),
      },
      { path: "src/invalidate.ts", additions: 24, deletions: 6 },
      { path: "test/pool/invalidate.test.ts", additions: 41, deletions: 0 },
    ],
  };
}
