import type { ModelDetails } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { GetFileCause, S3Error } from "@reintersect/effect/errors";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { claimSteeredInjection } from "./steeredMessages";

const PNG_BYTES = new Uint8Array([137, 80, 78, 71]);

const JPEG_RUNG_BYTES = new Uint8Array([255, 216, 255]);

const MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-test",
  displayName: "Claude test",
  inputModalities: ["text", "image"],
};

const OPTIONS = {
  conversationId: "conversation-1",
  streamId: "stream-1",
  attributeSenders: false,
  codingEnabled: false,
  modelDetails: MODEL,
  user: { memberId: "member-1", orgId: "org-1", userId: "user-1" },
};

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface ImageTransformState {
  readonly width: number | null;
  readonly transformStatus: "Completed" | null;
  readonly transformRevision: number;
}

const image = (
  id: string,
  transform: ImageTransformState = { width: null, transformStatus: null, transformRevision: 0 },
) => ({
  id,
  position: 0,
  fileUpload: {
    ...transform,
    id: `file-${id}`,
    bucket: "agent-attachments",
    fileName: `${id}.png`,
    fileSize: 1024,
    mimeType: "image/png",
    objectUrl: `org-1/conversation-1/message-${id}/file-${id}-${id}.png`,
  },
});

const row = (
  id: string,
  authorId: string,
  text: string,
  attachments: ReadonlyArray<ReturnType<typeof image>> = [],
) => ({
  id,
  authorId,
  eventId: `event-${id}`,
  content: doc(text),
  author: { user: { firstName: "Ada", lastName: "Lovelace" } },
  event: { userMessage: { id: `message-${id}`, attachments } },
});

const makeLayer = (
  rows: ReadonlyArray<ReturnType<typeof row>>,
  readAgentAttachment: () => Effect.Effect<Uint8Array, S3Error> = () => Effect.succeed(PNG_BYTES),
) => {
  const updateMany = vi.fn(() => Effect.succeed({ count: rows.length }));
  const captures: Array<{ name: string; properties: Record<string, unknown> }> = [];
  const prisma = Layer.succeed(PrismaService, {
    $transaction: (effect: Effect.Effect<unknown>) => effect,
    memberAgentConversationQueuedMessage: {
      findMany: () => Effect.succeed(rows),
      updateMany,
    },
  } as never);
  const rungReads: Array<string> = [];
  const s3 = Layer.succeed(S3Service, {
    agentAttachmentsBucket: "agent-attachments",
    readAgentAttachment,
    readFile: ({ key }: { readonly key: string }) =>
      Effect.sync(() => {
        rungReads.push(key);

        return JPEG_RUNG_BYTES;
      }),
  } as never);
  const analytics = Layer.succeed(AnalyticsService, {
    sessionFromCtx: () => ({
      capture: (name: string, properties: Record<string, unknown>) =>
        Effect.sync(() => captures.push({ name, properties })),
    }),
  } as never);

  return {
    layer: Layer.mergeAll(prisma, s3, analytics, AiObservabilityTestLayer),
    updateMany,
    captures,
    rungReads,
  };
};

const steerSpans = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  return (yield* posthog.getCapturedEvents).filter(
    ({ event, properties }) =>
      event === "$ai_span" && properties?.$ai_span_name === "steer_injected",
  );
});

describe("claimSteeredInjection", () => {
  it.effect("records one steer_injected span carrying the claimed counts", () => {
    const { layer, updateMany } = makeLayer([
      row("steer-1", "member-2", "focus on the deploy"),
      row("steer-2", "member-2", "and skip the tests"),
    ]);

    return Effect.gen(function* () {
      const injection = yield* claimSteeredInjection(OPTIONS).pipe(provideTestAiTrace());

      expect(injection.messages).toHaveLength(2);
      expect(updateMany).toHaveBeenCalledTimes(1);

      const spans = yield* steerSpans;

      expect(spans).toHaveLength(1);
      expect(spans[0]?.properties?.$ai_trace_id).toBe("trace-test");
      expect(JSON.stringify(spans[0]?.properties)).toContain('"steers":2');
      expect(JSON.stringify(spans[0]?.properties)).toContain('"authors":1');
    }).pipe(Effect.provide(layer));
  });

  it.effect("attributes the last injected sender and ignores an empty final steer", () => {
    const { layer } = makeLayer([
      row("steer-1", "alice", "make the change"),
      row("steer-2", "bob", "commit it"),
      row("steer-3", "carol", ""),
    ]);

    return Effect.gen(function* () {
      const injection = yield* claimSteeredInjection(OPTIONS);

      expect(injection.messages).toHaveLength(2);
      expect(injection.attributionMemberId).toBe("bob");
    }).pipe(Effect.provide(layer));
  });

  it.effect("stays silent when nothing was steered", () => {
    const { layer } = makeLayer([]);

    return Effect.gen(function* () {
      const injection = yield* claimSteeredInjection({ ...OPTIONS, attributeSenders: true }).pipe(
        provideTestAiTrace(),
      );

      expect(injection.rows).toHaveLength(0);
      expect(injection.attributionMemberId).toBeUndefined();
      expect(yield* steerSpans).toHaveLength(0);
    }).pipe(Effect.provide(layer));
  });

  it.effect("injects a steer's image after its text as a native part", () => {
    const { layer, captures } = makeLayer([
      row("steer-1", "alice", "what is in this screenshot?", [image("shot")]),
    ]);

    return Effect.gen(function* () {
      const injection = yield* claimSteeredInjection(OPTIONS);

      expect(injection.messages[0]?.content).toStrictEqual([
        { type: "text", text: expect.stringContaining("what is in this screenshot?") },
        { type: "image", image: PNG_BYTES, mediaType: "image/png" },
      ]);
      expect(captures).toStrictEqual([
        {
          name: "agent_attachments_included_in_model_input",
          properties: expect.objectContaining({
            conversation_id: "conversation-1",
            user_message_id: "message-steer-1",
            model_provider: "AnthropicClaudeCode",
            native_image_count: 1,
            omitted_count: 0,
            selection_after_compaction: false,
            video_transcript_count: 0,
            video_pending_count: 0,
          }),
        },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("sends the jpeg model rung of a transformed steer image", () => {
    const { layer, rungReads } = makeLayer([
      row("steer-1", "alice", "and this one?", [
        image("shot", {
          width: 3000,
          transformStatus: "Completed",
          transformRevision: LADDER_REVISION,
        }),
      ]),
    ]);

    return Effect.gen(function* () {
      const injection = yield* claimSteeredInjection(OPTIONS);

      expect(injection.messages[0]?.content).toStrictEqual([
        { type: "text", text: expect.stringContaining("and this one?") },
        { type: "image", image: JPEG_RUNG_BYTES, mediaType: "image/jpeg" },
      ]);
      expect(rungReads).toStrictEqual(["org-1/variants/file-shot/w1536.jpeg"]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("injects an attachment-only steer instead of dropping it", () => {
    const { layer } = makeLayer([row("steer-1", "alice", "", [image("shot")])]);

    return Effect.gen(function* () {
      const injection = yield* claimSteeredInjection(OPTIONS);

      expect(injection.messages[0]?.content).toStrictEqual([
        { type: "image", image: PNG_BYTES, mediaType: "image/png" },
      ]);
      expect(injection.attributionMemberId).toBe("alice");
    }).pipe(Effect.provide(layer));
  });

  it.effect("tells a coding steer where its attachments are mounted", () => {
    const { layer } = makeLayer([row("steer-1", "alice", "read it", [image("shot")])]);

    return Effect.gen(function* () {
      const injection = yield* claimSteeredInjection({ ...OPTIONS, codingEnabled: true });

      expect(JSON.stringify(injection.messages[0]?.content)).toContain(
        "/mnt/reintersect-attachments/message-shot/file-shot-shot.png",
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps the steer text when an attachment cannot be read", () => {
    const { layer, captures } = makeLayer(
      [row("steer-1", "alice", "look at this", [image("shot")])],
      () => Effect.fail(new S3Error({ cause: new GetFileCause({ message: "gone" }) })),
    );

    return Effect.gen(function* () {
      const injection = yield* claimSteeredInjection(OPTIONS);

      expect(injection.messages).toHaveLength(1);
      expect(injection.messages[0]?.content).toStrictEqual(expect.stringContaining("look at this"));
      expect(captures[0]?.properties).toMatchObject({ native_image_count: 0, omitted_count: 1 });
    }).pipe(Effect.provide(layer));
  });
});
