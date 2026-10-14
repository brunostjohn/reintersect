import { channelShape, decideChannelKind } from "@reintersect/chat-import/channelKind";
import { SlackExportMessageSchema, slackShapeMessages } from "@reintersect/slack-export";
import { Array, Option, pipe, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  FAKE_SLACK_CHAT_OLD_THREAD,
  FAKE_SLACK_CHAT_OUTSIDE_WINDOW,
  FAKE_SLACK_CHAT_WINDOW_DAYS,
  fakeSlackChatExport,
} from "./chatExport";
import {
  createFakeSlackImportSwitch,
  FAKE_SLACK_CHAT_CHANNELS,
  FAKE_SLACK_CHAT_CODE,
  FAKE_SLACK_CHAT_INCIDENT_NAME,
  FAKE_SLACK_CHAT_TEAM,
  fakeSlackChatMethod,
  seedFakeSlackChatMessages,
} from "./chatWorkspace";

type SlackExportMessage = typeof SlackExportMessageSchema.Type;

const NOW_SECONDS = 1_790_000_000;

const DAY_SECONDS = 86_400;

const EXPORT = fakeSlackChatExport(NOW_SECONDS);

const decodeMessages = Schema.decodeUnknownSync(Schema.Array(SlackExportMessageSchema));

const messagesIn = (folder: string): ReadonlyArray<SlackExportMessage> =>
  decodeMessages(
    pipe(
      EXPORT.dayFiles ?? [],
      Array.filter((dayFile) => dayFile.folder === folder),
      Array.flatMap((dayFile) => dayFile.messages),
    ),
  );

const channelNamed = (name: string) =>
  Option.getOrThrow(Array.findFirst(FAKE_SLACK_CHAT_CHANNELS, (channel) => channel.name === name));

const kindOf = (name: string) => {
  const channel = channelNamed(name);
  const sampled = slackShapeMessages(messagesIn(name));

  return decideChannelKind({
    name,
    providerKind: "text",
    memberCount: channel.members.length,
    postingRestricted: "properties" in channel ? true : null,
    shape: Array.isNonEmptyReadonlyArray(sampled) ? channelShape(sampled) : null,
  });
};

const ageDays = ({ ts }: SlackExportMessage) =>
  (NOW_SECONDS - Number.parseInt(ts, 10)) / DAY_SECONDS;

describe("fake Slack chat workspace", () => {
  it("has the channels a chat import needs to be tried against", () => {
    expect(Array.map(FAKE_SLACK_CHAT_CHANNELS, ({ name }) => name)).toEqual([
      "general",
      "engineering",
      "random",
      "announcements",
      "product-news",
      "all-hands",
      "design",
      FAKE_SLACK_CHAT_INCIDENT_NAME,
    ]);
    expect(channelNamed("announcements")).toMatchObject({
      properties: { posting_restricted_to: { type: ["admin"] } },
    });
    expect(channelNamed(FAKE_SLACK_CHAT_INCIDENT_NAME).is_archived).toBe(true);
  });

  it("is read by the import as chat or conversations only, for a stated reason", () => {
    expect(kindOf("announcements")).toEqual({ _tag: "Decided", kind: "posts", source: "metadata" });
    expect(kindOf("product-news")).toEqual({ _tag: "Decided", kind: "posts", source: "name" });
    expect(kindOf("general")).toEqual({ _tag: "Decided", kind: "chat", source: "shape" });
    expect(kindOf("engineering")).toEqual({ _tag: "Decided", kind: "chat", source: "shape" });
    expect(kindOf("design")).toEqual({ _tag: "Decided", kind: "chat", source: "shape" });
    expect(kindOf("all-hands")).toEqual({ _tag: "Decided", kind: "chat", source: "fallback" });
  });

  it("carries threads, a reaction, an edit and a mention in engineering", () => {
    const engineering = messagesIn("engineering");
    const texts = Array.map(engineering, ({ text }) => text ?? "");

    expect(Array.filter(engineering, ({ thread_ts, ts }) => thread_ts === ts)).toHaveLength(2);
    expect(Array.some(engineering, ({ reactions }) => (reactions ?? []).length > 0)).toBe(true);
    expect(Array.some(engineering, ({ edited }) => edited != null)).toBe(true);
    expect(Array.some(texts, (text) => text.includes("<@U_GRACE>"))).toBe(true);
  });

  it("has history on both sides of the ninety-day window in one channel", () => {
    const engineering = messagesIn("engineering");
    const outside = Array.filter(
      engineering,
      (message) => ageDays(message) > FAKE_SLACK_CHAT_WINDOW_DAYS,
    );
    const oldParent = Option.getOrThrow(
      Array.findFirst(engineering, ({ text }) => text === FAKE_SLACK_CHAT_OLD_THREAD),
    );
    const replies = Array.filter(
      engineering,
      ({ thread_ts, ts }) => thread_ts === oldParent.ts && ts !== oldParent.ts,
    );

    expect(Array.map(outside, ({ text }) => text)).toEqual(
      expect.arrayContaining([FAKE_SLACK_CHAT_OLD_THREAD, ...FAKE_SLACK_CHAT_OUTSIDE_WINDOW]),
    );
    expect(Array.map(replies, ageDays).every((age) => age < FAKE_SLACK_CHAT_WINDOW_DAYS)).toBe(
      true,
    );
    expect(replies).toHaveLength(1);
  });

  it("keeps the incident to one short burst a month ago", () => {
    const ages = Array.map(messagesIn(FAKE_SLACK_CHAT_INCIDENT_NAME), ageDays);

    expect(ages.length).toBeGreaterThanOrEqual(5);
    expect(Math.max(...ages) - Math.min(...ages)).toBeLessThan(1);
  });

  it("exports the same team and people the OAuth side reports", () => {
    expect(
      pipe(
        EXPORT.users ?? [],
        Array.every((user) => "team_id" in user && user.team_id === FAKE_SLACK_CHAT_TEAM.id),
      ),
    ).toBe(true);
    expect(
      Array.map(EXPORT.channels ?? [], (channel) => ("id" in channel ? channel.id : "")),
    ).toEqual(Array.map(FAKE_SLACK_CHAT_CHANNELS, ({ id }) => id));
    expect(seedFakeSlackChatMessages(NOW_SECONDS).length).toBeGreaterThan(200);
  });
});

describe("fake Slack workspace switch", () => {
  it("hands the chat workspace to the next authorize only", () => {
    const next = createFakeSlackImportSwitch();

    expect(next.code()).toBe("fake-code");
    expect(next.select("chat")).toEqual({ ok: true, workspace: "chat" });
    expect(next.code()).toBe(FAKE_SLACK_CHAT_CODE);
    expect(next.code()).toBe("fake-code");
  });

  it("answers for the chat workspace only when the token belongs to it", () => {
    const listing = { method: "conversations.list", params: new Map<string, string>() };

    expect(fakeSlackChatMethod({ ...listing, token: "xoxp-fake" })).toBeUndefined();
    expect(fakeSlackChatMethod({ ...listing, token: "xoxp-fake-chat" })).toMatchObject({
      ok: true,
      channels: FAKE_SLACK_CHAT_CHANNELS,
    });
    expect(
      fakeSlackChatMethod({
        method: "chat.postMessage",
        params: new Map(),
        token: "xoxp-fake-chat",
      }),
    ).toBeUndefined();
  });
});
