/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { RowUpgradeScheduler } from "./rowUpgradeQueue";
import { createRowUpgradeQueue, createRowUpgradeTicket, nextUpgradeGrant } from "./rowUpgradeQueue";

const manualScheduler = () => {
  const frames = new Map<number, () => void>();
  const flushes: Array<() => void> = [];
  const clock = { now: 0, nextHandle: 1 };

  const scheduler: RowUpgradeScheduler = {
    frame: (run) => {
      const handle = clock.nextHandle;
      clock.nextHandle += 1;
      frames.set(handle, run);

      return handle;
    },
    cancelFrame: (handle) => {
      frames.delete(handle);
    },
    afterFlush: (run) => {
      flushes.push(run);
    },
    now: () => clock.now,
  };

  const runFrame = (spentMs = 0) => {
    const [entry] = frames;
    if (entry === undefined) return false;

    const [handle, run] = entry;
    frames.delete(handle);
    run();
    clock.now += spentMs;
    for (const flush of flushes.splice(0)) flush();

    return true;
  };

  return { scheduler, runFrame, pendingFrames: () => frames.size };
};

const tickets = (count: number) =>
  Array.from({ length: count }, () => createRowUpgradeTicket(false));

const grantedCount = (all: ReadonlyArray<ReturnType<typeof createRowUpgradeTicket>>) =>
  all.filter((ticket) => ticket.granted()).length;

describe("nextUpgradeGrant", () => {
  it("doubles while the frame stays under budget, up to eight", () => {
    expect(nextUpgradeGrant({ grant: 3, spentMs: 1, remaining: 10 })).toBe(6);
    expect(nextUpgradeGrant({ grant: 6, spentMs: 1, remaining: 10 })).toBe(8);
  });

  it("halves over budget but never below three", () => {
    expect(nextUpgradeGrant({ grant: 8, spentMs: 9, remaining: 10 })).toBe(4);
    expect(nextUpgradeGrant({ grant: 4, spentMs: 9, remaining: 10 })).toBe(3);
  });

  it("resets to three once the queue is empty", () => {
    expect(nextUpgradeGrant({ grant: 8, spentMs: 1, remaining: 0 })).toBe(3);
  });
});

describe("createRowUpgradeTicket", () => {
  it("notifies subscribers once and stays granted", () => {
    const ticket = createRowUpgradeTicket(false);
    const listener = jest.fn();

    ticket.subscribe(listener);
    ticket.grant();
    ticket.grant();

    expect(ticket.granted()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("createRowUpgradeQueue", () => {
  it("waits for ready before draining", () => {
    const { scheduler, runFrame, pendingFrames } = manualScheduler();
    const queue = createRowUpgradeQueue(scheduler);
    const rows = tickets(2);

    for (const ticket of rows) queue.request(ticket);

    expect(pendingFrames()).toBe(0);

    queue.setReady(true);
    runFrame();

    expect(grantedCount(rows)).toBe(2);
  });

  it("grants three in the first frame and grows the grant while under budget", () => {
    const { scheduler, runFrame } = manualScheduler();
    const queue = createRowUpgradeQueue(scheduler);
    const rows = tickets(20);

    for (const ticket of rows) queue.request(ticket);
    queue.setReady(true);

    runFrame(1);
    expect(grantedCount(rows)).toBe(3);

    runFrame(1);
    expect(grantedCount(rows)).toBe(9);

    runFrame(1);
    expect(grantedCount(rows)).toBe(17);
  });

  it("shrinks the grant after a frame over budget", () => {
    const { scheduler, runFrame } = manualScheduler();
    const queue = createRowUpgradeQueue(scheduler);
    const rows = tickets(30);

    for (const ticket of rows) queue.request(ticket);
    queue.setReady(true);

    runFrame(1);
    runFrame(1);
    runFrame(10);
    expect(grantedCount(rows)).toBe(17);

    runFrame(1);
    expect(grantedCount(rows)).toBe(21);
  });

  it("drops cancelled requests and skips rows already upgraded by touch", () => {
    const { scheduler, runFrame } = manualScheduler();
    const queue = createRowUpgradeQueue(scheduler);
    const [cancelled, touched, waiting] = tickets(3);

    if (cancelled === undefined || touched === undefined || waiting === undefined) {
      throw new Error("expected three tickets");
    }

    const cancel = queue.request(cancelled);
    queue.request(touched);
    queue.request(waiting);
    cancel();
    touched.grant();
    queue.setReady(true);
    runFrame();

    expect(cancelled.granted()).toBe(false);
    expect(waiting.granted()).toBe(true);
  });

  it("stops granting when ready turns false mid-drain", () => {
    const { scheduler, runFrame } = manualScheduler();
    const queue = createRowUpgradeQueue(scheduler);
    const rows = tickets(10);

    for (const ticket of rows) queue.request(ticket);
    queue.setReady(true);
    runFrame(1);
    queue.setReady(false);
    runFrame(1);

    expect(grantedCount(rows)).toBe(3);
  });

  it("cancels the pending frame on dispose", () => {
    const { scheduler, pendingFrames } = manualScheduler();
    const queue = createRowUpgradeQueue(scheduler);

    queue.setReady(true);
    queue.request(createRowUpgradeTicket(false));
    queue.dispose();

    expect(pendingFrames()).toBe(0);
  });
});
