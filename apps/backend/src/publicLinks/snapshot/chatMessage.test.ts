import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { CIRCLE_AGENT_ACTOR_ID, publicLinkFilePath } from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import { createServerTestLayer, seedConversation } from "#__test__/index";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { minutesAfterBase, seedPost } from "#connect/viewTestFixtures";
import { buildChatMessageSnapshot } from "./chatMessage";
import {
  agentBlock,
  documentOf,
  paragraph,
  postMention,
  replyQuote,
  seedChatConversation,
  seedChatMessage,
  seedMessageFile,
  text,
  uploadNode,
} from "./chatTestFixtures";

const TestLayer = createServerTestLayer({ seed: true });

const TOKEN = "m".repeat(43);

const linkTo = (messageId: string) => ({ messageId, organizationId: REINTERSECT_ORG_ID });

describe("public chat message snapshot", () => {
  it.effect("freezes one unfiled message with its file and reply line, and nothing around it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privateCircleId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privatePost = yield* seedPost({
        teamId: privateCircleId,
        authorId: BRUNO_MEMBER_ID,
        title: "Acquisition shortlist",
        createdAt: minutesAfterBase(0),
      });
      const question = yield* seedChatMessage({
        teamId,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Can we ship on Thursday?",
      });
      const messageId = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Yes",
        replyToMessageId: question,
      });
      const file = yield* seedMessageFile({
        messageId,
        teamId,
        fileName: "plan.pdf",
        mimeType: "application/pdf",
      });
      const stray = yield* seedMessageFile({
        messageId: question,
        teamId,
        fileName: "other.pdf",
        mimeType: "application/pdf",
      });

      yield* db.teamMessageBoardPostComment.update({
        where: { id: messageId },
        data: {
          editedAt: minutesAfterBase(3),
          content: documentOf(
            paragraph(text("Yes. See "), postMention(privatePost.id, "Acquisition shortlist")),
            replyQuote(question, "ship on Thursday"),
            uploadNode("file", file.id),
            uploadNode("file", stray.id),
          ),
        },
      });

      const { payload, media, title } = yield* buildChatMessageSnapshot({
        link: linkTo(messageId),
        token: TOKEN,
      });

      expect(title).toBe("Yes. See a conversation");
      expect(payload.conversation).toBeNull();
      expect(payload.message).toMatchObject({
        id: messageId,
        author: { id: BRUNO_MEMBER_ID, kind: "member" },
        fileIds: [file.id],
        gif: false,
        replyTo: {
          _tag: "message",
          messageId: question,
          author: { id: FABIA_MEMBER_ID },
          snippet: "",
          attachmentCount: 0,
          onPage: false,
        },
        reactions: [],
        cards: [],
      });
      expect(payload.message.editedAt).not.toBeNull();
      expect(payload.message.content).toMatchObject({
        type: "doc",
        content: [{ type: "paragraph" }, { type: "blockquote" }],
      });
      expect(payload.resources.quotes).toStrictEqual({});
      expect(payload.resources.files[file.id]).toMatchObject({
        kind: "file",
        name: "plan.pdf",
        url: expect.stringContaining(publicLinkFilePath({ token: TOKEN, fileId: file.id })),
      });
      expect(media).toStrictEqual([
        { fileId: file.id, kind: "file", name: "plan.pdf", size: 1024, messageId },
      ]);

      const serialized = JSON.stringify(payload);

      expect(serialized).not.toContain(stray.id);
      expect(serialized).not.toContain("Can we ship on Thursday?");
      expect(serialized).not.toContain(privatePost.id);
      expect(serialized).not.toContain("Acquisition shortlist");
      expect(serialized).not.toContain("/connect/");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "names the conversation a filed message sits in and hides an internal reply target",
    () =>
      Effect.gen(function* () {
        const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
        const postId = yield* seedChatConversation({
          teamId,
          title: "Pricing page",
          createdAt: minutesAfterBase(0),
        });
        const internal = yield* seedChatMessage({
          teamId,
          postId,
          authorId: BRUNO_MEMBER_ID,
          createdAt: minutesAfterBase(1),
          text: "Internal note",
          internal: true,
        });
        const messageId = yield* seedChatMessage({
          teamId,
          postId,
          authorId: FABIA_MEMBER_ID,
          createdAt: minutesAfterBase(2),
          text: "Thursday it is",
          replyToMessageId: internal,
        });

        const { payload, media } = yield* buildChatMessageSnapshot({
          link: linkTo(messageId),
          token: TOKEN,
        });

        expect(payload.conversation).toStrictEqual({ title: "Pricing page" });
        expect(payload.message.replyTo).toStrictEqual({ _tag: "unavailable" });
        expect(media).toStrictEqual([]);
        expect(JSON.stringify(payload)).not.toContain("Internal note");
        expect(JSON.stringify(payload)).not.toContain(internal);
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("shows a message from Reintersect with one line per card and no run internals", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const runId = yield* seedConversation({
        memberId: BRUNO_MEMBER_ID,
        lastMessageAt: minutesAfterBase(1),
        ongoingStreamId: "stream_1",
        purpose: "execute",
      });

      yield* db.memberAgentConversation.update({
        where: { id: runId },
        data: { title: "Update the pricing table" },
      });

      const postId = yield* seedChatConversation({
        teamId,
        title: "Pricing page",
        createdAt: minutesAfterBase(0),
      });
      const messageId = yield* seedChatMessage({
        teamId,
        postId,
        authorId: CIRCLE_AGENT_ACTOR_ID,
        createdAt: minutesAfterBase(1),
        text: "On it.",
        content: documentOf(
          paragraph(text("On it.")),
          agentBlock("run", runId),
          agentBlock("decision", "decision_run_1"),
        ),
      });

      const { payload } = yield* buildChatMessageSnapshot({
        link: linkTo(messageId),
        token: TOKEN,
      });

      expect(payload.message).toMatchObject({
        author: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
        content: documentOf(paragraph(text("On it."))),
        cards: [
          { kind: "run", title: "Update the pricing table", state: "running" },
          { kind: "decision", title: null, state: null },
        ],
      });
      expect(JSON.stringify(payload)).not.toContain(runId);
      expect(JSON.stringify(payload)).not.toContain("decision_run_1");
      expect(JSON.stringify(payload)).not.toContain("stream_1");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses an internal message, another workspace's message and a missing one", () =>
    Effect.gen(function* () {
      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const internal = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(0),
        text: "Internal note",
        internal: true,
      });
      const visible = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Thursday it is",
      });

      const refusals = yield* Effect.forEach(
        [
          linkTo(internal),
          { messageId: visible, organizationId: SANDBOX_ORG_ID },
          linkTo("missing"),
          { messageId: null, organizationId: REINTERSECT_ORG_ID },
        ],
        (link) => Effect.exit(buildChatMessageSnapshot({ link, token: TOKEN })),
      );

      expect(refusals).toStrictEqual([
        Exit.fail(new PublicLinkUnavailableError()),
        Exit.fail(new PublicLinkUnavailableError()),
        Exit.fail(new PublicLinkUnavailableError()),
        Exit.fail(new PublicLinkUnavailableError()),
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
