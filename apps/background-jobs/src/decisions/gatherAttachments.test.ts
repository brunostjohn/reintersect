import type { MemoryAttachmentDerivative } from "#memory/sourceAttachments";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Cause, Duration, Effect, Exit, Fiber, HashMap, TestClock } from "effect";
import { vi } from "vitest";
import {
  DECISION_ATTACHMENT_MAX_REREADS,
  DECISION_ATTACHMENT_RETRY_DELAY,
  DECISION_ATTACHMENT_RETRY_JITTER,
  loadDecisionAttachmentContexts,
} from "./gatherAttachments";

const MAX_READINESS_WAIT = Duration.times(
  DECISION_ATTACHMENT_RETRY_DELAY,
  DECISION_ATTACHMENT_MAX_REREADS * DECISION_ATTACHMENT_RETRY_JITTER.max,
);

const derivative = (overrides: Partial<MemoryAttachmentDerivative> = {}) => ({
  caption: "",
  derivationRevision: 1,
  extractedText: "Pilot p95 was 180 ms.",
  ocrText: "",
  summaryShort: "",
  summaryText: "",
  ...overrides,
});

const upload = (derived: MemoryAttachmentDerivative | null) => ({
  id: "file-1",
  fileName: "timing.txt",
  mimeType: "text/plain",
  fileSize: 30,
  uploadLocation: "Post",
  locationId: "post-1",
  derivative: derived,
  videoAsset: null,
});

const document = (ids: ReadonlyArray<string>) => ({
  type: "doc",
  content: ids.map((id) => ({ type: "file", attrs: { id } })),
});

const options = {
  organizationId: "organization-1",
  post: { id: "post-1", content: document(["file-1"]) },
  comments: [],
};

describe("decision attachment readiness", () => {
  it.effect("reads ready post and reply derivatives without waiting", () =>
    Effect.gen(function* () {
      const findMany = vi.fn(() =>
        Effect.succeed([
          upload(derivative()),
          {
            ...upload(derivative({ extractedText: "", ocrText: "Release gate: amber" })),
            id: "image-1",
            fileName: "status.png",
            mimeType: "image/png",
            uploadLocation: "Comment",
            locationId: "reply-1",
          },
        ]),
      );
      const contexts = yield* loadDecisionAttachmentContexts({
        ...options,
        comments: [{ id: "reply-1", content: document(["image-1"]) }],
      }).pipe(Effect.provideService(PrismaService, { fileUpload: { findMany } } as never));

      expect(HashMap.get(contexts, "post-1")).toMatchObject({
        value: { attachmentContext: expect.stringContaining("Pilot p95 was 180 ms.") },
      });
      expect(HashMap.get(contexts, "reply-1")).toMatchObject({
        value: { attachmentContext: expect.stringContaining("Release gate: amber") },
      });
      expect(findMany).toHaveBeenCalledTimes(1);
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: { in: ["file-1", "image-1"] },
            status: "Uploaded",
            member: { organizationId: "organization-1" },
            OR: [
              { uploadLocation: "Post", locationId: "post-1" },
              { uploadLocation: "Comment", locationId: "reply-1" },
            ],
          },
        }),
      );
    }),
  );

  it.effect("waits for missing and pending derivatives, then uses the first ready reading", () =>
    Effect.gen(function* () {
      const findMany = vi
        .fn(() => Effect.succeed([upload(derivative())]))
        .mockReturnValueOnce(Effect.succeed([upload(null)]))
        .mockReturnValueOnce(Effect.succeed([upload(derivative({ derivationRevision: 0 }))]));
      const fiber = yield* loadDecisionAttachmentContexts(options).pipe(
        Effect.provideService(PrismaService, { fileUpload: { findMany } } as never),
        Effect.fork,
      );

      yield* TestClock.adjust(MAX_READINESS_WAIT);
      const contexts = yield* Fiber.join(fiber);

      expect(HashMap.get(contexts, "post-1")).toMatchObject({
        value: { attachmentContext: expect.stringContaining("Pilot p95 was 180 ms.") },
      });
      expect(findMany).toHaveBeenCalledTimes(3);
    }),
  );

  it.effect("falls back to markers within the bounded readiness schedule", () =>
    Effect.gen(function* () {
      const findMany = vi.fn(() => Effect.succeed([upload(derivative({ derivationRevision: 0 }))]));
      const fiber = yield* loadDecisionAttachmentContexts(options).pipe(
        Effect.provideService(PrismaService, { fileUpload: { findMany } } as never),
        Effect.fork,
      );

      yield* TestClock.adjust(MAX_READINESS_WAIT);
      const contexts = yield* Fiber.join(fiber);

      expect(HashMap.get(contexts, "post-1")).toMatchObject({
        value: {
          attachmentContext:
            '[attachments shared with this message]\n[file "timing.txt" (text/plain, 30 B) asset:file-1]',
        },
      });
      expect(findMany).toHaveBeenCalledTimes(DECISION_ATTACHMENT_MAX_REREADS + 1);
    }),
  );

  it.effect("does not wait for terminal empty derivatives or absent uploads", () =>
    Effect.gen(function* () {
      const findMany = vi.fn(() =>
        Effect.succeed([
          {
            ...upload(derivative({ extractedText: "" })),
            fileName: "archive.zip",
            mimeType: "application/zip",
          },
        ]),
      );
      const contexts = yield* loadDecisionAttachmentContexts({
        ...options,
        post: { ...options.post, content: document(["file-1", "missing-file"]) },
      }).pipe(Effect.provideService(PrismaService, { fileUpload: { findMany } } as never));

      expect(HashMap.get(contexts, "post-1")).toMatchObject({
        value: { attachmentContext: expect.stringContaining("archive.zip") },
      });
      expect(findMany).toHaveBeenCalledTimes(1);
    }),
  );

  it.effect("ignores videos and pending attachments beyond the rendered message limit", () =>
    Effect.gen(function* () {
      const ready = Array.from({ length: 6 }, (_, index) => ({
        ...upload(derivative()),
        id: `file-${index + 1}`,
      }));
      const findMany = vi.fn(() =>
        Effect.succeed([
          ...ready,
          { ...upload(null), id: "file-7" },
          { ...upload(null), id: "video-1", fileName: "demo.mp4", mimeType: "video/mp4" },
        ]),
      );
      const contexts = yield* loadDecisionAttachmentContexts({
        ...options,
        post: {
          ...options.post,
          content: document(["video-1", ...ready.map(({ id }) => id), "file-7"]),
        },
      }).pipe(Effect.provideService(PrismaService, { fileUpload: { findMany } } as never));

      const context = HashMap.unsafeGet(contexts, "post-1").attachmentContext;
      expect(context).toContain("asset:file-6");
      expect(context).not.toContain("asset:file-7");
      expect(context).not.toContain("video-1");
      expect(findMany).toHaveBeenCalledTimes(1);
    }),
  );

  it.effect("preserves a database read failure without retrying it", () =>
    Effect.gen(function* () {
      const findMany = vi.fn(() => Effect.fail("database unavailable"));
      const exit = yield* loadDecisionAttachmentContexts(options).pipe(
        Effect.provideService(PrismaService, { fileUpload: { findMany } } as never),
        Effect.exit,
      );

      expect(exit).toEqual(Exit.fail("database unavailable"));
      expect(findMany).toHaveBeenCalledTimes(1);
    }),
  );

  it.effect("interrupts the pending wait without another read", () =>
    Effect.gen(function* () {
      const findMany = vi.fn(() => Effect.succeed([upload(null)]));
      const fiber = yield* loadDecisionAttachmentContexts(options).pipe(
        Effect.provideService(PrismaService, { fileUpload: { findMany } } as never),
        Effect.fork,
      );

      yield* TestClock.adjust(
        Duration.times(DECISION_ATTACHMENT_RETRY_DELAY, DECISION_ATTACHMENT_RETRY_JITTER.min / 2),
      );
      const exit = yield* Fiber.interrupt(fiber);
      yield* TestClock.adjust(MAX_READINESS_WAIT);

      expect(Exit.isFailure(exit) && Cause.isInterrupted(exit.cause)).toBe(true);
      expect(findMany).toHaveBeenCalledTimes(1);
    }),
  );
});
