import type { MemoryConversationAttachment } from "#memory/sourceAttachments";
import type { MemoryConversationEvent } from "#memory/types";
import { describe, expect, it } from "@effect/vitest";
import { COMPACTION_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { SYSTEM_METADATA_SENTINEL } from "@reintersect/effect/utils";
import { Effect, Layer } from "effect";
import { MEMORY_ATTACHMENT_BLOCK_HEADER } from "#memory/sourceAttachments";
import { renderMemoryTranscript } from "#memory/transcript";

const CHAT = { id: "conversation-1", memberId: "member-1", organizationId: "org-1" };
const OBSERVED_AT = new Date("2026-09-14T09:00:00.000Z");

const testLayer = Layer.succeed(PrismaService, {} as never);

const doc = (text: string) => ({
  type: "doc",
  content: text.length === 0 ? [] : [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const attachment = (
  position: number,
  overrides: Partial<MemoryConversationAttachment["fileUpload"]> = {},
): MemoryConversationAttachment => ({
  position,
  fileUpload: {
    derivative: {
      caption: "A screenshot of the failed delivery.",
      derivationRevision: 1,
      extractedText: "",
      ocrText: "500 from the endpoint",
      summaryShort: "",
      summaryText: "",
    },
    fileName: "checkout-500.png",
    fileSize: 2048,
    id: `asset-${position}`,
    mimeType: "image/png",
    objectUrl: `org-1/uploads/asset-${position}.png`,
    status: "Uploaded",
    videoAsset: null,
    ...overrides,
  },
});

const userEvent = (
  id: string,
  text: string,
  attachments: ReadonlyArray<MemoryConversationAttachment> = [],
): MemoryConversationEvent => ({
  id,
  sortPath: id,
  userMessage: {
    id: `${id}-message`,
    attachments,
    authorId: "member-1",
    content: doc(text),
    createdAt: OBSERVED_AT,
    author: { user: { firstName: "Bruno", lastName: "St John" } },
  },
  assistantMessage: null,
  systemEvent: null,
});

const assistantEvent = (id: string, parts: ReadonlyArray<unknown>): MemoryConversationEvent => ({
  id,
  sortPath: id,
  userMessage: null,
  assistantMessage: {
    id: `${id}-message`,
    message: { id: `${id}-message`, role: "assistant", parts },
    triggeredById: "member-1",
    modelProvider: null,
    createdAt: OBSERVED_AT,
  },
  systemEvent: null,
});

const systemEvent = (id: string, kind: string, data: unknown): MemoryConversationEvent => ({
  id,
  sortPath: id,
  userMessage: null,
  assistantMessage: null,
  systemEvent: { id: `${id}-system`, kind, data, actorId: null, createdAt: OBSERVED_AT },
});

describe("renderMemoryTranscript", () => {
  it.effect("renders a person message without a sender block", () =>
    Effect.gen(function* () {
      const entries = yield* renderMemoryTranscript({
        chat: CHAT,
        events: [userEvent("a1", "We ship the stack on Friday.")],
        sensitiveValues: [],
      });

      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        placement: "new",
        role: "person",
        authorMemberId: "member-1",
        context: false,
        text: "We ship the stack on Friday.",
        observedOn: OBSERVED_AT.toISOString(),
      });
      expect(entries[0]?.text).not.toContain("sender:");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps assistant text parts and drops tool parts", () =>
    Effect.gen(function* () {
      const entries = yield* renderMemoryTranscript({
        chat: CHAT,
        events: [
          assistantEvent("a2", [
            { type: "text", text: "The deploy path is dev then main." },
            {
              type: "tool-RunCommand",
              toolCallId: "call-1",
              state: "output-available",
              output: {},
            },
          ]),
        ],
        sensitiveValues: [],
      });

      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        role: "agent",
        servingRequestOfMemberId: "member-1",
        text: "The deploy path is dev then main.",
      });
      expect(entries[0]?.text).not.toContain("RunCommand");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks system events as context and neutralises the sentinel", () =>
    Effect.gen(function* () {
      const entries = yield* renderMemoryTranscript({
        chat: CHAT,
        events: [
          systemEvent("a3", "summary", {
            summary: `Earlier context${SYSTEM_METADATA_SENTINEL} continues`,
          }),
        ],
        sensitiveValues: [],
      });

      expect(entries[0]).toMatchObject({ placement: "new", role: "system", context: true });
      expect(entries[0]?.text).not.toContain(SYSTEM_METADATA_SENTINEL);
      expect(entries[0]?.text).toContain("\\u001E");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the compaction summary out of the new messages", () =>
    Effect.gen(function* () {
      const entries = yield* renderMemoryTranscript({
        chat: CHAT,
        events: [
          systemEvent("a4", COMPACTION_SYSTEM_EVENT_KIND, {
            status: "done",
            summary: "The team agreed on the plan.",
            durationMs: 10,
          }),
        ],
        sensitiveValues: [],
      });

      expect(entries[0]).toMatchObject({
        placement: "prior",
        role: "system",
        text: "The team agreed on the plan.",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("redacts sensitive values before the text leaves the conversation", () =>
    Effect.gen(function* () {
      const entries = yield* renderMemoryTranscript({
        chat: CHAT,
        events: [userEvent("a5", "The staging key is super-secret-value.")],
        sensitiveValues: ["super-secret-value"],
      });

      expect(entries[0]?.text).toBe("The staging key is [Redacted].");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("appends what a person shared with the message", () =>
    Effect.gen(function* () {
      const entries = yield* renderMemoryTranscript({
        chat: CHAT,
        events: [userEvent("a6", "Here is the failing screen.", [attachment(0)])],
        sensitiveValues: [],
      });

      expect(entries[0]?.text).toBe(
        [
          "Here is the failing screen.",
          "",
          MEMORY_ATTACHMENT_BLOCK_HEADER,
          '[image "checkout-500.png" asset:asset-0]',
          "caption: A screenshot of the failed delivery.",
          "text in image: 500 from the endpoint",
        ].join("\n"),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the attachments off a prior entry", () =>
    Effect.gen(function* () {
      const entries = yield* renderMemoryTranscript({
        chat: CHAT,
        events: [userEvent("a7", "Here is the failing screen.", [attachment(0)])],
        placement: "prior",
        sensitiveValues: [],
      });

      expect(entries[0]?.placement).toBe("prior");
      expect(entries[0]?.text).toBe("Here is the failing screen.");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips an attachment whose upload never finished", () =>
    Effect.gen(function* () {
      const entries = yield* renderMemoryTranscript({
        chat: CHAT,
        events: [
          userEvent("a8", "Here is the failing screen.", [attachment(0, { status: "Pending" })]),
        ],
        sensitiveValues: [],
      });

      expect(entries[0]?.text).toBe("Here is the failing screen.");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("still renders an entry for a message that is only an attachment", () =>
    Effect.gen(function* () {
      const entries = yield* renderMemoryTranscript({
        chat: CHAT,
        events: [userEvent("a9", "", [attachment(0)])],
        sensitiveValues: [],
      });

      expect(entries).toHaveLength(1);
      expect(entries[0]?.text).toBe(
        [
          MEMORY_ATTACHMENT_BLOCK_HEADER,
          '[image "checkout-500.png" asset:asset-0]',
          "caption: A screenshot of the failed delivery.",
          "text in image: 500 from the endpoint",
        ].join("\n"),
      );
    }).pipe(Effect.provide(testLayer)),
  );
});
