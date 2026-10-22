import type { JSONContent } from "@tiptap/core";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  toPrismaSegmentCreate,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { createUlid } from "@reintersect/database/ulid";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { publicLinkFilePath } from "@reintersect/effect/schema/permalinkUrls";
import { Composio } from "@reintersect/effect/services";
import { Array, Effect, Exit, Layer, Order } from "effect";
import { createFileUpload, createServerTestLayer } from "#__test__/index";
import { buildChatSnapshot } from "./chat";

const TOKEN = "t".repeat(43);

const ComposioStub = Layer.succeed(Composio, {
  tools: {
    getRawComposioToolBySlug: (slug: string) =>
      Effect.succeed({ slug, name: slug, toolkit: { slug: "linear" } }),
  },
  toolkits: { getBySlug: () => Effect.succeed({ name: "Linear" }) },
} as never);

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  KeyValueStore.layerMemory,
  ComposioStub,
);

const paragraph = (...content: ReadonlyArray<JSONContent>) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [...content] }],
});

const mention = (itemType: "person" | "post", id: string, text: string) => ({
  type: "mention",
  attrs: { itemType, id, text, emoji: null, contextLabel: null },
});

interface SeedUserMessageOptions {
  readonly conversationId: string;
  readonly eventId: string;
  readonly authorId: string;
  readonly content: PrismaJson.TiptapDocument;
}

const seedUserMessage = Effect.fn("test.seedUserMessage")(function* ({
  conversationId,
  eventId,
  authorId,
  content,
}: SeedUserMessageOptions) {
  const db = yield* PrismaService;

  const message = yield* db.memberAgentConversationUserMessage.create({
    data: { id: createId(), conversationId, authorId, content },
  });

  yield* db.memberAgentConversationEvent.create({
    data: { id: eventId, conversationId, sortPath: eventId, userMessageId: message.id },
  });

  return message;
});

interface SeedAssistantMessageOptions {
  readonly conversationId: string;
  readonly eventId: string;
  readonly parts: ReadonlyArray<object>;
  readonly completedAt: Date | null;
}

const seedAssistantMessage = Effect.fn("test.seedAssistantMessage")(function* ({
  conversationId,
  eventId,
  parts,
  completedAt,
}: SeedAssistantMessageOptions) {
  const db = yield* PrismaService;

  const message = {
    id: createId(),
    role: "assistant",
    metadata: { timing: { startedAt: 0, finishedAt: 1, steps: [{ startedAt: 0, finishedAt: 1 }] } },
    parts,
  } as PrismaJson.VercelAIUIMessage;
  const rows = transcriptRows({
    conversationId,
    parentEvent: { id: eventId, sortPath: eventId },
    message,
    settled: completedAt !== null,
  });

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: message.id,
      conversationId,
      triggeredById: BRUNO_MEMBER_ID,
      ...transcriptMessageData({ message, rows, seededAt: new Date() }),
      completedAt,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: eventId, conversationId, sortPath: eventId, assistantMessageId: message.id },
  });
  yield* db.memberAgentConversationAssistantSegment.createMany({
    data: rows.segments.map(toPrismaSegmentCreate),
  });
  yield* db.memberAgentConversationEvent.createMany({ data: rows.events });
  yield* db.memberAgentConversationAssistantItem.createMany({ data: rows.items });
});

const runCommand = (toolCallId: string) => ({
  type: "tool-RunCommand",
  toolCallId,
  state: "output-available",
  input: { command: "cat .env" },
  output: { exitCode: 0, output: "SECRET=1" },
});

const seedChat = Effect.gen(function* () {
  const db = yield* PrismaService;

  const conversationId = createId();
  const baseMs = Date.now();
  const eventIds = Array.makeBy(4, (index) => createUlid(baseMs + index));
  const [firstUser = "", firstAnswer = "", secondUser = "", secondAnswer = ""] = eventIds;

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Launch prep",
    },
  });

  const attachment = yield* createFileUpload({ fileName: "brief.pdf" });
  const ownImage = yield* createFileUpload({
    fileName: "chart.png",
    mimeType: "image/png",
    agentConversationId: conversationId,
  });
  const ownVideo = yield* createFileUpload({
    fileName: "demo.mp4",
    mimeType: "video/mp4",
    agentConversationId: conversationId,
  });
  const foreignImage = yield* createFileUpload({ fileName: "other.png", mimeType: "image/png" });

  const question = yield* seedUserMessage({
    conversationId,
    eventId: firstUser,
    authorId: FABIA_MEMBER_ID,
    content: paragraph(
      { type: "text", text: "Ask " },
      mention("person", FABIA_MEMBER_ID, "Fabia"),
      { type: "text", text: " about " },
      mention("post", createId(), "Secret pricing plan"),
      { type: "text", text: " and " },
      {
        type: "externalReference",
        attrs: {
          provider: "github",
          identifier: "acme/repo#123",
          url: "https://github.com/acme/repo/pull/123",
          title: "Cap the memory window",
        },
      },
    ),
  });

  yield* db.memberAgentConversationAttachment.create({
    data: { id: createId(), fileUploadId: attachment.id, userMessageId: question.id, position: 0 },
  });

  const markdown = [
    `Here it is <Image assetId="${ownImage.id}" title="chart.png" alt="Chart" />`,
    `<Video assetId="${ownVideo.id}" />`,
    `<Image assetId="${foreignImage.id}" title="other.png" alt="Other" />`,
    `Thanks <Mention type="person" id="${BRUNO_MEMBER_ID}" />`,
  ].join("\n");

  yield* seedAssistantMessage({
    conversationId,
    eventId: firstAnswer,
    completedAt: new Date(baseMs + 1),
    parts: [
      { type: "step-start" },
      { type: "reasoning", text: "**Planning**\nPrivate thoughts", state: "done" },
      runCommand("call-1"),
      runCommand("call-2"),
      {
        type: "tool-ExecuteConnectorTools",
        toolCallId: "call-3",
        state: "output-available",
        input: { tools: [{ tool_slug: "LINEAR_LIST_ISSUES", arguments: { limit: 2 } }] },
        output: { data: { results: [{ index: 0 }] } },
      },
      { type: "text", text: markdown, state: "done" },
    ],
  });
  yield* seedUserMessage({
    conversationId,
    eventId: secondUser,
    authorId: BRUNO_MEMBER_ID,
    content: paragraph({ type: "text", text: "And the follow up?" }),
  });
  yield* seedAssistantMessage({
    conversationId,
    eventId: secondAnswer,
    completedAt: null,
    parts: [{ type: "step-start" }, { type: "text", text: "Still writing", state: "streaming" }],
  });

  return { conversationId, eventIds, attachment, ownImage, ownVideo, foreignImage, markdown };
});

const byFileId = Order.mapInput(Order.string, ({ fileId }: { readonly fileId: string }) => fileId);

describe("buildChatSnapshot", () => {
  it.effect("snapshots completed turns with sanitized prompts, merged steps and own media", () =>
    Effect.gen(function* () {
      const { conversationId, eventIds, attachment, ownImage, ownVideo, foreignImage, markdown } =
        yield* seedChat;

      const { payload, media } = yield* buildChatSnapshot({
        link: { agentConversationId: conversationId, organizationId: REINTERSECT_ORG_ID },
        token: TOKEN,
      });
      const [question, answer, ...rest] = payload.turns;

      expect(payload.agent).toEqual({
        name: m.common_labels_reintersect(),
        seed: conversationId,
        harness: null,
      });
      expect(payload.owner.id).toBe(BRUNO_MEMBER_ID);
      expect(rest).toEqual([]);
      expect(question?._tag).toBe("user");
      expect(question?.id).toBe(eventIds[0]);

      if (question?._tag === "user") {
        const content = JSON.stringify(question.content);

        expect(question.author.id).toBe(FABIA_MEMBER_ID);
        expect(question.fileIds).toEqual([attachment.id]);
        expect(content).toContain("@Fabia");
        expect(content).toContain("a conversation");
        expect(content).not.toContain("Secret pricing plan");
        expect(content).not.toContain('"mention"');
        expect(content).toContain('"externalReference"');
        expect(content).toContain("https://github.com/acme/repo/pull/123");
      }

      expect(payload.resources.references["github:acme/repo#123"]).toMatchObject({
        provider: "github",
        kind: "pull_request",
        url: "https://github.com/acme/repo/pull/123",
      });

      expect(answer).toMatchObject({
        _tag: "assistant",
        id: eventIds[1],
        parts: [
          { _tag: "step", title: m.public_links_steps_command(), icon: "terminal", count: 2 },
          {
            _tag: "step",
            title: m.public_links_steps_toolkit({ toolkit: "Linear" }),
            icon: "toolkit",
            count: 1,
          },
          { _tag: "text", markdown },
        ],
      });
      expect(JSON.stringify(payload)).not.toContain("SECRET=1");
      expect(Array.sort(media, byFileId)).toEqual(
        Array.sort(
          [
            { fileId: attachment.id, kind: "file", name: "brief.pdf", size: attachment.fileSize },
            { fileId: ownImage.id, kind: "image", name: "chart.png", size: ownImage.fileSize },
            {
              fileId: ownVideo.id,
              kind: "videoPoster",
              name: "demo.mp4",
              size: ownVideo.fileSize,
            },
          ],
          byFileId,
        ),
      );
      expect(payload.resources.files[foreignImage.id]).toBeUndefined();
      expect(payload.resources.files[ownImage.id]?.url).toBe(
        publicLinkFilePath({ token: TOKEN, fileId: ownImage.id }),
      );
      expect(payload.resources.mentions[`person:${BRUNO_MEMBER_ID}`]).toMatchObject({
        kind: "person",
        avatarUrl: null,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("fails as unavailable when the chat is gone", () =>
    Effect.gen(function* () {
      const exit = yield* buildChatSnapshot({
        link: { agentConversationId: createId(), organizationId: REINTERSECT_ORG_ID },
        token: TOKEN,
      }).pipe(Effect.exit);

      expect(exit).toEqual(Exit.fail(new PublicLinkUnavailableError()));
    }).pipe(Effect.provide(TestLayer)),
  );
});
