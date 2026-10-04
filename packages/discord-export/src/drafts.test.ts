import type { DiscordConvertContext, DiscordMessage } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { archiveMessageId } from "@reintersect/chat-import/ids";
import { Array, Effect } from "effect";
import { buildDiscordMessage } from "#testing/message";
import { prepareDiscordMessages } from "./drafts.ts";

const context: DiscordConvertContext = {
  people: new Map([["1100000000000000001", { memberId: "member_ada", displayName: "Ada" }]]),
  channels: new Map(),
  roles: new Map(),
};

const grace = {
  id: "1100000000000000002",
  username: "grace",
  displayName: "Grace",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/1.png",
  isBot: false,
};

const deployBot = {
  id: "1100000000000000003",
  username: "deploys",
  displayName: "Deploys",
  avatarUrl: null,
  isBot: true,
};

const at = (iso: string) => Date.parse(iso);

const message = (id: string, overrides: Partial<DiscordMessage> = {}) =>
  buildDiscordMessage({ id, content: `message ${id}`, ...overrides });

const baseOptions = {
  importId: "imp_1",
  channel: { sourceChannelId: "1200000000000000001", name: "general" },
  thread: null,
  context,
  window: null,
  keepBots: false,
  maxFileBytes: 1000,
};

describe("prepareDiscordMessages channel messages", () => {
  it.effect("drafts kept channel messages and drops noise and bots", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareDiscordMessages({
        ...baseOptions,
        messages: [
          message("1300000000000000001"),
          message("1300000000000000002", {
            type: 19,
            referencedMessageId: "1300000000000000001",
            author: grace,
          }),
          message("1300000000000000003", { type: 7 }),
          message("1300000000000000004", { author: deployBot }),
          message("1300000000000000005", { isWebhook: true }),
        ],
      });

      expect(Array.map(prepared.drafts, (draft) => [draft.sourceMessageId, draft.kind])).toEqual([
        ["1300000000000000001", "message"],
        ["1300000000000000002", "message"],
      ]);
      expect(prepared.drafts[0]?.id).toBe(
        archiveMessageId({
          importId: "imp_1",
          sourceChannelId: "1200000000000000001",
          sourceMessageId: "1300000000000000001",
        }),
      );
      expect(prepared.drafts[0]?.replyToSourceMessageId).toBeNull();
      expect(prepared.drafts[1]?.replyToSourceMessageId).toBe("1300000000000000001");
      expect(prepared.drafts[1]?.sourceThreadId).toBeNull();
      expect(prepared.drafts[1]?.threadTitle).toBeNull();
      expect(prepared.unknownAuthors).toEqual([
        {
          sourceUserId: grace.id,
          teamId: null,
          displayName: "Grace",
          username: "grace",
          realName: "",
          avatarUrl: grace.avatarUrl,
          isBot: false,
        },
      ]);
    }),
  );

  it.effect("stores a reply target only for inline replies", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareDiscordMessages({
        ...baseOptions,
        messages: [
          message("1300000000000000010"),
          message("1300000000000000011", { referencedMessageId: "1300000000000000010" }),
          message("1300000000000000012", { type: 19, referencedMessageId: null }),
          message("1300000000000000013", {
            type: 19,
            referencedMessageId: "1290000000000000001",
          }),
          message("1300000000000000014", {
            type: 19,
            referencedMessageId: "1300000000000000013",
            author: grace,
          }),
        ],
      });

      expect(
        Array.map(prepared.drafts, (draft) => [
          draft.sourceMessageId,
          draft.kind,
          draft.replyToSourceMessageId,
        ]),
      ).toEqual([
        ["1300000000000000010", "message", null],
        ["1300000000000000011", "message", null],
        ["1300000000000000012", "message", null],
        ["1300000000000000013", "message", "1290000000000000001"],
        ["1300000000000000014", "message", "1300000000000000013"],
      ]);
    }),
  );

  it.effect("keeps bot messages when asked and reports their authors as bots", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareDiscordMessages({
        ...baseOptions,
        keepBots: true,
        messages: [
          message("1300000000000000004", { author: deployBot }),
          message("1300000000000000006", { author: deployBot, type: 20 }),
          message("1300000000000000003", { type: 7, author: deployBot }),
        ],
      });

      expect(Array.map(prepared.drafts, (draft) => draft.sourceMessageId)).toEqual([
        "1300000000000000004",
        "1300000000000000006",
      ]);
      expect(prepared.unknownAuthors).toEqual([
        {
          sourceUserId: deployBot.id,
          teamId: null,
          displayName: "Deploys",
          username: "deploys",
          realName: "",
          avatarUrl: null,
          isBot: true,
        },
      ]);
    }),
  );

  it.effect("keeps only messages inside the window", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareDiscordMessages({
        ...baseOptions,
        window: { startMs: at("2026-09-01T00:00:00Z"), endMs: at("2026-09-02T00:00:00Z") },
        messages: [
          message("1300000000000000001", { timestampMs: at("2026-08-31T23:59:59Z") }),
          message("1300000000000000002", { timestampMs: at("2026-09-01T00:00:00Z") }),
          message("1300000000000000003", { timestampMs: at("2026-09-02T00:00:00Z") }),
        ],
      });

      expect(Array.map(prepared.drafts, (draft) => draft.sourceMessageId)).toEqual([
        "1300000000000000002",
      ]);
      expect(prepared.drafts[0]?.outsideWindow).toBe(false);
    }),
  );
});

describe("prepareDiscordMessages threads", () => {
  const forumId = "1200000000000000009";
  const postId = "1400000000000000001";

  it.effect("maps a forum post to a titled thread parent and its replies", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareDiscordMessages({
        ...baseOptions,
        channel: { sourceChannelId: forumId, name: "help" },
        thread: { id: postId, name: "Cannot log in", starterMessageId: postId },
        messages: [
          message(postId, { channelId: postId, timestampMs: at("2026-09-01T10:00:00Z") }),
          message("1400000000000000002", {
            channelId: postId,
            author: grace,
            timestampMs: at("2026-09-01T11:00:00Z"),
          }),
          message("1400000000000000003", {
            channelId: postId,
            type: 19,
            referencedMessageId: "1400000000000000002",
            timestampMs: at("2026-09-01T12:00:00Z"),
          }),
        ],
      });

      expect(
        Array.map(prepared.drafts, (draft) => [
          draft.kind,
          draft.sourceChannelId,
          draft.sourceThreadId,
          draft.threadTitle,
          draft.replyCount,
        ]),
      ).toEqual([
        ["threadParent", forumId, postId, "Cannot log in", 2],
        ["threadReply", forumId, postId, null, 0],
        ["threadReply", forumId, postId, null, 0],
      ]);
      expect(prepared.drafts[0]?.latestReplyAt).toEqual(new Date("2026-09-01T12:00:00Z"));
      expect(prepared.drafts[2]?.replyToSourceMessageId).toBe("1400000000000000002");
    }),
  );

  it.effect("maps a thread started from a parent channel message", () =>
    Effect.gen(function* () {
      const threadId = "1300000000000000010";

      const prepared = yield* prepareDiscordMessages({
        ...baseOptions,
        thread: { id: threadId, name: "Release plan", starterMessageId: threadId },
        messages: [
          message(threadId, { channelId: "1200000000000000001", content: "Shall we ship?" }),
          message("1300000000000000011", {
            channelId: threadId,
            type: 21,
            content: "",
            referencedMessageId: threadId,
          }),
          message("1300000000000000012", { channelId: threadId, author: grace }),
        ],
      });

      expect(
        Array.map(prepared.drafts, (draft) => [
          draft.sourceMessageId,
          draft.kind,
          draft.threadTitle,
        ]),
      ).toEqual([
        [threadId, "threadParent", "Release plan"],
        ["1300000000000000012", "threadReply", null],
      ]);
    }),
  );

  it.effect("keeps an old thread parent when a reply falls in the window", () =>
    Effect.gen(function* () {
      const threadId = "1300000000000000020";
      const window = { startMs: at("2026-09-01T00:00:00Z"), endMs: at("2026-09-30T00:00:00Z") };
      const messages = [
        message(threadId, { timestampMs: at("2026-08-01T00:00:00Z") }),
        message("1300000000000000021", { timestampMs: at("2026-08-02T00:00:00Z") }),
        message("1300000000000000022", { timestampMs: at("2026-09-03T00:00:00Z") }),
      ];
      const thread = { id: threadId, name: "Old thread", starterMessageId: threadId };

      const withReply = yield* prepareDiscordMessages({ ...baseOptions, thread, window, messages });
      const withoutReply = yield* prepareDiscordMessages({
        ...baseOptions,
        thread,
        window,
        messages: messages.slice(0, 2),
      });

      expect(
        Array.map(withReply.drafts, (draft) => [draft.sourceMessageId, draft.outsideWindow]),
      ).toEqual([
        [threadId, true],
        ["1300000000000000022", false],
      ]);
      expect(withReply.drafts[0]?.replyCount).toBe(1);
      expect(withoutReply.drafts).toEqual([]);
    }),
  );
});

describe("prepareDiscordMessages files", () => {
  it.effect("drafts attachments with their location and skip reason", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareDiscordMessages({
        ...baseOptions,
        messages: [
          message("1300000000000000001", {
            attachments: [
              {
                id: "1500000000000000001",
                filename: "notes.TXT",
                contentType: null,
                sizeBytes: 11,
                url: null,
                localPath: "export/general.json_Files/notes-0123456789abcdef.TXT",
              },
              {
                id: "1500000000000000002",
                filename: "video.mp4",
                contentType: "video/mp4",
                sizeBytes: 5000,
                url: "https://cdn.discordapp.com/attachments/1/2/video.mp4",
                localPath: null,
              },
              {
                id: "1500000000000000003",
                filename: "lost.png",
                contentType: null,
                sizeBytes: 10,
                url: null,
                localPath: null,
              },
            ],
          }),
        ],
      });

      expect(
        Array.map(prepared.files, (file) => [
          file.sourceFileId,
          file.position,
          file.mimetype,
          file.filetype,
          file.mode,
          file.downloadUrl,
          file.skipReason,
          file.messageId === prepared.drafts[0]?.id,
        ]),
      ).toEqual([
        [
          "1500000000000000001",
          0,
          "application/octet-stream",
          "txt",
          "archive",
          "export/general.json_Files/notes-0123456789abcdef.TXT",
          null,
          true,
        ],
        [
          "1500000000000000002",
          1,
          "video/mp4",
          "mp4",
          null,
          "https://cdn.discordapp.com/attachments/1/2/video.mp4",
          "tooLarge",
          true,
        ],
        ["1500000000000000003", 2, "application/octet-stream", "png", null, null, "notFound", true],
      ]);
    }),
  );
});
