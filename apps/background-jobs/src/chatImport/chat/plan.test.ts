import type { ChunkFile } from "#chatImport/chat/plan";
import type { ChatCircleTarget, ChatSliceRow } from "#chatImport/chat/types";
import { describe, expect, it } from "@effect/vitest";
import { customReactionKey } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashMap, HashSet } from "effect";
import { importedCommentId } from "#chatImport/chat/ids";
import { mirrorKey, planChatChunk } from "#chatImport/chat/plan";

const TARGET: ChatCircleTarget = {
  importId: "import-1",
  teamId: "team-chat",
  scope: { provider: "slack", sourceWorkspaceId: "T_ACME", importId: "import-1" },
};

const KAI = {
  id: "person-kai",
  displayName: "Kai",
  avatarUrl: null,
  matchedMemberId: null,
  actorId: null,
};

const LIN = { ...KAI, id: "person-lin", displayName: "Lin", matchedMemberId: "member-lin" };

const AUTHORS = HashMap.make(["person-kai", "actor-kai"], ["person-lin", "actor-lin"]);

const row = (overrides: Partial<ChatSliceRow> & Pick<ChatSliceRow, "sourceMessageId">) => {
  const createdAt = new Date(Number(overrides.sourceMessageId) * 1000);

  return {
    id: `sam_${overrides.sourceMessageId}`,
    provider: "slack",
    kind: "message",
    sourceChannelId: "C_ENG",
    sourceThreadId: null,
    replyToSourceMessageId: null,
    content: textDocument(`message ${overrides.sourceMessageId}`),
    plainText: `message ${overrides.sourceMessageId}`,
    reactions: [],
    editedAt: null,
    createdAt,
    author: KAI,
    ...overrides,
  } satisfies ChatSliceRow;
};

const idOf = (sourceMessageId: string, sourceChannelId = "C_ENG") =>
  importedCommentId({
    scope: TARGET.scope,
    teamId: TARGET.teamId,
    sourceChannelId,
    sourceMessageId,
  });

const chunkFile = (
  file: Partial<ChunkFile> & Pick<ChunkFile, "messageId" | "sourceFileId" | "status">,
): ChunkFile => ({
  position: 0,
  name: "screenshot.png",
  mimetype: "image/png",
  sizeBytes: 4096,
  permalink: null,
  fileUploadId: null,
  ...file,
});

const placeholderDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text, marks: [{ type: "italic" }] }] }],
});

const plan = (
  rows: ReadonlyArray<ChatSliceRow>,
  overrides: Partial<Parameters<typeof planChatChunk>[0]> = {},
) =>
  planChatChunk({
    target: TARGET,
    rows,
    files: [],
    authors: AUTHORS,
    reactors: HashMap.empty(),
    customEmoji: HashMap.empty(),
    existingCommentIds: HashSet.empty(),
    mirrored: HashSet.empty(),
    ...overrides,
  });

describe("planChatChunk", () => {
  it.effect("keeps each message's author, time and edit", () =>
    Effect.gen(function* () {
      const editedAt = new Date("2026-08-01T10:05:00.000Z");
      const { comments, entries } = yield* plan([
        row({ sourceMessageId: "1785578400.000100" }),
        row({ sourceMessageId: "1785578460.000200", author: LIN, editedAt }),
      ]);

      expect(
        Array.map(comments, ({ id, authorId, createdAt, editedAt: edited }) => ({
          id,
          authorId,
          createdAt,
          edited,
        })),
      ).toEqual([
        {
          id: idOf("1785578400.000100"),
          authorId: "actor-kai",
          createdAt: new Date(1_785_578_400_000),
          edited: null,
        },
        {
          id: idOf("1785578460.000200"),
          authorId: "actor-lin",
          createdAt: new Date(1_785_578_460_000),
          edited: editedAt,
        },
      ]);
      expect(Array.map(entries, ({ messageId }) => messageId)).toEqual(
        Array.map(comments, ({ id }) => id),
      );
    }),
  );

  it.effect("turns a Slack thread reply into an inline reply to its parent", () =>
    Effect.gen(function* () {
      const { comments } = yield* plan([
        row({
          sourceMessageId: "1785578400.000100",
          kind: "threadParent",
          sourceThreadId: "1785578400.000100",
        }),
        row({
          sourceMessageId: "1785578460.000200",
          kind: "threadReply",
          sourceThreadId: "1785578400.000100",
        }),
        row({
          sourceMessageId: "1785578470.000300",
          kind: "broadcast",
          sourceThreadId: "1785578400.000100",
        }),
      ]);

      expect(Array.map(comments, ({ replyToMessageId }) => replyToMessageId)).toEqual([
        null,
        idOf("1785578400.000100"),
        idOf("1785578400.000100"),
      ]);
    }),
  );

  it.effect("turns a Discord reply into an inline reply and leaves thread members loose", () =>
    Effect.gen(function* () {
      const { comments } = yield* plan([
        row({ sourceMessageId: "1785578400", provider: "discord" }),
        row({
          sourceMessageId: "1785578460",
          provider: "discord",
          replyToSourceMessageId: "1785578400",
        }),
        row({
          sourceMessageId: "1785578470",
          provider: "discord",
          kind: "threadReply",
          sourceThreadId: "thread-9",
        }),
      ]);

      expect(Array.map(comments, ({ replyToMessageId }) => replyToMessageId)).toEqual([
        null,
        idOf("1785578400"),
        null,
      ]);
    }),
  );

  it.effect("replies to a parent that is already in the circle, and drops a reply to nowhere", () =>
    Effect.gen(function* () {
      const reply = (parent: string, sourceMessageId: string) =>
        row({ sourceMessageId, kind: "threadReply", sourceThreadId: parent });
      const { comments } = yield* plan(
        [
          reply("1785570000.000100", "1785578460.000200"),
          reply("1785560000.000100", "1785578470.000300"),
        ],
        { existingCommentIds: HashSet.make(idOf("1785570000.000100")) },
      );

      expect(Array.map(comments, ({ replyToMessageId }) => replyToMessageId)).toEqual([
        idOf("1785570000.000100"),
        null,
      ]);
    }),
  );

  it.effect("skips what the circle already has, by id or through Connect", () =>
    Effect.gen(function* () {
      const rows = [
        row({ sourceMessageId: "1785578400.000100" }),
        row({ sourceMessageId: "1785578460.000200" }),
        row({ sourceMessageId: "1785578470.000300" }),
      ];
      const planned = yield* plan(rows, {
        existingCommentIds: HashSet.make(idOf("1785578400.000100")),
        mirrored: HashSet.make(mirrorKey("C_ENG", "1785578460.000200")),
      });

      expect(Array.map(planned.comments, ({ id }) => id)).toEqual([idOf("1785578470.000300")]);
      expect(planned.duplicateArchiveIds).toEqual([
        "sam_1785578400.000100",
        "sam_1785578460.000200",
      ]);
    }),
  );

  it.effect("gives each person who reacted their own reaction, custom emoji included", () =>
    Effect.gen(function* () {
      const { reactions } = yield* plan(
        [
          row({
            sourceMessageId: "1785578400.000100",
            reactions: [
              { name: "eyes", unicode: "👀", sourceUserIds: ["U_KAI", "U_LIN", "U_GONE"] },
              { name: "shipit", unicode: null, sourceUserIds: ["U_LIN"] },
              { name: "unknown-emoji", unicode: null, sourceUserIds: ["U_LIN"] },
            ],
          }),
        ],
        {
          reactors: HashMap.make(["U_KAI", "actor-kai"], ["U_LIN", "actor-lin"]),
          customEmoji: HashMap.make(["shipit", "emoji-shipit"]),
        },
      );

      expect(Array.map(reactions, ({ emoji, actorId }) => ({ emoji, actorId }))).toEqual([
        { emoji: "👀", actorId: "actor-kai" },
        { emoji: "👀", actorId: "actor-lin" },
        { emoji: customReactionKey("emoji-shipit"), actorId: "actor-lin" },
      ]);
    }),
  );

  it.effect("attaches the files that have already come over", () =>
    Effect.gen(function* () {
      const planned = yield* plan([row({ sourceMessageId: "1785578400.000100" })], {
        files: [
          {
            messageId: "sam_1785578400.000100",
            sourceFileId: "F_LOG",
            position: 0,
            name: "deploy.log",
            mimetype: "text/plain",
            sizeBytes: 2048,
            permalink: null,
            status: "uploaded",
            fileUploadId: "upload-log",
          },
          {
            messageId: "sam_1785578400.000100",
            sourceFileId: "F_LATER",
            position: 1,
            name: "trace.txt",
            mimetype: "text/plain",
            sizeBytes: 512,
            permalink: null,
            status: "pending",
            fileUploadId: null,
          },
        ],
      });

      expect(planned.uploads).toEqual([
        { fileUploadId: "upload-log", commentId: idOf("1785578400.000100") },
      ]);
      expect(planned.sourceFileIds).toEqual(["F_LOG", "F_LATER"]);
    }),
  );

  it.effect("cannot write a file-only Discord message while its file is still downloading", () =>
    Effect.gen(function* () {
      const planned = yield* plan(
        [
          row({
            sourceMessageId: "1785578400.000200",
            provider: "discord",
            content: null,
            plainText: "",
          }),
        ],
        {
          files: [
            {
              messageId: "sam_1785578400.000200",
              sourceFileId: "F_IMAGE",
              position: 0,
              name: "screenshot.png",
              mimetype: "image/png",
              sizeBytes: 4096,
              permalink: null,
              status: "pending",
              fileUploadId: null,
            },
          ],
        },
      );

      expect(planned.comments).toEqual([]);
      expect(planned.uploads).toEqual([]);
      expect(planned.unreadableArchiveIds).toEqual(["sam_1785578400.000200"]);
    }),
  );

  it.effect(
    "posts a placeholder by the author at the original time when no file of a file-only message can come over",
    () =>
      Effect.gen(function* () {
        const gallery = row({
          sourceMessageId: "1785578400.000300",
          provider: "discord",
          content: null,
          plainText: "",
          author: LIN,
        });
        const diagram = row({ sourceMessageId: "1785578460.000400", content: null, plainText: "" });
        const planned = yield* plan([gallery, diagram], {
          files: [
            chunkFile({ messageId: gallery.id, sourceFileId: "A_GONE", status: "failed" }),
            chunkFile({
              messageId: gallery.id,
              sourceFileId: "A_HUGE",
              position: 1,
              status: "skipped",
            }),
            chunkFile({ messageId: diagram.id, sourceFileId: "F_DIAGRAM", status: "failed" }),
          ],
        });

        expect(planned.comments).toEqual([
          {
            id: idOf("1785578400.000300"),
            archiveId: gallery.id,
            content: placeholderDocument("These files couldn't be brought over from Discord."),
            replyToMessageId: null,
            authorId: "actor-lin",
            createdAt: gallery.createdAt,
            editedAt: null,
          },
          {
            id: idOf("1785578460.000400"),
            archiveId: diagram.id,
            content: placeholderDocument("This file couldn't be brought over from Slack."),
            replyToMessageId: null,
            authorId: "actor-kai",
            createdAt: diagram.createdAt,
            editedAt: null,
          },
        ]);
        expect(planned.uploads).toEqual([]);
        expect(planned.unreadableArchiveIds).toEqual([]);
      }),
  );

  it.effect("keeps a file-only message unreadable while one of its files can still come over", () =>
    Effect.gen(function* () {
      const message = row({
        sourceMessageId: "1785578400.000500",
        provider: "discord",
        content: null,
        plainText: "",
      });
      const planned = yield* plan([message], {
        files: [
          chunkFile({ messageId: message.id, sourceFileId: "A_GONE", status: "failed" }),
          chunkFile({
            messageId: message.id,
            sourceFileId: "A_LATER",
            position: 1,
            status: "pending",
          }),
        ],
      });

      expect(planned.comments).toEqual([]);
      expect(planned.unreadableArchiveIds).toEqual([message.id]);
    }),
  );

  it.effect("keeps only the text of a message whose file can't come over", () =>
    Effect.gen(function* () {
      const message = row({ sourceMessageId: "1785578400.000600", provider: "discord" });
      const planned = yield* plan([message], {
        files: [chunkFile({ messageId: message.id, sourceFileId: "A_GONE", status: "failed" })],
      });

      expect(Array.map(planned.comments, ({ content }) => content)).toEqual([
        textDocument("message 1785578400.000600"),
      ]);
      expect(planned.unreadableArchiveIds).toEqual([]);
    }),
  );
});
