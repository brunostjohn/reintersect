import type { StagedEntry, StagedEntryFile, StagedProgressEvent } from "./types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NO_FILE_DETAILS } from "$lib/components/circleChat/composer/chatUploadNodes";
import { StagedHeld } from "./stagedHeld.svelte";
import { heldUploadsOf } from "./stagedUploads";

const DECK: StagedEntryFile = {
  localId: "local-deck",
  kind: "file",
  blob: new Blob(["deck"], { type: "application/pdf" }),
  fileName: "Launch deck.pdf",
  mimeType: "application/pdf",
  fileSize: 4,
};

const SHEET: StagedEntryFile = {
  localId: "local-sheet",
  kind: "file",
  blob: new Blob(["tier,price"], { type: "text/csv" }),
  fileName: "Pricing tiers.csv",
  mimeType: "text/csv",
  fileSize: 10,
};

const entryWith = (files: ReadonlyArray<StagedEntryFile>): StagedEntry => ({
  messageId: "message-1",
  memberId: "member-sam",
  target: { kind: "circle", teamId: "team-launch", postId: undefined },
  composerKey: "circle:team-launch",
  body: { type: "doc", content: [] },
  replyToMessageId: undefined,
  memo: false,
  product: "web",
  sentAt: 1,
  order: 1,
  queue: "message-1",
  conversationIds: undefined,
  files,
  state: "pending",
});

const progressOf = (localId: string, progress: number): StagedProgressEvent => ({
  kind: "progress",
  messageId: "message-1",
  localId,
  progress,
});

const helds: StagedHeld[] = [];

const makeHeld = () => {
  const held = new StagedHeld({ preload: () => () => undefined });

  helds.push(held);

  return held;
};

const resume = (held: StagedHeld, entry: StagedEntry) =>
  held.hold({ entry, uploads: heldUploadsOf(entry), volatile: false, owner: "worker" });

afterEach(() => {
  for (const held of helds.splice(0)) held.clear();
  vi.useRealTimers();
});

describe("StagedHeld progress", () => {
  it("keeps progress that arrives before a resumed entry is held and shows it once it is", () => {
    const held = makeHeld();

    held.progress(progressOf(DECK.localId, 64));
    resume(held, entryWith([DECK]));

    expect(held.attachment("message-1", DECK.localId)).toMatchObject({
      status: "uploading",
      progress: 64,
    });
  });

  it("shows the latest progress per file for an entry this page never held", () => {
    const held = makeHeld();

    held.progress(progressOf(DECK.localId, 30));
    held.progress(progressOf(SHEET.localId, 100));
    held.progress(progressOf(DECK.localId, 12));

    expect(held.attachment("message-1", DECK.localId)).toEqual({
      status: "uploading",
      progress: 12,
    });
    expect(held.attachment("message-1", SHEET.localId)).toEqual({
      status: "uploading",
      progress: 100,
    });
    expect(held.attachment("message-1", "local-unknown")).toBeUndefined();
  });

  it("shows a stored file as uploaded at 100 while the message is still finishing", () => {
    const held = makeHeld();

    held.progress(progressOf(DECK.localId, 80));
    resume(held, entryWith([{ ...DECK, uploadedId: "upload-deck", details: NO_FILE_DETAILS }]));

    expect(held.attachment("message-1", DECK.localId)).toMatchObject({
      status: "uploaded",
      progress: 100,
    });
  });

  it("forgets the progress once the message is published or gone", () => {
    const held = makeHeld();

    held.progress(progressOf(DECK.localId, 50));
    held.published("message-1");

    expect(held.attachment("message-1", DECK.localId)).toBeUndefined();

    held.progress({ ...progressOf(DECK.localId, 50), messageId: "message-2" });
    held.forget("message-2");

    expect(held.attachment("message-2", DECK.localId)).toBeUndefined();
  });
});

describe("StagedHeld failures", () => {
  it("reads an upload failure as failed and keeps the queue behind it waiting", () => {
    const held = makeHeld();
    const head: StagedEntry = {
      ...entryWith([{ ...DECK, failed: true }]),
      state: "failed",
    };
    const queued: StagedEntry = {
      ...entryWith([]),
      messageId: "message-2",
      sentAt: 2,
      order: 2,
    };

    resume(held, head);
    resume(held, queued);

    expect(held.isFailed("message-1")).toBe(true);
    expect(held.isQueued("message-2")).toBe(true);
  });

  it("doesn't read a refused publish as a failed upload", () => {
    const held = makeHeld();

    resume(held, { ...entryWith([DECK]), state: "failed" });

    expect(held.isFailed("message-1")).toBe(false);
  });
});

describe("StagedHeld restart", () => {
  it("forgets the failed attempt's progress when the message runs again", () => {
    const held = makeHeld();
    const failed: StagedEntry = { ...entryWith([{ ...DECK, failed: true }]), state: "failed" };

    resume(held, failed);
    held.progress(progressOf(DECK.localId, 70));
    held.restart({
      entry: entryWith([DECK]),
      uploads: heldUploadsOf(entryWith([DECK])),
      volatile: false,
      owner: "page",
    });

    expect(held.isFailed("message-1")).toBe(false);
    expect(held.attachment("message-1", DECK.localId)?.progress).not.toBe(70);
  });
});

describe("StagedHeld memory and gone rows", () => {
  it("counts only a failed message kept in memory as unsaved", () => {
    const held = makeHeld();

    held.hold({ entry: entryWith([DECK]), uploads: [], volatile: true, owner: "page" });

    expect(held.hasUnsaved).toBe(false);

    held.snapshot("message-1", { ...entryWith([{ ...DECK, failed: true }]), state: "failed" });

    expect(held.hasUnsaved).toBe(true);

    held.setVolatile("message-1", false);

    expect(held.hasUnsaved).toBe(false);
  });

  it("keeps a message whose row is gone out of publishing, pending and the queue", () => {
    const held = makeHeld();

    resume(held, entryWith([DECK]));
    resume(held, { ...entryWith([]), messageId: "message-2", sentAt: 2, order: 2 });
    held.beginPublish("message-1");
    held.markGone("message-1");

    expect(held.isPublishing("message-1")).toBe(false);
    expect(held.pending.map(({ messageId }) => messageId)).toEqual(["message-2"]);
    expect(held.isQueued("message-2")).toBe(false);
    expect(held.uploads("message-1")).toEqual([]);
  });

  it("reports a failed message until it is gone, so the kicks keep checking its age", () => {
    const held = makeHeld();

    resume(held, entryWith([DECK]));

    expect(held.hasFailed).toBe(false);

    held.snapshot("message-1", { ...entryWith([{ ...DECK, failed: true }]), state: "failed" });

    expect(held.hasFailed).toBe(true);

    held.markGone("message-1");

    expect(held.hasFailed).toBe(false);
  });
});

describe("StagedHeld published messages", () => {
  it("remembers a published message after its hand-off ends", () => {
    vi.useFakeTimers();

    const held = makeHeld();

    held.published("message-1");

    expect(held.isHandingOff("message-1")).toBe(true);
    expect(held.wasPublished("message-1")).toBe(true);

    vi.advanceTimersByTime(2000);

    expect(held.isHandingOff("message-1")).toBe(false);
    expect(held.isPublishing("message-1")).toBe(false);
    expect(held.wasPublished("message-1")).toBe(true);
    expect(held.wasPublished("message-2")).toBe(false);
  });

  it("remembers messages published before this page held them until it is cleared", () => {
    const held = makeHeld();

    held.notePublished(["message-1", "message-2"]);

    expect(held.wasPublished("message-1")).toBe(true);
    expect(held.wasPublished("message-2")).toBe(true);
    expect(held.wasPublished("message-3")).toBe(false);
    expect(held.isPublishing("message-1")).toBe(false);

    held.clear();

    expect(held.wasPublished("message-1")).toBe(false);
    expect(held.wasPublished("message-2")).toBe(false);
  });
});
