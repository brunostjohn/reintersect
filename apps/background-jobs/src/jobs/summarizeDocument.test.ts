import type { SummaryUpload } from "#jobs/summarizeDocument/upload";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AiObservability, AiPrivacyMode, PosthogService } from "@reintersect/effect/services";
import { Effect, FiberRef, Layer, Option } from "effect";
import { vi } from "vitest";
import { SummarizeDocument } from "#jobs/summarizeDocument";
import { TINY_DOCUMENT_SUMMARY_BYTES } from "#jobs/summarizeDocument/input";
import { SearchSyncScheduler } from "#services/searchSync";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const fakes = vi.hoisted(() => ({
  active: { value: true },
  generate: vi.fn(),
  record: vi.fn(),
}));

vi.mock("#jobs/summarizeDocument/generate", async (importOriginal) => {
  const { Effect: EffectModule } = await import("effect");

  return {
    ...(await importOriginal<typeof import("#jobs/summarizeDocument/generate")>()),
    documentSummariesActive: EffectModule.sync(() => fakes.active.value),
    generateDocumentSummary: fakes.generate,
  };
});

vi.mock("#memory/documentMemory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#memory/documentMemory")>()),
  recordDocumentMemory: fakes.record,
}));

const CREATED_AT = new Date("2026-09-20T10:00:00.000Z");

const REVENUE = `Revenue grew. ${"Ferry revenue rose on the Dunmore route. ".repeat(14)}`.trim();
const COSTS = `Costs fell. ${"Fuel costs dropped after the new contract. ".repeat(10)}`.trim();

const GENERATED = {
  model: "google/gemini-3.5-flash-lite",
  shortSummary: "Harbourline's Q2 report: revenue up 11 percent.",
  summary: "Quarterly operating report for Harbourline Ferries. Revenue rose 11 percent.",
};

const UPLOAD: SummaryUpload = {
  id: "file-1",
  agentAttachmentSource: null,
  createdAt: CREATED_AT,
  fileName: "q2-report.pdf",
  locationId: "post-1",
  memberId: "member-1",
  mimeType: "application/pdf",
  status: "Uploaded",
  uploadLocation: "Post",
  member: { organizationId: "org-1", userId: "user-1" },
  derivative: { derivationRevision: 3, summarizedRevision: 0, summaryText: "" },
  parts: [
    { charCount: REVENUE.length, index: 0, kind: "Page", label: "1", text: REVENUE },
    { charCount: COSTS.length, index: 1, kind: "Page", label: "2", text: COSTS },
  ],
  agentConversation: null,
  agentConversationAttachment: null,
};

const DISCORD_REPLY_ID = "reply-discord";

const UnreachedServices = Layer.mergeAll(
  Layer.succeed(AgentMemory, {} as never),
  Layer.succeed(AiObservability, {} as never),
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  Layer.succeed(PosthogService, {} as never),
  MemorySchedulingNoop,
);

const makeLayer = (upload: SummaryUpload | null, updated = 1) => {
  const synced: string[] = [];
  const updateMany = vi.fn(() => Effect.succeed({ count: updated }));
  const layer = Layer.mergeAll(
    UnreachedServices,
    Layer.succeed(PrismaService, {
      fileUpload: { findUnique: vi.fn(() => Effect.succeed(upload)) },
      fileUploadDerivative: { updateMany },
      teamMessageBoardPost: {
        findFirst: vi.fn(() => Effect.succeed(null)),
        findUnique: vi.fn(() =>
          Effect.succeed({ id: "post-1", teamId: "team-1", team: { orgId: "org-1" } }),
        ),
      },
      teamMessageBoardPostComment: {
        findFirst: vi.fn(({ where }: { readonly where: { readonly id?: unknown } }) =>
          Effect.succeed(where.id === DISCORD_REPLY_ID ? { id: DISCORD_REPLY_ID } : null),
        ),
        findUnique: vi.fn(() =>
          Effect.succeed({
            id: "reply-1",
            post: { id: "post-1", teamId: "team-2", team: { orgId: "org-1" } },
          }),
        ),
      },
    } as never),
    Layer.succeed(SearchSyncScheduler, {
      scheduleAgentConversationMessagesSync: () => Effect.void,
      scheduleLinkSync: () => Effect.void,
      scheduleCallTranscriptSync: () => Effect.void,
      scheduleAssetSync: (fileUploadId) => Effect.sync(() => synced.push(fileUploadId)),
      schedulePostSync: () => Effect.void,
      schedulePostDecisionSync: () => Effect.void,
      scheduleMemorySync: () => Effect.void,
      scheduleMemoriesSync: () => Effect.void,
    }),
  );

  return { layer, synced, updateMany };
};

const reset = () => {
  fakes.active.value = true;
  fakes.generate.mockReset();
  fakes.record.mockReset();
  fakes.generate.mockImplementation(() => Effect.succeed(GENERATED));
  fakes.record.mockImplementation(() => Effect.void);
};

const run = (fileUploadId = "file-1") => SummarizeDocument.run({ fileUploadId }, Option.none());

describe("SummarizeDocument", () => {
  it.effect("summarises once, persists against the derivation revision and records memory", () => {
    const { layer, synced, updateMany } = makeLayer(UPLOAD);

    reset();

    return Effect.gen(function* () {
      yield* run();

      expect(fakes.generate).toHaveBeenCalledTimes(1);
      expect(fakes.generate.mock.calls[0]?.[0]).toMatchObject({
        fileUploadId: "file-1",
        input: {
          fileName: "q2-report.pdf",
          kind: "pdf",
          outline: [
            { kind: "page", number: 1, label: "1", chars: REVENUE.length },
            { kind: "page", number: 2, label: "2", chars: COSTS.length },
          ],
          sample: `[page 1]\n${REVENUE}\n\n[page 2]\n${COSTS}`,
        },
      });
      expect(updateMany).toHaveBeenCalledWith({
        where: { fileUploadId: "file-1", derivationRevision: 3, summarizedRevision: { lt: 3 } },
        data: {
          summaryModel: GENERATED.model,
          summaryShort: GENERATED.shortSummary,
          summaryText: GENERATED.summary,
          summarizedRevision: 3,
        },
      });
      expect(synced).toEqual(["file-1"]);
      expect(fakes.record).toHaveBeenCalledWith({
        createdAt: CREATED_AT,
        fileUploadId: "file-1",
        location: { kind: "post", postId: "post-1", teamId: "team-1" },
        organizationId: "org-1",
        revision: 3,
        summaryText: GENERATED.summary,
        uploader: { memberId: "member-1", userId: "user-1" },
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("summarises a tiny file locally without a model call", () => {
    const text = "Deploy notes\n\n  Set   the region to eu-west-1 before the release.";
    const { layer, synced, updateMany } = makeLayer({
      ...UPLOAD,
      parts: [{ charCount: text.length, index: 0, kind: "Section", label: "notes.txt", text }],
    });

    reset();

    return Effect.gen(function* () {
      yield* run();

      expect(fakes.generate).not.toHaveBeenCalled();
      expect(updateMany).toHaveBeenCalledWith({
        where: { fileUploadId: "file-1", derivationRevision: 3, summarizedRevision: { lt: 3 } },
        data: {
          summaryModel: null,
          summaryShort: "Deploy notes",
          summaryText: "Deploy notes Set the region to eu-west-1 before the release.",
          summarizedRevision: 3,
        },
      });
      expect(synced).toEqual(["file-1"]);
      expect(fakes.record).toHaveBeenCalledWith(
        expect.objectContaining({
          summaryText: "Deploy notes Set the region to eu-west-1 before the release.",
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("calls the model for a file one byte over the tiny threshold", () => {
    const text = "x".repeat(TINY_DOCUMENT_SUMMARY_BYTES + 1);
    const { layer } = makeLayer({
      ...UPLOAD,
      parts: [{ charCount: text.length, index: 0, kind: "Section", label: "big.txt", text }],
    });

    reset();

    return Effect.gen(function* () {
      yield* run();

      expect(fakes.generate).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(layer));
  });

  it.effect("resolves a reply file to the reply and its post's circle", () => {
    const { layer } = makeLayer({ ...UPLOAD, locationId: "reply-1", uploadLocation: "Comment" });

    reset();

    return Effect.gen(function* () {
      yield* run();

      expect(fakes.record.mock.calls[0]?.[0]).toMatchObject({
        location: { kind: "reply", postId: "post-1", replyId: "reply-1", teamId: "team-2" },
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("resolves an agent chat file to its conversation and shared circles", () => {
    const { layer } = makeLayer({
      ...UPLOAD,
      locationId: null,
      uploadLocation: "Message",
      agentConversationAttachment: {
        assistantMessage: null,
        userMessage: {
          conversation: {
            deletedAt: null,
            id: "conversation-1",
            sharedWithCircles: [{ teamId: "team-3" }],
          },
        },
      },
    });

    reset();

    return Effect.gen(function* () {
      yield* run();

      expect(fakes.record.mock.calls[0]?.[0]).toMatchObject({
        location: { kind: "conversation", circleIds: ["team-3"], conversationId: "conversation-1" },
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("re-records the memory from the stored summary when a retry finds it persisted", () => {
    const { layer, synced, updateMany } = makeLayer({
      ...UPLOAD,
      derivative: { derivationRevision: 3, summarizedRevision: 3, summaryText: GENERATED.summary },
    });

    reset();

    return Effect.gen(function* () {
      yield* run();

      expect(fakes.generate).not.toHaveBeenCalled();
      expect(updateMany).not.toHaveBeenCalled();
      expect(synced).toEqual([]);
      expect(fakes.record).toHaveBeenCalledWith(
        expect.objectContaining({ revision: 3, summaryText: GENERATED.summary }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("recovers the memory on the retry after the memory step failed", () => {
    const derivative = { derivationRevision: 3, summarizedRevision: 0, summaryText: "" };
    const upload = { ...UPLOAD, derivative };
    const { layer } = makeLayer(upload);

    reset();
    fakes.record.mockImplementationOnce(() => Effect.die("memory store unavailable"));

    return Effect.gen(function* () {
      const first = yield* Effect.exit(run());

      derivative.summarizedRevision = 3;
      derivative.summaryText = GENERATED.summary;
      yield* run();

      expect(first._tag).toBe("Failure");
      expect(fakes.generate).toHaveBeenCalledTimes(1);
      expect(fakes.record).toHaveBeenCalledTimes(2);
      expect(fakes.record.mock.calls[1]?.[0]).toMatchObject({ summaryText: GENERATED.summary });
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips a file without parts, a pending derivation or a missing upload", () => {
    reset();

    return Effect.gen(function* () {
      yield* run().pipe(Effect.provide(makeLayer({ ...UPLOAD, parts: [] }).layer));
      yield* run().pipe(
        Effect.provide(
          makeLayer({
            ...UPLOAD,
            derivative: { derivationRevision: 0, summarizedRevision: 0, summaryText: "" },
          }).layer,
        ),
      );
      yield* run().pipe(Effect.provide(makeLayer({ ...UPLOAD, status: "Deleted" }).layer));
      yield* run("file-missing").pipe(Effect.provide(makeLayer(null).layer));

      expect(fakes.generate).not.toHaveBeenCalled();
    });
  });

  it.effect("drops the summary and the memory when a newer derivation landed first", () => {
    const { layer, synced } = makeLayer(UPLOAD, 0);

    reset();

    return Effect.gen(function* () {
      yield* run();

      expect(fakes.generate).toHaveBeenCalledTimes(1);
      expect(synced).toEqual([]);
      expect(fakes.record).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("summarises an assistant-published file without recording a memory", () => {
    const { layer, synced } = makeLayer({ ...UPLOAD, agentAttachmentSource: "Agent" });

    reset();

    return Effect.gen(function* () {
      yield* run();

      expect(synced).toEqual(["file-1"]);
      expect(fakes.record).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("records no memory for a file whose location is gone", () => {
    const { layer, synced } = makeLayer({ ...UPLOAD, uploadLocation: "PostDraft" });

    reset();

    return Effect.gen(function* () {
      yield* run();

      expect(synced).toEqual(["file-1"]);
      expect(fakes.record).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("does nothing while summaries are inactive", () => {
    const { layer, updateMany } = makeLayer(UPLOAD);

    reset();
    fakes.active.value = false;

    return Effect.gen(function* () {
      yield* run();

      expect(fakes.generate).not.toHaveBeenCalled();
      expect(updateMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("summarises a file from a Discord message in AI privacy mode", () => {
    const privacy: boolean[] = [];
    const generateSeeingPrivacy = () =>
      FiberRef.get(AiPrivacyMode).pipe(
        Effect.map((on) => {
          privacy.push(on);

          return GENERATED;
        }),
      );
    const discord = makeLayer({
      ...UPLOAD,
      locationId: DISCORD_REPLY_ID,
      uploadLocation: "Comment",
    });
    const plain = makeLayer({ ...UPLOAD, locationId: "reply-1", uploadLocation: "Comment" });

    reset();
    fakes.generate.mockImplementation(generateSeeingPrivacy);

    return Effect.gen(function* () {
      yield* run().pipe(Effect.provide(discord.layer));
      yield* run().pipe(Effect.provide(plain.layer));

      expect(privacy).toEqual([true, false]);
    });
  });
});
