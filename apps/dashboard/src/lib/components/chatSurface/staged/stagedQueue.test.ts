import type { StagedEntry, StagedEntryFile, StagedTarget } from "./types";
import { Duration, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  expiringQueues,
  isEntryUploaded,
  queueBehind,
  queuePlacement,
  STAGED_QUEUE_WINDOW,
  waitsInQueue,
} from "./stagedQueue";

const STREAM: StagedTarget = { kind: "circle", teamId: "team-launch", postId: undefined };

const PANE: StagedTarget = { kind: "circle", teamId: "team-launch", postId: "post-pricing" };

const NOW = 10 * 60_000;

const WINDOW_MS = Duration.toMillis(STAGED_QUEUE_WINDOW);

const entry = (overrides: Partial<StagedEntry> & Pick<StagedEntry, "messageId">): StagedEntry => ({
  memberId: "member-sam",
  target: STREAM,
  composerKey: "circleChat:team-launch",
  body: { type: "doc", content: [] },
  replyToMessageId: undefined,
  memo: false,
  product: "web",
  sentAt: NOW - 10_000,
  order: NOW - 10_000,
  queue: overrides.messageId,
  conversationIds: undefined,
  files: [],
  state: "pending",
  ...overrides,
});

const file = (overrides: Partial<StagedEntryFile> = {}): StagedEntryFile => ({
  localId: "local-deck",
  kind: "file",
  blob: new Blob(["pdf"]),
  fileName: "deck.pdf",
  mimeType: "application/pdf",
  fileSize: 3,
  ...overrides,
});

describe("queuePlacement", () => {
  it("queues behind your pending upload in the same place sent under 20 seconds ago", () => {
    const head = entry({ messageId: "head" });

    expect(queuePlacement({ entries: [head], target: STREAM, now: NOW })).toEqual(
      Option.some({ queue: "head", behind: "head" }),
    );
  });

  it("joins the head's queue when the newest pending message is itself queued", () => {
    const head = entry({ messageId: "head", sentAt: NOW - 150_000, order: NOW - 150_000 });
    const second = entry({ messageId: "second", queue: "head", order: NOW - 5000 });

    expect(queuePlacement({ entries: [head, second], target: STREAM, now: NOW })).toEqual(
      Option.some({ queue: "head", behind: "head" }),
    );
  });

  it("posts normally once 20 seconds have passed", () => {
    const head = entry({
      messageId: "head",
      sentAt: NOW - WINDOW_MS,
      order: NOW - WINDOW_MS,
    });

    expect(Option.isNone(queuePlacement({ entries: [head], target: STREAM, now: NOW }))).toBe(true);
  });

  it("never queues across destinations", () => {
    const head = entry({ messageId: "head", target: PANE });

    expect(Option.isNone(queuePlacement({ entries: [head], target: STREAM, now: NOW }))).toBe(true);
  });

  it("names a pending message still on the server when the head has failed", () => {
    const head = entry({ messageId: "head", state: "failed", order: NOW - 15_000 });
    const second = entry({ messageId: "second", queue: "head", order: NOW - 5000 });

    expect(queuePlacement({ entries: [head, second], target: STREAM, now: NOW })).toEqual(
      Option.some({ queue: "head", behind: "second" }),
    );
  });

  it("queues behind a failed head that still holds its queue", () => {
    const head = entry({ messageId: "head", state: "failed" });

    expect(queuePlacement({ entries: [head], target: STREAM, now: NOW })).toEqual(
      Option.some({ queue: "head", behind: "head" }),
    );
  });

  it("counts the 20 seconds from the newest message held in that place", () => {
    const head = entry({
      messageId: "head",
      state: "failed",
      sentAt: NOW - 10 * 60_000,
      order: NOW - 10 * 60_000,
    });
    const waiting = entry({
      messageId: "waiting",
      queue: "head",
      sentAt: NOW - 5000,
      order: NOW - 5000,
    });

    expect(queuePlacement({ entries: [head, waiting], target: STREAM, now: NOW })).toEqual(
      Option.some({ queue: "head", behind: "waiting" }),
    );
    expect(
      Option.isNone(
        queuePlacement({
          entries: [head, waiting],
          target: STREAM,
          now: NOW + WINDOW_MS,
        }),
      ),
    ).toBe(true);
  });

  it("leaves out a message whose row is gone", () => {
    const head = entry({ messageId: "head", state: "gone" });

    expect(Option.isNone(queuePlacement({ entries: [head], target: STREAM, now: NOW }))).toBe(true);
  });
});

describe("queue order", () => {
  it("waits while anything earlier in its queue is still there", () => {
    const head = entry({ messageId: "head", order: 1 });
    const second = entry({ messageId: "second", queue: "head", order: 2 });

    expect(waitsInQueue(second, [head, second])).toBe(true);
    expect(waitsInQueue(head, [head, second])).toBe(false);
    expect(waitsInQueue(second, [second])).toBe(false);
  });

  it("names someone else in the queue for the server and nobody when alone", () => {
    const head = entry({ messageId: "head", order: 1 });
    const second = entry({ messageId: "second", queue: "head", order: 2 });

    expect(queueBehind(second, [head, second])).toEqual(Option.some("head"));
    expect(Option.isNone(queueBehind(second, [second]))).toBe(true);
  });

  it("names a waiting message before a failed head, and the failed head when nothing waits", () => {
    const head = entry({ messageId: "head", order: 1, state: "failed" });
    const second = entry({ messageId: "second", queue: "head", order: 2 });
    const third = entry({ messageId: "third", queue: "head", order: 3 });

    expect(queueBehind(third, [head, second, third])).toEqual(Option.some("second"));
    expect(queueBehind(second, [head, second])).toEqual(Option.some("head"));
  });

  it("stops waiting on a message whose row is gone", () => {
    const head = entry({ messageId: "head", order: 1, state: "gone" });
    const second = entry({ messageId: "second", queue: "head", order: 2 });

    expect(waitsInQueue(second, [head, second])).toBe(false);
    expect(Option.isNone(queueBehind(second, [head, second]))).toBe(true);
  });
});

describe("expiringQueues", () => {
  const SWEPT = NOW - 60_000;

  const idsOf = (queues: ReadonlyArray<ReadonlyArray<StagedEntry>>) =>
    queues.map((queue) => queue.map(({ messageId }) => messageId));

  const idle = () => false;

  it("expires a failed head older than the sweep with every message waiting behind it, in order", () => {
    const head = entry({ messageId: "head", state: "failed", sentAt: NOW - 90_000, order: 1 });
    const third = entry({ messageId: "third", queue: "head", sentAt: NOW - 70_000, order: 3 });
    const second = entry({ messageId: "second", queue: "head", sentAt: NOW - 80_000, order: 2 });

    expect(
      idsOf(expiringQueues({ entries: [third, head, second], sentBefore: SWEPT, isRunning: idle })),
    ).toEqual([["head", "second", "third"]]);
  });

  it("keeps a failed head younger than the sweep and everything behind it", () => {
    const head = entry({ messageId: "head", state: "failed", sentAt: NOW - 30_000, order: 1 });
    const second = entry({ messageId: "second", queue: "head", sentAt: NOW - 20_000, order: 2 });

    expect(
      idsOf(expiringQueues({ entries: [head, second], sentBefore: SWEPT, isRunning: idle })),
    ).toEqual([[]]);
  });

  it("stops at a message whose run is in flight and keeps everything after it", () => {
    const head = entry({ messageId: "head", state: "failed", sentAt: NOW - 90_000, order: 1 });
    const second = entry({ messageId: "second", queue: "head", sentAt: NOW - 80_000, order: 2 });
    const third = entry({ messageId: "third", queue: "head", sentAt: NOW - 70_000, order: 3 });

    expect(
      idsOf(
        expiringQueues({
          entries: [head, second, third],
          sentBefore: SWEPT,
          isRunning: (messageId) => messageId === "second",
        }),
      ),
    ).toEqual([["head"]]);
  });

  it("returns a follower younger than the sweep to its queue once the head expires", () => {
    const head = entry({ messageId: "head", state: "failed", sentAt: NOW - 90_000, order: 1 });
    const second = entry({ messageId: "second", queue: "head", sentAt: NOW - 30_000, order: 2 });

    expect(
      idsOf(expiringQueues({ entries: [head, second], sentBefore: SWEPT, isRunning: idle })),
    ).toEqual([["head"]]);
  });

  it("expires an unconfirmed pending head older than the sweep with its queue, unless it runs", () => {
    const head = entry({ messageId: "head", sentAt: NOW - 90_000, order: 1 });
    const second = entry({ messageId: "second", queue: "head", sentAt: NOW - 80_000, order: 2 });

    expect(
      idsOf(expiringQueues({ entries: [second, head], sentBefore: SWEPT, isRunning: idle })),
    ).toEqual([["head", "second"]]);
    expect(
      idsOf(
        expiringQueues({
          entries: [head, second],
          sentBefore: SWEPT,
          isRunning: (messageId) => messageId === "head",
        }),
      ),
    ).toEqual([[]]);
  });

  it("leaves a confirmed pending head to its own run and skips messages already gone", () => {
    const pendingHead = entry({
      messageId: "pending",
      sentAt: NOW - 90_000,
      order: 1,
      confirmedAt: NOW - 89_000,
    });
    const behindPending = entry({
      messageId: "behind",
      queue: "pending",
      state: "failed",
      sentAt: NOW - 80_000,
      order: 2,
    });
    const goneHead = entry({ messageId: "gone", state: "gone", sentAt: NOW - 90_000, order: 3 });
    const failedHead = entry({
      messageId: "failed",
      queue: "gone",
      state: "failed",
      sentAt: NOW - 85_000,
      order: 4,
    });

    expect(
      idsOf(
        expiringQueues({
          entries: [pendingHead, behindPending, goneHead, failedHead],
          sentBefore: SWEPT,
          isRunning: idle,
        }),
      ),
    ).toEqual([[], ["failed"]]);
  });
});

describe("isEntryUploaded", () => {
  it("needs every upload id and the details of documents", () => {
    expect(
      isEntryUploaded(entry({ messageId: "a", files: [file({ uploadedId: "upload-a" })] })),
    ).toBe(false);
    expect(
      isEntryUploaded(
        entry({
          messageId: "a",
          files: [file({ uploadedId: "upload-a", details: { pages: 4, preview: null } })],
        }),
      ),
    ).toBe(true);
    expect(
      isEntryUploaded(entry({ messageId: "b", files: [file({ kind: "image", uploadedId: "x" })] })),
    ).toBe(true);
    expect(isEntryUploaded(entry({ messageId: "c", files: [] }))).toBe(true);
  });
});
