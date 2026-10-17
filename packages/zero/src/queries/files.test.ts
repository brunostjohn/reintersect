import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  queryJoins,
  runZQL,
  seedConversation,
} from "#__test__/index";
import { fileQueries } from "#queries/files";

interface SeedFileOptions {
  conversationId?: string;
  status?: "Pending" | "Uploaded";
}

const seedFile = Effect.fn("test.seedFile")(function* ({
  conversationId,
  status = "Uploaded",
}: SeedFileOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.fileUpload.create({
    data: {
      id,
      fileName: "report.pdf",
      mimeType: "application/pdf",
      fileSize: 4096,
      pageCount: 12,
      memberId: BRUNO_MEMBER_ID,
      bucket: "test-fixtures",
      objectUrl: `uploads/${id}.pdf`,
      status,
      agentConversationId: conversationId,
    },
  });

  return id;
});

const attachToUserMessage = Effect.fn("test.attachToUserMessage")(function* (
  conversationId: string,
  fileUploadId: string,
) {
  const db = yield* PrismaService;
  const messageId = createId();

  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: messageId,
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      content: { type: "doc", content: [] } as PrismaJson.TiptapDocument,
    },
  });
  yield* db.memberAgentConversationAttachment.create({
    data: { id: createId(), fileUploadId, userMessageId: messageId, position: 0 },
  });
});

const fileById = (id: string, ctx: typeof brunoContext) =>
  runZQL(fileQueries.byId.fn({ args: { id }, ctx }));

describe("files.byId", () => {
  it.effect(
    "returns a conversation file to its owner with the metadata the chip needs",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const id = yield* seedFile({ conversationId });

        const file = yield* fileById(id, brunoContext);

        expect(file).toMatchObject({
          id,
          fileName: "report.pdf",
          mimeType: "application/pdf",
          fileSize: 4096,
          pageCount: 12,
          agentConversationId: conversationId,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides a conversation file from a member the conversation is not shared with",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const id = yield* seedFile({ conversationId });

        expect(yield* fileById(id, fabiaContext)).toBeUndefined();

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        expect((yield* fileById(id, fabiaContext))?.id).toBe(id);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "resolves a file attached to a message and carries that message's conversation",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const id = yield* seedFile({});
        yield* attachToUserMessage(conversationId, id);

        const file = yield* fileById(id, brunoContext);

        expect(file?.agentConversationAttachment?.userMessage?.conversationId).toBe(conversationId);
        expect(yield* fileById(id, fabiaContext)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides unfinished uploads, deleted conversations, and files with no visible carrier",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const deletedConversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
          deletedAt: at(2),
        });
        const pending = yield* seedFile({ conversationId, status: "Pending" });
        const inDeleted = yield* seedFile({ conversationId: deletedConversationId });
        const unattached = yield* seedFile({});

        expect(yield* fileById(pending, brunoContext)).toBeUndefined();
        expect(yield* fileById(inDeleted, brunoContext)).toBeUndefined();
        expect(yield* fileById(unattached, brunoContext)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.queries] files.byId plan", () => {
  it("drives every grant join from the pinned file, leaving the planner nothing to flip", () => {
    const joins = queryJoins(fileQueries.byId.fn({ args: { id: "file-1" }, ctx: brunoContext }));
    const planned = joins.filter(({ flip, scalar }) => flip === undefined && scalar !== true);

    expect(planned).toEqual([]);
    expect(joins.find(({ path }) => path === "fileUpload>agentConversation")?.flip).toBe(false);
    expect(
      joins.find(
        ({ path }) => path === "fileUpload>agentConversationAttachment>userMessage>conversation",
      )?.flip,
    ).toBe(false);
    expect(
      joins.find(
        ({ path }) =>
          path === "fileUpload>agentConversationAttachment>assistantMessage>conversation",
      )?.flip,
    ).toBe(false);
  });
});
