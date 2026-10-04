import type { ConvertContext } from "@reintersect/chat-import";
import type { SlackExportFile } from "./schema.ts";
import { describe, expect, it } from "@effect/vitest";
import { computeWindow } from "@reintersect/chat-import";
import { archiveMessageId } from "@reintersect/chat-import/ids";
import { Array, Effect, Option, pipe } from "effect";
import { decodeDayFile, prepareDayFile } from "./dayFiles.ts";
import { extractFileRefs, skipReasonFor } from "./files.ts";
import { directMessageId, missingThreadParents } from "./messages.ts";

const window = computeWindow({
  newestDate: Option.some("2026-09-20"),
  fallbackMs: 0,
  windowDays: 30,
});

const ctx: ConvertContext = {
  people: new Map([["U1", { memberId: "member_1", displayName: "Ada" }]]),
  channels: new Map(),
};

const channel = { sourceChannelId: "C1", name: "general", pinnedMessageIds: ["1789000200.000000"] };

const secondsAt = (iso: string) => `${Date.parse(iso) / 1000}.000000`;

const PARENT_TS = secondsAt("2026-06-01T10:00:00Z");
const REPLY_TS = secondsAt("2026-09-19T10:00:00Z");

const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

describe("decodeDayFile", () => {
  it.effect("keeps valid messages and counts the rest", () =>
    Effect.gen(function* () {
      const decoded = yield* decodeDayFile({
        entryName: "general/2026-09-19.json",
        bytes: encode([
          { ts: "1.0", user: "U1", text: "ok", blocks: [{ type: "header" }] },
          { user: "U1", text: "no ts" },
        ]),
      });

      expect(decoded.messages).toHaveLength(1);
      expect(decoded.messages[0]?.blocks).toEqual([{ type: "unsupported" }]);
      expect(decoded.invalidCount).toBe(1);
    }),
  );

  it.effect("fails with a decode error for a non array", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        decodeDayFile({ entryName: "general/2026-09-19.json", bytes: encode({ ts: "1" }) }),
      );

      expect(error).toMatchObject({
        _tag: "ExportDecodeError",
        entryName: "general/2026-09-19.json",
      });
    }),
  );
});

describe("prepareDayFile", () => {
  it.effect("drafts in-window messages and reports parents outside the window", () =>
    Effect.gen(function* () {
      const recent = yield* prepareDayFile({
        importId: "imp",
        channel,
        window,
        ctx,
        messages: [
          {
            ts: REPLY_TS,
            thread_ts: PARENT_TS,
            user: "U2",
            user_team: "TPARTNER",
            text: "late reply",
            user_profile: {
              display_name: "grace",
              real_name: "Grace Hopper",
              image_72: "https://a/72",
            },
            reactions: [{ name: "tada", users: ["U1"], count: 1 }],
            edited: { ts: REPLY_TS },
            files: [
              {
                id: "F1",
                name: "plan.pdf",
                mimetype: "application/pdf",
                size: 10,
                url_private_download: "https://files.slack.com/F1",
              },
            ],
          },
          { ts: REPLY_TS, subtype: "channel_join", user: "U3", text: "joined" },
          { ts: secondsAt("2026-09-19T11:00:00Z"), bot_id: "B1", text: "deploy done" },
          { ts: PARENT_TS, user: "U1", text: "too old" },
        ],
      });

      expect(recent.drafts).toHaveLength(1);
      expect(recent.drafts[0]).toMatchObject({
        id: archiveMessageId({ importId: "imp", sourceChannelId: "C1", sourceMessageId: REPLY_TS }),
        sourceMessageId: REPLY_TS,
        kind: "threadReply",
        sourceThreadId: PARENT_TS,
        replyToSourceMessageId: null,
        threadTitle: null,
        authorSourceUserId: "U2",
        plainText: "late reply",
        outsideWindow: false,
        pinned: false,
        reactions: [{ name: "tada", unicode: "🎉", count: 1, sourceUserIds: ["U1"] }],
        editedAt: new Date(Date.parse("2026-09-19T10:00:00Z")),
        createdAt: new Date(Date.parse("2026-09-19T10:00:00Z")),
      });
      expect(recent.files).toEqual([
        {
          sourceFileId: "F1",
          position: 0,
          name: "plan.pdf",
          mimetype: "application/pdf",
          filetype: null,
          sizeBytes: 10,
          mode: null,
          isExternal: false,
          downloadUrl: "https://files.slack.com/F1",
          permalink: null,
          messageId: recent.drafts[0]?.id,
          messageAt: new Date(Date.parse("2026-09-19T10:00:00Z")),
        },
      ]);
      expect(recent.unknownAuthors).toEqual([
        {
          sourceUserId: "U2",
          teamId: "TPARTNER",
          displayName: "grace",
          username: null,
          realName: "Grace Hopper",
          avatarUrl: "https://a/72",
          isBot: false,
        },
      ]);

      const missing = missingThreadParents(recent.drafts, new Set());

      expect(missing).toEqual([PARENT_TS]);

      const older = yield* prepareDayFile({
        importId: "imp",
        channel,
        window,
        ctx,
        includeOutsideWindow: new Set(missing),
        messages: [
          {
            ts: PARENT_TS,
            thread_ts: PARENT_TS,
            reply_count: 1,
            latest_reply: REPLY_TS,
            user: "U1",
            text: "question",
            pinned_to: ["C1"],
          },
          { ts: secondsAt("2026-06-01T11:00:00Z"), user: "U1", text: "not needed" },
        ],
      });

      expect(older.drafts).toHaveLength(1);
      expect(older.drafts[0]).toMatchObject({
        kind: "threadParent",
        outsideWindow: true,
        pinned: true,
        replyCount: 1,
        latestReplyAt: new Date(Date.parse("2026-09-19T10:00:00Z")),
      });
      expect(older.unknownAuthors).toEqual([]);
    }),
  );

  it.effect("marks messages pinned through the channel's pin list", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareDayFile({
        importId: "imp",
        channel: { ...channel, pinnedMessageIds: [REPLY_TS] },
        window,
        ctx,
        messages: [{ ts: REPLY_TS, user: "U1", text: "pinned" }],
      });

      expect(prepared.drafts[0]?.pinned).toBe(true);
    }),
  );

  it.effect("prepares a direct message day file with the same filtering", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareDayFile({
        importId: "imp",
        channel: { sourceChannelId: "D0123456789", name: "D0123456789" },
        window,
        ctx,
        messages: [
          { ts: REPLY_TS, user: "U1", text: "hey there" },
          { ts: secondsAt("2026-09-19T10:05:00Z"), bot_id: "B1", text: "reminder" },
          { ts: secondsAt("2026-09-19T10:06:00Z"), user: "USLACKBOT", text: "tip" },
        ],
      });

      expect(prepared.drafts).toHaveLength(1);
      expect(prepared.drafts[0]).toMatchObject({
        sourceChannelId: "D0123456789",
        authorSourceUserId: "U1",
        plainText: "hey there",
        kind: "message",
      });
    }),
  );
});

describe("prepareDayFile for a folded channel", () => {
  const botMessage = {
    ts: secondsAt("2026-09-19T12:00:00Z"),
    subtype: "bot_message",
    bot_id: "B1",
    username: "pd",
    text: "Incident triggered",
    bot_profile: { name: "PagerDuty", icons: { image_72: "https://pd/72" } },
  };

  it.effect("keeps bots and every message when asked", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareDayFile({
        importId: "imp",
        channel,
        window,
        ctx,
        keepBots: true,
        ignoreWindow: true,
        messages: [
          { ts: PARENT_TS, user: "U1", text: "old kickoff" },
          botMessage,
          { ts: secondsAt("2026-09-19T12:01:00Z"), bot_id: "B2", username: "ci", text: "ok" },
          { ts: secondsAt("2026-09-19T12:02:00Z"), user: "USLACKBOT", text: "tip" },
        ],
      });

      expect(
        prepared.drafts.map((draft) => [draft.authorSourceUserId, draft.outsideWindow]),
      ).toEqual([
        ["U1", false],
        ["B1", false],
        ["B2", false],
      ]);
      expect(prepared.unknownAuthors).toEqual([
        {
          sourceUserId: "B1",
          teamId: null,
          displayName: "PagerDuty",
          username: null,
          realName: "",
          avatarUrl: "https://pd/72",
          isBot: true,
        },
        {
          sourceUserId: "B2",
          teamId: null,
          displayName: "ci",
          username: null,
          realName: "",
          avatarUrl: null,
          isBot: true,
        },
      ]);
    }),
  );

  it.effect("still drops bots and old messages by default", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareDayFile({
        importId: "imp",
        channel,
        window,
        ctx,
        messages: [{ ts: PARENT_TS, user: "U1", text: "old kickoff" }, botMessage],
      });

      expect(prepared.drafts).toEqual([]);
    }),
  );
});

describe("directMessageId", () => {
  it("is deterministic and distinct per message", () => {
    const id = directMessageId({ importId: "imp", sourceDmId: "D1", ts: REPLY_TS });

    expect(id).toMatch(/^sdm_[0-9a-f]{24}$/);
    expect(directMessageId({ importId: "imp", sourceDmId: "D1", ts: REPLY_TS })).toBe(id);
    expect(directMessageId({ importId: "imp", sourceDmId: "D2", ts: REPLY_TS })).not.toBe(id);
  });
});

describe("skipReasonFor", () => {
  const reason = (file: SlackExportFile) =>
    pipe(
      extractFileRefs({ ts: "1.0", files: [file] }),
      Array.head,
      Option.flatMap((ref) => skipReasonFor(ref, { maxBytes: 100 })),
      Option.getOrNull,
    );

  it("classifies files that cannot be downloaded", () => {
    expect(reason({ id: "F1", mode: "tombstone" })).toBe("tombstone");
    expect(reason({ id: "F2", mode: "hidden_by_limit" })).toBe("hiddenByLimit");
    expect(reason({ id: "F3", is_external: true, url_private: "https://drive" })).toBe("external");
    expect(reason({ id: "F4", size: 101, url_private: "https://files" })).toBe("tooLarge");
    expect(reason({ id: "F5", size: 10 })).toBe("notFound");
    expect(reason({ id: "F6", size: 10, url_private: "https://files" })).toBeNull();
  });
});
