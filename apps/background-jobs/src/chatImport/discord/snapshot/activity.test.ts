import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import {
  channelAuthors,
  channelEvidence,
  isThreadActive,
  needsSample,
} from "#chatImport/discord/snapshot/activity";
import { sampleClass } from "#chatImport/discord/snapshot/messages";
import {
  discordChannel,
  discordMessage,
  discordThread,
  discordUser,
  snowflakeAt,
} from "#chatImport/discord/snapshot/testFixtures";

const WINDOW_START = new Date("2026-08-25T12:00:00.000Z");

const WINDOW_START_MS = WINDOW_START.getTime();

const CHANNEL_CREATED = new Date("2024-01-01T00:00:00.000Z");

const CHANNEL_ID = snowflakeAt(CHANNEL_CREATED.toISOString());

const ADA = discordUser({ id: "ada", globalName: Option.some("Ada") });

const GRACE = discordUser({ id: "grace" });

const GITHUB = discordUser({ id: "github", username: "GitHub", bot: true });

const message = (iso: string, author = ADA, sequence = 0) =>
  discordMessage({ id: snowflakeAt(iso, sequence), channelId: CHANNEL_ID, author });

const fullPage = (newestIso: string) =>
  Array.makeBy(100, (index) =>
    message(
      new Date(Date.parse(newestIso) - index * 3_600_000).toISOString(),
      index % 2 === 0 ? ADA : GRACE,
    ),
  );

describe("sampleClass", () => {
  it("separates people, bots, webhooks, app commands and system messages", () => {
    const at = "2026-09-01T00:00:00.000Z";

    expect(sampleClass(message(at))).toBe("keep");
    expect(sampleClass(message(at, GITHUB))).toBe("bot");
    expect(sampleClass({ ...message(at), webhookId: Option.some("hook") })).toBe("bot");
    expect(sampleClass({ ...message(at), type: 20 })).toBe("bot");
    expect(sampleClass({ ...message(at), type: 7 })).toBe("noise");
  });
});

describe("needsSample", () => {
  const imported = (lastMessageId: Option.Option<string>, type = 0) => ({
    channel: discordChannel({ id: CHANNEL_ID, type, lastMessageId }),
    kind: type === 15 ? ("forum" as const) : ("text" as const),
  });

  it("skips channels whose newest message proves no activity in the window", () => {
    expect(needsSample(imported(Option.none()), WINDOW_START_MS)).toBe(false);
    expect(
      needsSample(imported(Option.some(snowflakeAt("2026-08-01T00:00:00.000Z"))), WINDOW_START_MS),
    ).toBe(false);
    expect(
      needsSample(imported(Option.some(snowflakeAt("2026-09-01T00:00:00.000Z"))), WINDOW_START_MS),
    ).toBe(true);
    expect(
      needsSample(
        imported(Option.some(snowflakeAt("2026-09-01T00:00:00.000Z")), 15),
        WINDOW_START_MS,
      ),
    ).toBe(false);
  });
});

describe("channelEvidence", () => {
  const lastMessageId = snowflakeAt("2026-09-20T00:00:00.000Z");
  const channel = discordChannel({ id: CHANNEL_ID, lastMessageId: Option.some(lastMessageId) });

  it("counts a partial page as the whole window", () => {
    const page = [
      message("2026-09-20T00:00:00.000Z"),
      message("2026-09-19T00:00:00.000Z", GITHUB),
      message("2026-09-18T00:00:00.000Z", GITHUB),
      { ...message("2026-09-17T00:00:00.000Z", GRACE), type: 7 },
      message("2026-08-01T00:00:00.000Z", GRACE),
    ];

    expect(
      channelEvidence({
        channel,
        kind: "text",
        sample: Option.some(page),
        threads: [],
        windowStartMs: WINDOW_START_MS,
      }),
    ).toEqual({
      sourceChannelId: CHANNEL_ID,
      recentMessageCount: 3,
      sampledMessageCount: 3,
      botMessageCount: 2,
      humanAuthorCount: 1,
      botNames: ["GitHub"],
      newestMessageAt: Option.some(new Date("2026-09-20T00:00:00.000Z")),
      coveredSince: CHANNEL_CREATED,
    });
  });

  it("covers a full page only back to its oldest message", () => {
    const evidence = channelEvidence({
      channel,
      kind: "text",
      sample: Option.some(fullPage("2026-09-20T00:00:00.000Z")),
      threads: [],
      windowStartMs: WINDOW_START_MS,
    });

    expect(evidence).toMatchObject({
      recentMessageCount: 100,
      sampledMessageCount: 100,
      humanAuthorCount: 2,
      coveredSince: new Date("2026-09-15T21:00:00.000Z"),
    });
  });

  it("counts exactly when a full page reaches past the window start", () => {
    const page = fullPage("2026-08-26T12:00:00.000Z");
    const evidence = channelEvidence({
      channel,
      kind: "announcement",
      sample: Option.some(page),
      threads: [],
      windowStartMs: WINDOW_START_MS,
    });

    expect(evidence.recentMessageCount).toBe(25);
    expect(evidence.coveredSince.getTime()).toBeLessThan(WINDOW_START_MS);
  });

  it("proves an unsampled channel had no messages in the window", () => {
    const quiet = discordChannel({
      id: CHANNEL_ID,
      type: 2,
      lastMessageId: Option.some(snowflakeAt("2026-07-01T00:00:00.000Z")),
    });

    expect(
      channelEvidence({
        channel: quiet,
        kind: "voice",
        sample: Option.none(),
        threads: [],
        windowStartMs: WINDOW_START_MS,
      }),
    ).toEqual({
      sourceChannelId: CHANNEL_ID,
      recentMessageCount: 0,
      sampledMessageCount: 0,
      botMessageCount: 0,
      humanAuthorCount: 0,
      botNames: [],
      newestMessageAt: Option.some(new Date("2026-07-01T00:00:00.000Z")),
      coveredSince: CHANNEL_CREATED,
    });
  });

  it("adds active thread replies to a text channel", () => {
    const evidence = channelEvidence({
      channel,
      kind: "text",
      sample: Option.some([message("2026-09-20T00:00:00.000Z")]),
      threads: [
        discordThread({
          id: snowflakeAt("2026-09-10T00:00:00.000Z"),
          parentId: Option.some(CHANNEL_ID),
          lastMessageId: Option.some(snowflakeAt("2026-09-22T00:00:00.000Z")),
          messageCount: Option.some(6),
        }),
      ],
      windowStartMs: WINDOW_START_MS,
    });

    expect(evidence).toMatchObject({
      recentMessageCount: 7,
      sampledMessageCount: 1,
      newestMessageAt: Option.some(new Date("2026-09-22T00:00:00.000Z")),
    });
  });

  it("reads forum activity from its posts", () => {
    const forum = discordChannel({
      id: CHANNEL_ID,
      type: 15,
      lastMessageId: Option.some(snowflakeAt("2026-09-05T00:00:00.000Z")),
    });

    expect(
      channelEvidence({
        channel: forum,
        kind: "forum",
        sample: Option.none(),
        threads: [
          discordThread({
            id: snowflakeAt("2026-06-01T00:00:00.000Z"),
            parentId: Option.some(CHANNEL_ID),
            lastMessageId: Option.some(snowflakeAt("2026-09-12T00:00:00.000Z")),
            messageCount: Option.some(4),
          }),
          discordThread({
            id: snowflakeAt("2026-09-05T00:00:00.000Z"),
            parentId: Option.some(CHANNEL_ID),
          }),
        ],
        windowStartMs: WINDOW_START_MS,
      }),
    ).toEqual({
      sourceChannelId: CHANNEL_ID,
      recentMessageCount: 5,
      sampledMessageCount: null,
      botMessageCount: null,
      humanAuthorCount: null,
      botNames: [],
      newestMessageAt: Option.some(new Date("2026-09-12T00:00:00.000Z")),
      coveredSince: CHANNEL_CREATED,
      postCount: 2,
    });
  });
});

describe("isThreadActive", () => {
  it("uses the newest of the thread's creation and last message", () => {
    const parentId = Option.some(CHANNEL_ID);
    const old = snowflakeAt("2026-05-01T00:00:00.000Z");

    expect(isThreadActive(discordThread({ id: old, parentId }), WINDOW_START_MS)).toBe(false);
    expect(
      isThreadActive(
        discordThread({
          id: old,
          parentId,
          lastMessageId: Option.some(snowflakeAt("2026-09-01T00:00:00.000Z")),
        }),
        WINDOW_START_MS,
      ),
    ).toBe(true);
  });
});

describe("channelAuthors", () => {
  it("keeps people who wrote in the window and the owners of active threads", () => {
    expect(
      channelAuthors({
        page: [
          message("2026-09-20T00:00:00.000Z"),
          message("2026-09-19T00:00:00.000Z", GITHUB),
          message("2026-09-18T00:00:00.000Z", ADA, 1),
          message("2026-08-01T00:00:00.000Z", GRACE),
        ],
        threads: [
          discordThread({
            id: snowflakeAt("2026-09-01T00:00:00.000Z"),
            parentId: Option.some(CHANNEL_ID),
            ownerId: Option.some("lin"),
          }),
        ],
        windowStartMs: WINDOW_START_MS,
      }),
    ).toEqual(["ada", "lin"]);
  });
});
