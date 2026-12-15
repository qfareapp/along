import test from "node:test";
import assert from "node:assert/strict";
import { createOutboxRunner } from "../apps/mobile/src/services/outboxRunner";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

test("drains messages queued while a send is in progress without overlapping workers", async () => {
  const firstSend = deferred();
  const queue = ["first"];
  const sent: string[] = [];
  let workers = 0;
  const run = createOutboxRunner(() => true, async () => {
    assert.equal(++workers, 1);
    const snapshot = queue.splice(0);
    if (snapshot.includes("first")) await firstSend.promise;
    sent.push(...snapshot);
    workers--;
    return true;
  });
  const initial = run("account");
  queue.push("second");
  await run("account");
  firstSend.resolve();
  await initial;
  assert.deepEqual(sent, ["first", "second"]);
});

test("does not immediately retry a transient failure", async () => {
  const firstSend = deferred();
  let calls = 0;
  const run = createOutboxRunner(() => true, async () => {
    calls++;
    await firstSend.promise;
    return false;
  });
  const initial = run("account");
  await run("account");
  firstSend.resolve();
  await initial;
  assert.equal(calls, 1);
});

test("a later sync retries queued messages after a temporary failure", async () => {
  const queue = ["one", "two"];
  const sent: string[] = [];
  let online = false;
  const run = createOutboxRunner(() => true, async () => {
    if (!online) return false;
    while (queue.length) sent.push(queue.shift()!);
    return true;
  });
  await run("account");
  assert.deepEqual(queue, ["one", "two"]);
  online = true;
  await run("account");
  assert.deepEqual(sent, ["one", "two"]);
  assert.deepEqual(queue, []);
});

test("does not restart a pending request after the account changes", async () => {
  const firstSend = deferred();
  let active = "first";
  const calls: string[] = [];
  const run = createOutboxRunner((owner: string) => owner === active, async (owner) => {
    calls.push(owner);
    await firstSend.promise;
    return true;
  });
  const initial = run("first");
  await run("first");
  active = "second";
  firstSend.resolve();
  await initial;
  assert.deepEqual(calls, ["first"]);
});
