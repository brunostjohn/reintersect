import type { ArchiveMessageDraft } from "@reintersect/chat-import";
import type { SlackExportMessage } from "./schema.ts";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  classifyMessage,
  messageAuthorId,
  missingThreadParents,
  NOISE_SUBTYPES,
  toFoldBotMessage,
} from "./messages.ts";

const message = (fields: Partial<SlackExportMessage>): SlackExportMessage => ({
  ts: "1760000000.000100",
  user: "U1",
  text: "hello",
  ...fields,
});

describe("classifyMessage", () => {
  it.each(NOISE_SUBTYPES)("drops the %s subtype", (subtype) => {
    expect(classifyMessage(message({ subtype }))).toEqual(Option.none());
  });

  it.each([
    ["bot_message subtype", { subtype: "bot_message" }],
    ["bot_id", { bot_id: "B1" }],
    ["app_id", { app_id: "A1" }],
    ["hidden", { hidden: true }],
    ["no author", { user: undefined }],
    ["Slackbot as the author", { user: "USLACKBOT" }],
  ] as const)("drops messages with %s", (_label, fields) => {
    expect(classifyMessage(message(fields))).toEqual(Option.none());
  });

  it("keeps a null bot_id", () => {
    expect(classifyMessage(message({ bot_id: null }))).toEqual(Option.some("message"));
  });

  it("classifies thread shapes", () => {
    expect(classifyMessage(message({}))).toEqual(Option.some("message"));
    expect(classifyMessage(message({ subtype: "file_share" }))).toEqual(Option.some("message"));
    expect(classifyMessage(message({ thread_ts: "1760000000.000100", reply_count: 2 }))).toEqual(
      Option.some("threadParent"),
    );
    expect(
      classifyMessage(message({ thread_ts: "1760000000.000100", reply_users: ["U2"] })),
    ).toEqual(Option.some("threadParent"));
    expect(classifyMessage(message({ thread_ts: "1760000000.000100" }))).toEqual(
      Option.some("message"),
    );
    expect(classifyMessage(message({ thread_ts: "1750000000.000100" }))).toEqual(
      Option.some("threadReply"),
    );
    expect(
      classifyMessage(message({ thread_ts: "1750000000.000100", subtype: "thread_broadcast" })),
    ).toEqual(Option.some("broadcast"));
  });
});

describe("classifyMessage with keepBots", () => {
  const keepBots = { keepBots: true };

  it.each([
    ["bot_message subtype", { subtype: "bot_message", user: undefined, bot_id: "B1" }],
    ["bot_id", { user: undefined, bot_id: "B1" }],
    ["app_id", { user: undefined, app_id: "A1" }],
  ] as const)("keeps a bot message with %s", (_label, fields) => {
    expect(classifyMessage(message(fields), keepBots)).toEqual(Option.some("message"));
  });

  it("classifies bot thread shapes like human ones", () => {
    expect(
      classifyMessage(
        message({ bot_id: "B1", thread_ts: "1750000000.000100", user: undefined }),
        keepBots,
      ),
    ).toEqual(Option.some("threadReply"));
  });

  it.each([
    ["hidden", { bot_id: "B1", hidden: true }],
    ["a noise subtype", { bot_id: "B1", subtype: "bot_add" }],
    ["Slackbot as the author", { user: "USLACKBOT" }],
    ["Slackbot with a bot id", { user: "USLACKBOT", bot_id: "B0" }],
  ] as const)("still drops %s", (_label, fields) => {
    expect(classifyMessage(message(fields), keepBots)).toEqual(Option.none());
  });

  it("drops bots without the option", () => {
    expect(classifyMessage(message({ bot_id: "B1" }), { keepBots: false })).toEqual(Option.none());
  });
});

describe("messageAuthorId", () => {
  it("prefers the user, then the bot id, then the app id", () => {
    expect(messageAuthorId(message({ bot_id: "B1" }))).toEqual(Option.some("U1"));
    expect(messageAuthorId(message({ user: undefined, bot_id: "B1", app_id: "A1" }))).toEqual(
      Option.some("B1"),
    );
    expect(messageAuthorId(message({ user: null, bot_id: null, app_id: "A1" }))).toEqual(
      Option.some("A1"),
    );
    expect(messageAuthorId(message({ user: undefined }))).toEqual(Option.none());
  });
});

describe("toFoldBotMessage", () => {
  it("reads the bot profile name, the text and the ts", () => {
    expect(
      toFoldBotMessage(
        message({
          ts: "1760000000.123456",
          bot_profile: { name: "PagerDuty" },
          username: "pd",
          text: "Alert triggered",
        }),
      ),
    ).toEqual({
      sourceMessageId: "1760000000.123456",
      createdAtMs: 1_760_000_000_123,
      botName: "PagerDuty",
      text: "Alert triggered",
    });
  });

  it("falls back to the username when there is no bot profile", () => {
    expect(toFoldBotMessage(message({ username: "sentry", text: null })).botName).toBe("sentry");
    expect(toFoldBotMessage(message({ text: null })).text).toBe("");
  });
});

describe("missingThreadParents", () => {
  const draft = (
    fields: Pick<ArchiveMessageDraft, "sourceMessageId" | "kind" | "sourceThreadId">,
  ): ArchiveMessageDraft => ({
    id: fields.sourceMessageId,
    importId: "imp",
    sourceChannelId: "C1",
    sourceChannelName: "general",
    replyToSourceMessageId: null,
    threadTitle: null,
    authorSourceUserId: "U1",
    content: null,
    plainText: "",
    reactions: [],
    replyCount: 0,
    latestReplyAt: null,
    editedAt: null,
    pinned: false,
    outsideWindow: false,
    createdAt: new Date(0),
    ...fields,
  });

  it("returns each parent that is neither drafted nor seen", () => {
    const drafts = [
      draft({ sourceMessageId: "5.0", kind: "threadReply", sourceThreadId: "1.0" }),
      draft({ sourceMessageId: "6.0", kind: "broadcast", sourceThreadId: "1.0" }),
      draft({ sourceMessageId: "7.0", kind: "threadReply", sourceThreadId: "2.0" }),
      draft({ sourceMessageId: "8.0", kind: "threadReply", sourceThreadId: "3.0" }),
      draft({ sourceMessageId: "3.0", kind: "threadParent", sourceThreadId: "3.0" }),
      draft({ sourceMessageId: "9.0", kind: "message", sourceThreadId: null }),
    ];

    expect(missingThreadParents(drafts, new Set(["2.0"]))).toEqual(["1.0"]);
  });
});
