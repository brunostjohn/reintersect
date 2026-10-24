import type { MemoryRecordOperation } from "@reintersect/agent-memory";
import type { RecordDocumentMemoryOptions } from "#memory/documentMemory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  DOCUMENT_MEMORY_MAX_WORDS,
  documentMemoryTarget,
  documentMemoryText,
  recordDocumentMemory,
} from "#memory/documentMemory";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";

const fakes = vi.hoisted(() => ({ memoryEnabled: vi.fn() }));

vi.mock("#memory/flag", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#memory/flag")>()),
  memoryEnabled: fakes.memoryEnabled,
}));

const ORG_ID = "org-1";
const CREATED_AT = new Date("2026-09-20T10:00:00.000Z");

const SUMMARY =
  "Quarterly operating report for Harbourline Ferries covering April to June 2026. Revenue reached EUR 4.82 million, up 11 percent on the prior year. Passenger numbers hit a record 612,400.";

const OPTIONS: RecordDocumentMemoryOptions = {
  createdAt: CREATED_AT,
  fileUploadId: "file-1",
  location: { kind: "post", postId: "post-1", teamId: "team-1" },
  organizationId: ORG_ID,
  revision: 3,
  summaryText: SUMMARY,
  uploader: { memberId: "member-1", userId: "user-1" },
};

interface Harness {
  readonly operations: MemoryRecordOperation[];
  readonly profiles: string[];
  readonly syncBatches: ReadonlyArray<string>[];
  readonly synced: string[];
}

const makeLayer = ({
  previousId = null,
  recordedRevision = false,
}: {
  readonly previousId?: string | null;
  readonly recordedRevision?: boolean;
}) => {
  const harness: Harness = { operations: [], profiles: [], syncBatches: [], synced: [] };
  const layer = Layer.mergeAll(
    Layer.succeed(PosthogService, {} as never),
    Layer.succeed(PrismaService, {
      agentMemory: {
        findFirst: vi.fn(() => Effect.succeed(previousId === null ? null : { id: previousId })),
      },
      agentMemoryProvenance: {
        findFirst: vi.fn(() => Effect.succeed(recordedRevision ? { id: "provenance-1" } : null)),
      },
    } as never),
    Layer.succeed(AgentMemory, {
      record: ({ operations }: { readonly operations: ReadonlyArray<MemoryRecordOperation> }) =>
        Effect.sync(() => {
          harness.operations.push(...operations);

          return {
            added: [{ id: "memory-new" }],
            blockedByForget: 0,
            droppedSecret: 0,
            skippedDuplicate: 0,
            superseded: operations.flatMap((operation) =>
              operation.operation === "supersede"
                ? [{ previousId: operation.supersedesId, newId: "memory-new" }]
                : [],
            ),
            supersedeRaced: 0,
            touchedScopes: [{ kind: "circle", organizationId: ORG_ID, teamId: "team-1" }],
          };
        }),
    } as never),
    Layer.succeed(MemoryScheduling, {
      ...memorySchedulingNoop,
      scheduleProfileRefresh: ({ scopeKey }) => Effect.sync(() => harness.profiles.push(scopeKey)),
    }),
    Layer.succeed(SearchSyncScheduler, {
      scheduleAgentConversationMessagesSync: () => Effect.void,
      scheduleLinkSync: () => Effect.void,
      scheduleCallTranscriptSync: () => Effect.void,
      scheduleAssetSync: () => Effect.void,
      schedulePostSync: () => Effect.void,
      schedulePostDecisionSync: () => Effect.void,
      scheduleMemorySync: (memoryId) => Effect.sync(() => harness.synced.push(memoryId)),
      scheduleMemoriesSync: (memoryIds) => Effect.sync(() => harness.syncBatches.push(memoryIds)),
    }),
  );

  return { harness, layer };
};

describe("documentMemoryText", () => {
  it("keeps a summary within the word cap as it is", () => {
    expect(documentMemoryText(`  ${SUMMARY}  `)).toBe(SUMMARY);
  });

  it("trims a long summary to whole sentences within 60 words", () => {
    const sentence = "The board approved the refurbishment budget for the Kilrane terminal today.";
    const text = documentMemoryText(Array.from({ length: 12 }, () => sentence).join(" "));

    expect(text.split(" ").length).toBeLessThanOrEqual(DOCUMENT_MEMORY_MAX_WORDS);
    expect(text.endsWith("today.")).toBe(true);
  });

  it("cuts a single run-on sentence at 60 words", () => {
    const text = documentMemoryText(
      Array.from({ length: 90 }, (_, index) => `w${index}`).join(" "),
    );

    expect(text.split(" ")).toHaveLength(DOCUMENT_MEMORY_MAX_WORDS);
    expect(text.endsWith("w59…")).toBe(true);
  });
});

describe("documentMemoryTarget", () => {
  const target = (location: RecordDocumentMemoryOptions["location"]) =>
    documentMemoryTarget({ location, organizationId: ORG_ID, uploaderMemberId: "member-1" });

  it("scopes a post or reply file to the carrying post's circle", () => {
    expect(target({ kind: "post", postId: "post-1", teamId: "team-1" })).toEqual({
      anchor: { postId: "post-1" },
      scope: { kind: "circle", organizationId: ORG_ID, teamId: "team-1" },
    });
    expect(
      target({ kind: "reply", postId: "post-1", replyId: "reply-1", teamId: "team-2" }),
    ).toEqual({
      anchor: { postId: "post-1", replyId: "reply-1" },
      scope: { kind: "circle", organizationId: ORG_ID, teamId: "team-2" },
    });
  });

  it("scopes a conversation file to its shared circle, else to the uploader", () => {
    expect(
      target({ kind: "conversation", circleIds: ["team-3"], conversationId: "conversation-1" }),
    ).toMatchObject({ scope: { kind: "circle", teamId: "team-3" } });
    expect(
      target({ kind: "conversation", circleIds: [], conversationId: "conversation-1" }),
    ).toEqual({
      anchor: { conversationId: "conversation-1" },
      scope: { kind: "member", organizationId: ORG_ID, memberId: "member-1" },
    });
    expect(target({ kind: "message" })).toEqual({
      anchor: {},
      scope: { kind: "member", organizationId: ORG_ID, memberId: "member-1" },
    });
  });
});

describe("recordDocumentMemory", () => {
  it.effect("records one knowledge memory with file provenance and syncs it", () => {
    const { harness, layer } = makeLayer({});

    fakes.memoryEnabled.mockImplementation(() => Effect.succeed(true));

    return Effect.gen(function* () {
      yield* recordDocumentMemory(OPTIONS);

      expect(harness.operations).toHaveLength(1);
      expect(harness.operations[0]).toMatchObject({
        operation: "add",
        memory: {
          kind: "knowledge",
          scope: { kind: "circle", organizationId: ORG_ID, teamId: "team-1" },
          text: SUMMARY,
          extractionVersion: null,
          provenance: [
            {
              authorMemberId: "member-1",
              observedAt: CREATED_AT,
              source: {
                sourceKind: "fileUpload",
                fileUploadId: "file-1",
                revision: 3,
                postId: "post-1",
              },
            },
          ],
        },
      });
      expect(harness.syncBatches).toEqual([["memory-new"]]);
      expect(harness.synced).toEqual([]);
      expect(harness.profiles).toEqual(["circle:team-1"]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips a revision whose provenance is already recorded", () => {
    const { harness, layer } = makeLayer({ recordedRevision: true });

    fakes.memoryEnabled.mockImplementation(() => Effect.succeed(true));

    return Effect.gen(function* () {
      yield* recordDocumentMemory(OPTIONS);

      expect(harness.operations).toEqual([]);
      expect(harness.syncBatches).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("supersedes the previous revision's memory", () => {
    const { harness, layer } = makeLayer({ previousId: "memory-old" });

    fakes.memoryEnabled.mockImplementation(() => Effect.succeed(true));

    return Effect.gen(function* () {
      yield* recordDocumentMemory({ ...OPTIONS, revision: 4 });

      expect(harness.operations[0]).toMatchObject({
        operation: "supersede",
        supersedesId: "memory-old",
        memory: { provenance: [{ source: { revision: 4 } }] },
      });
      expect(harness.syncBatches).toEqual([["memory-new", "memory-old"]]);
      expect(harness.synced).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("records nothing when memory is off for the workspace", () => {
    const { harness, layer } = makeLayer({});

    fakes.memoryEnabled.mockImplementation(() => Effect.succeed(false));

    return Effect.gen(function* () {
      yield* recordDocumentMemory(OPTIONS);

      expect(harness.operations).toEqual([]);
      expect(fakes.memoryEnabled).toHaveBeenLastCalledWith({
        organizationId: ORG_ID,
        userId: "user-1",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("records nothing for an empty summary", () => {
    const { harness, layer } = makeLayer({});

    fakes.memoryEnabled.mockImplementation(() => Effect.succeed(true));

    return Effect.gen(function* () {
      yield* recordDocumentMemory({ ...OPTIONS, summaryText: "   " });

      expect(harness.operations).toEqual([]);
    }).pipe(Effect.provide(layer));
  });
});
