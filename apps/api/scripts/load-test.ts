// Bounded closed-loop local HTTP test; no target URL can be supplied.
import crypto from "node:crypto";
import os from "node:os";
import fs from "node:fs/promises";
import path from "node:path";
import { fork } from "node:child_process";
import { MongoMemoryReplSet } from "mongodb-memory-server";
const output = path.resolve("../../.tmp/load-test");
await fs.mkdir(output, { recursive: true });
const startedAt = new Date().toISOString();
const database = await MongoMemoryReplSet.create({
  replSet: { count: 1 },
  instanceOpts: [{ args: ["--wiredTigerCacheSizeGB", "0.25"] }],
});
const child = fork(path.resolve("scripts/load-server.ts"), [], {
  execArgv: ["--max-old-space-size=384", "--import", "tsx"],
  stdio: ["ignore", "pipe", "pipe", "ipc"],
  windowsHide: true,
  env: {
    ...process.env,
    DOTENV_CONFIG_PATH: path.join(output, "no-env-file"),
    ALONG_LOCAL_LOAD: "true",
    NODE_ENV: "test",
    MONGODB_URI: database.getUri(),
    JWT_SECRET: crypto.randomBytes(48).toString("hex"),
    ADMIN_AUTH_MODE: "mfa",
    TRUST_PROXY_HOPS: "1",
    PUSH_NOTIFICATIONS_ENABLED: "false",
    PHOTO_STORAGE: "mongodb",
    SMTP_URL: "",
    SMTP_HOST: "",
    OPERATIONS_ALERT_URL: undefined,
  },
});
const log = await fs.open(path.join(output, "server.log"), "w");
child.stdout?.on("data", (chunk) => void log.appendFile(chunk));
child.stderr?.on("data", (chunk) => void log.appendFile(chunk));
type Actor = { id: string; thread: string; token: string };
type Ready = {
  kind: "ready";
  port: number;
  actors: Actor[];
  community: string;
  fixture: unknown;
};
type Sample = {
  kind: "sample";
  rssMb: number;
  heapMb: number;
  cpuOneCorePct: number;
  eventLoopP95Ms: number;
};
let samples: Sample[] = [];
child.on("message", (message) => {
  if ((message as Sample).kind === "sample") samples.push(message as Sample);
});
const percentile = (values: number[], p: number) =>
  values.length
    ? [...values].sort((a, b) => a - b)[
        Math.max(0, Math.ceil(values.length * p) - 1)
      ]!
    : null;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
type Observation = { name: string; ms: number; status: number; valid: boolean };
const stages: unknown[] = [];
try {
  const ready = await new Promise<Ready>((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Fixture startup exceeded 4 minutes")),
      240000,
    );
    child.on("message", (message) => {
      if ((message as Ready).kind === "ready") {
        clearTimeout(timeout);
        resolve(message as Ready);
      }
    });
    child.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error(`Server exited ${code}; see server.log`));
    });
  });
  console.log("Isolated fixtures ready:", JSON.stringify(ready.fixture));
  const origin = `http://127.0.0.1:${ready.port}/api/v1`;
  const operations = [
    "discovery",
    "inbox",
    "thread",
    "community",
    "discovery",
    "inbox",
    "thread",
    "send",
    "completion",
    "community",
  ];
  async function request(
    actor: Actor,
    name: string,
    ip: string,
    sequence: number,
  ): Promise<Observation> {
    const url =
      name === "discovery"
        ? "/discovery?limit=20"
        : name === "inbox"
          ? "/conversations/inbox?limit=20"
          : name === "thread"
            ? `/conversations/${actor.thread}`
            : name === "community"
              ? `/communities/${ready.community}/messages`
              : name === "send"
                ? `/conversations/${actor.thread}/messages`
                : "/profile/completion";
    const before = performance.now();
    try {
      const response = await fetch(origin + url, {
        method: name === "send" ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${actor.token}`,
          "X-Forwarded-For": ip,
          "Content-Type": "application/json",
        },
        ...(name === "send"
          ? {
              body: JSON.stringify({
                text: "Synthetic load message",
                clientId: `local-load-${sequence}`,
              }),
            }
          : {}),
        signal: AbortSignal.timeout(15000),
      });
      const body = await response.json();
      const data = body.data;
      const valid =
        response.ok &&
        (name === "send"
          ? typeof data?.id === "string"
          : name === "thread"
            ? Array.isArray(data?.messages) && data.id === actor.thread
            : name === "inbox"
              ? Array.isArray(data?.items) &&
                typeof data.totalUnread === "number"
              : name === "community"
                ? Array.isArray(data?.items)
                : name === "discovery"
                  ? Array.isArray(data)
                  : data?.activated === true);
      return {
        name,
        ms: performance.now() - before,
        status: response.status,
        valid,
      };
    } catch {
      return { name, ms: performance.now() - before, status: 0, valid: false };
    }
  }
  // Warm paths before measured stages. Tokens are fixtures, not persisted to reports.
  for (const [i, name] of operations.entries()) {
    const observation = await request(
      ready.actors[499]!,
      name,
      "198.18.255.1",
      -i,
    );
    if (!observation.valid)
      throw new Error(
        `Warmup failed for ${name}: HTTP ${observation.status}; inspect fixture shape before loading`,
      );
  }
  for (const [stageIndex, concurrency] of [1, 5, 10, 20, 40].entries()) {
    samples = [];
    const observations: Observation[] = [],
      started = performance.now(),
      durationMs = 20000;
    let sequence = stageIndex * 100000;
    const memoryBefore = os.freemem();
    console.log(
      `Starting ${concurrency} virtual users for 20s, 750ms think time`,
    );
    await Promise.all(
      Array.from({ length: concurrency }, async (_, worker) => {
        const actor = ready.actors[stageIndex * 60 + worker]!,
          ip = `198.18.${stageIndex}.${worker + 1}`;
        let step = worker;
        while (performance.now() - started < durationMs) {
          observations.push(
            await request(
              actor,
              operations[step++ % operations.length]!,
              ip,
              sequence++,
            ),
          );
          await sleep(750);
        }
      }),
    );
    const elapsed = (performance.now() - started) / 1000;
    const summarize = (rows: Observation[]) => ({
      requests: rows.length,
      successful: rows.filter((row) => row.valid).length,
      errorRate:
        rows.filter((row) => !row.valid).length / Math.max(rows.length, 1),
      statuses: rows.reduce<Record<string, number>>(
        (acc, row) => ((acc[row.status] = (acc[row.status] ?? 0) + 1), acc),
        {},
      ),
      p50Ms: percentile(
        rows.map((row) => row.ms),
        0.5,
      ),
      p95Ms: percentile(
        rows.map((row) => row.ms),
        0.95,
      ),
      p99Ms: percentile(
        rows.map((row) => row.ms),
        0.99,
      ),
      maxMs: rows.length ? Math.max(...rows.map((row) => row.ms)) : null,
    });
    const result = {
      concurrency,
      durationSec: elapsed,
      thinkTimeMs: 750,
      achievedRps: observations.length / elapsed,
      ...summarize(observations),
      perEndpoint: Object.fromEntries(
        [...new Set(operations)].map((name) => [
          name,
          summarize(observations.filter((row) => row.name === name)),
        ]),
      ),
      resources: {
        apiPeakRssMb: samples.length
          ? Math.max(...samples.map((row) => row.rssMb))
          : null,
        apiPeakHeapMb: samples.length
          ? Math.max(...samples.map((row) => row.heapMb))
          : null,
        apiMeanCpuOneCorePct: samples.length
          ? samples.reduce((sum, row) => sum + row.cpuOneCorePct, 0) /
            samples.length
          : null,
        eventLoopP95MsMax: samples.length
          ? Math.max(...samples.map((row) => row.eventLoopP95Ms))
          : null,
        hostFreeMbBefore: memoryBefore / 1048576,
        hostFreeMbAfter: os.freemem() / 1048576,
      },
    };
    stages.push(result);
    console.log(JSON.stringify(result));
    if (result.errorRate > 0.05 || os.freemem() < 150 * 1048576) {
      console.log(
        "Stopping ramp: error or host-memory safety threshold reached.",
      );
      break;
    }
    await sleep(1000);
  }
  await fs.writeFile(
    path.join(output, "results.json"),
    JSON.stringify(
      {
        startedAt,
        finishedAt: new Date().toISOString(),
        platform: os.platform(),
        node: process.version,
        logicalCpus: os.cpus().length,
        totalMemoryGb: os.totalmem() / 1073741824,
        fixture: ready.fixture,
        model:
          "closed-loop, 20-second stages, 750ms think time, no retries; separate API and client processes; localhost single-node MongoDB replica set; rate limits enabled; synthetic per-user client IPs through a loopback-only trusted proxy",
        stages,
      },
      null,
      2,
    ),
  );
} finally {
  if (child.connected) child.send({ kind: "stop" });
  await Promise.race([
    new Promise((resolve) => child.once("exit", resolve)),
    sleep(10000),
  ]);
  if (child.exitCode === null) child.kill();
  await database.stop();
  await log.close();
}
