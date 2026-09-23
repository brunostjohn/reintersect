import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  runZQL,
  seedDecision,
} from "#__test__/index";
import { mySearches, mySearchHistory } from "#queries/mySearches";

interface SeedUploadOptions {
  memberId?: string;
  uploadLocation?: "Post" | "Comment";
  locationId?: string;
  agentConversationId?: string;
}

const seedUpload = Effect.fn("test.seedUpload")(function* (data: SeedUploadOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.fileUpload.create({
    data: {
      id,
      fileName: `${id}.pdf`,
      mimeType: "application/pdf",
      fileSize: 1024,
      memberId: BRUNO_MEMBER_ID,
      bucket: "uploads",
      objectUrl: `uploads/${id}.pdf`,
      status: "Uploaded",
      ...data,
    },
  });

  return id;
});

const layer = () => createAllDbsLayer({ seed: true });

describe("searches", () => {
  it.effect(
    "filters by surface and keeps the limit newest first",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const paletteOldId = createId();
      const mentionsId = createId();
      const paletteNewId = createId();

      yield* db.searchQuery.createMany({
        data: [
          {
            id: paletteOldId,
            memberId: BRUNO_MEMBER_ID,
            query: "old",
            type: "post",
            createdAt: new Date("2200-01-01T00:00:00.000Z"),
          },
          {
            id: mentionsId,
            memberId: BRUNO_MEMBER_ID,
            query: "mention",
            type: "member",
            surface: "mentions",
            createdAt: new Date("2200-01-02T00:00:00.000Z"),
          },
          {
            id: paletteNewId,
            memberId: BRUNO_MEMBER_ID,
            query: "new",
            type: "post",
            surface: "palette",
            createdAt: new Date("2200-01-03T00:00:00.000Z"),
          },
          {
            id: createId(),
            memberId: FABIA_MEMBER_ID,
            query: "not mine",
            type: "post",
            createdAt: new Date("2200-01-04T00:00:00.000Z"),
          },
        ],
      });

      const all = yield* runZQL(mySearches.fn({ args: { limit: 3 }, ctx: brunoContext }));
      const palette = yield* runZQL(
        mySearches.fn({ args: { surface: "palette" }, ctx: brunoContext }),
      );
      const mentions = yield* runZQL(
        mySearches.fn({ args: { surface: "mentions" }, ctx: brunoContext }),
      );
      const limitedPalette = yield* runZQL(
        mySearches.fn({ args: { surface: "palette", limit: 1 }, ctx: brunoContext }),
      );

      expect(all.map(({ id }) => id)).toEqual([paletteNewId, mentionsId, paletteOldId]);
      expect(palette.map(({ id }) => id)).toEqual([paletteNewId, paletteOldId]);
      expect(mentions.map(({ id }) => id)).toEqual([mentionsId]);
      expect(limitedPalette.map(({ id }) => id)).toEqual([paletteNewId]);

      const history = yield* runZQL(
        mySearchHistory.fn({ args: { surface: "mentions" }, ctx: brunoContext }),
      );

      expect(history).toEqual([expect.objectContaining({ id: mentionsId, type: "member" })]);
      expect(history[0]).not.toHaveProperty("selectedMember");
    }, Effect.provide(layer())),
  );

  it.effect(
    "relates decisions, files, and agent conversations only while they remain accessible",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const visibleDecisionId = yield* seedDecision({
        postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        titleText: "Freeze copy earlier",
      });
      const hiddenDecisionId = yield* seedDecision({
        postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
        titleText: "Freeze copy earlier",
      });
      const ownConversationId = createId();
      const privateConversationId = createId();
      const fileUploadId = createId();

      yield* db.memberAgentConversation.createMany({
        data: [
          {
            id: ownConversationId,
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "Mine",
          },
          {
            id: privateConversationId,
            memberId: AUSTIN_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "Austin only",
          },
        ],
      });
      yield* db.fileUpload.create({
        data: {
          id: fileUploadId,
          fileName: "brief.pdf",
          mimeType: "application/pdf",
          fileSize: 1024,
          memberId: BRUNO_MEMBER_ID,
          bucket: "uploads",
          objectUrl: "uploads/brief.pdf",
          status: "Uploaded",
        },
      });

      const rows = [
        { selectedDecisionId: visibleDecisionId, type: "decision" },
        { selectedDecisionId: hiddenDecisionId, type: "decision" },
        { selectedAgentConversationId: ownConversationId, type: "agent_conversation" },
        { selectedAgentConversationId: privateConversationId, type: "agent_conversation" },
        { selectedFileUploadId: fileUploadId, type: "file" },
      ].map((row, index) => ({
        ...row,
        id: createId(),
        memberId: BRUNO_MEMBER_ID,
        query: row.type,
        createdAt: new Date(Date.UTC(2200, 0, 1, 0, index)),
      }));

      yield* db.searchQuery.createMany({ data: rows });

      const results = yield* runZQL(mySearches.fn({ args: {}, ctx: brunoContext }));
      const byId = new Map(results.map((result) => [result.id, result]));
      const [visibleDecision, hiddenDecision, ownConversation, privateConversation, file] =
        rows.map(({ id }) => byId.get(id));

      expect(visibleDecision?.selectedDecision?.id).toBe(visibleDecisionId);
      expect(visibleDecision?.selectedDecision?.post?.team?.slug).toBe("all-hands");
      expect(hiddenDecision).toBeDefined();
      expect(hiddenDecision?.selectedDecision).toBeFalsy();
      expect(ownConversation?.selectedAgentConversation?.id).toBe(ownConversationId);
      expect(privateConversation?.selectedAgentConversation).toBeFalsy();
      expect(file?.selectedFileUpload?.fileName).toBe("brief.pdf");
      expect(yield* runZQL(mySearches.fn({ args: {}, ctx: fabiaContext }))).toHaveLength(0);
    }, Effect.provide(layer())),
  );

  it.effect(
    "relates only posts and files the caller can still read",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const ownConversationId = createId();
      const privateConversationId = createId();

      yield* db.memberAgentConversation.createMany({
        data: [
          {
            id: ownConversationId,
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "Mine",
          },
          {
            id: privateConversationId,
            memberId: AUSTIN_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "Austin only",
          },
        ],
      });

      const ownAttachmentId = yield* seedUpload({ agentConversationId: ownConversationId });
      const privateAttachmentId = yield* seedUpload({
        memberId: AUSTIN_MEMBER_ID,
        agentConversationId: privateConversationId,
      });
      const hiddenPostFileId = yield* seedUpload({
        memberId: FABIA_MEMBER_ID,
        uploadLocation: "Post",
        locationId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
      });

      const rows = [
        { selectedPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID, type: "post" },
        { selectedPostId: FABIA_ONLY_MENTION_VISUAL_POST_ID, type: "post" },
        { selectedFileUploadId: ownAttachmentId, type: "file" },
        { selectedFileUploadId: privateAttachmentId, type: "file" },
        {
          selectedFileUploadId: hiddenPostFileId,
          selectedPostId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          type: "file",
        },
      ].map((row, index) => ({
        ...row,
        id: createId(),
        memberId: BRUNO_MEMBER_ID,
        query: row.type,
        createdAt: new Date(Date.UTC(2200, 0, 1, 0, index)),
      }));

      yield* db.searchQuery.createMany({ data: rows });

      const results = yield* runZQL(mySearches.fn({ args: {}, ctx: brunoContext }));
      const byId = new Map(results.map((result) => [result.id, result]));
      const [visiblePost, hiddenPost, ownAttachment, privateAttachment, hiddenPostFile] = rows.map(
        ({ id }) => byId.get(id),
      );

      expect(visiblePost?.selectedPost?.team?.slug).toBe("all-hands");
      expect(hiddenPost).toBeDefined();
      expect(hiddenPost?.selectedPost).toBeFalsy();
      expect(ownAttachment?.selectedFileUpload?.id).toBe(ownAttachmentId);
      expect(privateAttachment).toBeDefined();
      expect(privateAttachment?.selectedFileUpload).toBeFalsy();
      expect(hiddenPostFile).toBeDefined();
      expect(hiddenPostFile?.selectedFileUpload).toBeFalsy();
      expect(hiddenPostFile?.selectedPost).toBeFalsy();
    }, Effect.provide(layer())),
  );
});
