import type { AppLogSourceRow } from "./types";
import { describe, expect, it } from "vitest";
import {
  APP_LOG_DIVIDER_PX,
  APP_LOG_PHONE_ROW_PX,
  APP_LOG_REACTIONS_PX,
  APP_LOG_ROW_PX,
  appLogEvent,
  appLogRowEstimates,
  firstPageLanded,
  hasLogReactions,
  newAboveKey,
  newestCreatedAt,
  repeatsLogTime,
  showsLogTopic,
  startsLogDay,
  startsLogRun,
} from "./appLogRows";

const NOON = Date.UTC(2026, 9, 12, 12, 0);

const HOUR = 3_600_000;

const MINUTE = 60_000;

const paragraphs = (...texts: ReadonlyArray<string>) => ({
  type: "doc",
  content: texts.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});

const STREAM = { id: "stream-deploys", name: "Deploys", avatarToolkitSlug: null };

const persona = (displayName: string | null) => ({
  id: "actor-deploys",
  kind: "app" as const,
  displayName,
  appStream: STREAM,
});

const post = {
  id: "post-deploy-482",
  title: paragraphs("Deploy 482"),
  aiGeneratedTitle: null,
  content: paragraphs("Deploy 482 started on main."),
  appEventCount: 3,
  promotedAt: null,
  updatedAt: NOON,
  author: persona("Deploy Bot"),
  reactions: [],
};

const reactionBy = (id: string, emoji: string) => ({
  id: `reaction-${id}-${emoji}`,
  emoji,
  anchor: null,
  createdByTeamMember: { member: { id, user: { id: `user-${id}`, name: id } } },
});

const opening: AppLogSourceRow = {
  id: "01-opening",
  appStreamId: STREAM.id,
  commentId: null,
  createdAt: NOON,
  appStream: STREAM,
  post,
};

const later: AppLogSourceRow = {
  ...opening,
  id: "02-later",
  commentId: "comment-1",
  createdAt: NOON + HOUR,
  comment: {
    id: "comment-1",
    content: paragraphs("Deploy 482 failed at the migrate step."),
    updatedAt: NOON + HOUR,
    author: persona("Release Bot"),
    reactions: [],
  },
};

describe("appLogEvent", () => {
  it("reads the event that started a thread from the thread itself", () => {
    expect(appLogEvent(opening, "product")).toMatchObject({
      key: "01-opening",
      name: "Deploy Bot",
      text: "Deploy 482 started on main.",
      memoKey: `post-deploy-482:${NOON}`,
      expandable: false,
      thread: {
        id: "post-deploy-482",
        title: "Deploy 482",
        eventCount: 3,
        moved: false,
        anchorEntryId: null,
      },
      target: { kind: "post", postId: "post-deploy-482" },
    });
  });

  it("reads a later event from its own reply and persona", () => {
    expect(appLogEvent(later, "product")).toMatchObject({
      key: "02-later",
      name: "Release Bot",
      text: "Deploy 482 failed at the migrate step.",
      memoKey: `comment-1:${NOON + HOUR}`,
      thread: { id: "post-deploy-482", title: "Deploy 482" },
      target: { kind: "comment", postId: "post-deploy-482", commentId: "comment-1" },
    });
  });

  it("takes the reactions of the event's own row: the thread's on its opening, a reply's on it", () => {
    const reactedPost = { ...post, reactions: [reactionBy("ada", "👀"), reactionBy("kai", "👀")] };
    const reactedReply: AppLogSourceRow = {
      ...later,
      post: reactedPost,
      comment: later.comment && { ...later.comment, reactions: [reactionBy("kai", "🔥")] },
    };
    const emojiOf = (row: AppLogSourceRow) =>
      appLogEvent(row, "product")?.reactions.map(({ emoji, actors }) => [emoji, actors.length]);

    expect(emojiOf({ ...opening, post: reactedPost })).toStrictEqual([["👀", 2]]);
    expect(emojiOf(reactedReply)).toStrictEqual([["🔥", 1]]);
    expect(hasLogReactions({ ...opening, post: reactedPost })).toBe(true);
    expect(hasLogReactions({ ...later, post: reactedPost })).toBe(false);
  });

  it("names the stream when the persona hasn't arrived", () => {
    const event = appLogEvent({ ...opening, post: { ...post, author: undefined } }, "product");

    expect(event?.name).toBe("Deploys");
    expect(event?.identity.kind).toBe("app");
  });

  it("uses the chat's title and anchor once the thread is in the chat", () => {
    const moved = {
      ...post,
      promotedAt: NOON + 2 * HOUR,
      card: { titleText: "Why did 482 fail?", phase: "waiting" as const },
      streamEntry: { id: "entry-482" },
    };

    expect(appLogEvent({ ...later, post: moved }, "product")?.thread).toStrictEqual({
      id: "post-deploy-482",
      title: "Why did 482 fail?",
      eventCount: 3,
      moved: true,
      anchorEntryId: "entry-482",
    });
  });

  it("treats a row whose thread or reply is gone as nothing", () => {
    expect(appLogEvent({ ...opening, post: undefined }, "product")).toBeUndefined();
    expect(appLogEvent({ ...later, comment: undefined }, "product")).toBeUndefined();
  });

  it("offers more when the event is long or carries more than one line", () => {
    const long = "a".repeat(200);
    const block = {
      type: "doc",
      content: [{ type: "codeBlock", content: [{ type: "text", text: "pnpm deploy" }] }],
    };

    expect(
      appLogEvent({ ...opening, post: { ...post, content: paragraphs(long) } }, "product")
        ?.expandable,
    ).toBe(true);
    expect(
      appLogEvent({ ...opening, post: { ...post, content: paragraphs("One", "Two") } }, "product")
        ?.expandable,
    ).toBe(true);
    expect(
      appLogEvent({ ...opening, post: { ...post, content: block } }, "product")?.expandable,
    ).toBe(true);
  });
});

interface PlacedOptions {
  readonly appStreamId?: string;
  readonly postId?: string;
}

const placed = (
  id: string,
  createdAt: number,
  { appStreamId = STREAM.id, postId = "post-deploy-482" }: PlacedOptions = {},
) => ({ id, appStreamId, postId, createdAt });

describe("startsLogDay", () => {
  it("starts a day at the proven start and on a new local day, never at a run edge", () => {
    const row = placed("b", NOON);

    expect(startsLogDay({ row, previous: undefined })).toBe(true);
    expect(startsLogDay({ row, previous: null })).toBe(false);
    expect(startsLogDay({ row, previous: placed("a", NOON - HOUR) })).toBe(false);
    expect(startsLogDay({ row, previous: placed("a", NOON - 48 * HOUR) })).toBe(true);
  });
});

describe("startsLogRun", () => {
  it("keeps a run going for the same app on the same day within five minutes", () => {
    const row = placed("b", NOON);

    expect(startsLogRun({ row, previous: placed("c", NOON + 4 * MINUTE) })).toBe(false);
    expect(
      startsLogRun({ row, previous: placed("c", NOON + 2 * MINUTE, { postId: "post-other" }) }),
    ).toBe(false);
  });

  it("starts a run at the list edge, for another app, after a gap and on a new day", () => {
    const row = placed("b", NOON);

    expect(startsLogRun({ row, previous: undefined })).toBe(true);
    expect(startsLogRun({ row, previous: null })).toBe(true);
    expect(
      startsLogRun({ row, previous: placed("c", NOON + MINUTE, { appStreamId: "stream-github" }) }),
    ).toBe(true);
    expect(startsLogRun({ row, previous: placed("c", NOON + 6 * MINUTE) })).toBe(true);
    expect(startsLogRun({ row, previous: placed("c", NOON + 48 * HOUR) })).toBe(true);
  });
});

describe("showsLogTopic", () => {
  it("shows the topic when the thread changes or a run starts, never for the same thread", () => {
    const row = placed("b", NOON);

    expect(showsLogTopic({ row, previous: placed("c", NOON + MINUTE) })).toBe(false);
    expect(
      showsLogTopic({ row, previous: placed("c", NOON + MINUTE, { postId: "post-other" }) }),
    ).toBe(true);
    expect(showsLogTopic({ row, previous: placed("c", NOON + HOUR) })).toBe(true);
    expect(showsLogTopic({ row, previous: undefined })).toBe(true);
  });
});

describe("repeatsLogTime", () => {
  it("repeats the time only inside a run and within the same minute", () => {
    const row = placed("b", NOON + 10_000);

    expect(repeatsLogTime({ row, previous: placed("c", NOON + 40_000) })).toBe(true);
    expect(
      repeatsLogTime({ row, previous: placed("c", NOON + 50_000, { postId: "post-other" }) }),
    ).toBe(true);
  });

  it("shows the time at the list edge, in a new minute and wherever a run starts", () => {
    const row = placed("b", NOON + 10_000);

    expect(repeatsLogTime({ row, previous: undefined })).toBe(false);
    expect(repeatsLogTime({ row, previous: null })).toBe(false);
    expect(repeatsLogTime({ row, previous: placed("c", NOON + MINUTE) })).toBe(false);
    expect(
      repeatsLogTime({
        row,
        previous: placed("c", NOON + 20_000, { appStreamId: "stream-github" }),
      }),
    ).toBe(false);
  });
});

describe("newAboveKey", () => {
  const rows = [
    placed("d", NOON + HOUR),
    placed("c", NOON),
    placed("b", NOON - HOUR, { appStreamId: "stream-github" }),
    placed("a", NOON - 2 * HOUR),
  ];

  it("marks the event right below the oldest one newer than its own stream's watermark", () => {
    const watermarks = new Map([
      [STREAM.id, NOON - HOUR - 1],
      ["stream-github", NOON],
    ]);

    expect(newAboveKey({ rows, watermarks })).toBe("b");
  });

  it("keeps every new event above the line when the streams interleave", () => {
    const watermarks = new Map([
      [STREAM.id, NOON],
      ["stream-github", NOON - 2 * HOUR],
    ]);

    expect(newAboveKey({ rows, watermarks })).toBe("a");
  });

  it("marks nothing while the newest loaded events are all new or none are", () => {
    const allNew = new Map([
      [STREAM.id, 0],
      ["stream-github", 0],
    ]);

    expect(newAboveKey({ rows, watermarks: allNew })).toBeNull();
    expect(newAboveKey({ rows, watermarks: new Map([[STREAM.id, NOON + HOUR]]) })).toBeNull();
  });

  it("marks nothing before the watermarks are known or for a stream without one", () => {
    expect(newAboveKey({ rows, watermarks: null })).toBeNull();
    expect(newAboveKey({ rows, watermarks: new Map([["stream-other", 0]]) })).toBeNull();
  });
});

describe("appLogRowEstimates", () => {
  it("adds a divider's height for a new day and for the New line", () => {
    const rows = [placed("c", NOON + HOUR), placed("b", NOON), placed("a", NOON - 48 * HOUR)];
    const estimates = appLogRowEstimates({ rows, provenStart: true, newAbove: "b" });

    expect([...estimates]).toStrictEqual([
      ["c", APP_LOG_ROW_PX + APP_LOG_DIVIDER_PX],
      ["b", APP_LOG_ROW_PX + APP_LOG_DIVIDER_PX],
      ["a", APP_LOG_ROW_PX + APP_LOG_DIVIDER_PX],
    ]);
    expect(appLogRowEstimates({ rows, provenStart: false, newAbove: null }).get("c")).toBe(
      APP_LOG_ROW_PX,
    );
  });

  it("prices the taller phone row and the reactions line", () => {
    const rows = [placed("b", NOON), placed("a", NOON - HOUR)];
    const estimates = appLogRowEstimates({
      rows,
      provenStart: false,
      newAbove: null,
      phone: true,
      reacted: ({ id }) => id === "a",
    });

    expect([...estimates]).toStrictEqual([
      ["b", APP_LOG_PHONE_ROW_PX],
      ["a", APP_LOG_PHONE_ROW_PX + APP_LOG_REACTIONS_PX],
    ]);
  });
});

describe("newestCreatedAt", () => {
  it("takes the newest event time of the loaded rows", () => {
    expect(newestCreatedAt([])).toBeNull();
    expect(newestCreatedAt([placed("a", NOON + HOUR), placed("b", NOON)])).toBe(NOON + HOUR);
  });
});

describe("firstPageLanded", () => {
  const loading = {
    error: undefined,
    navigationFailed: false,
    openingPending: false,
    navigationPending: false,
    total: 0,
    complete: false,
  };

  it("waits for a mounted list's first page", () => {
    expect(firstPageLanded(undefined)).toBe(false);
    expect(firstPageLanded(loading)).toBe(false);
  });

  it("lands once rows arrive or the page proves the log empty", () => {
    expect(firstPageLanded({ ...loading, total: 12 })).toBe(true);
    expect(firstPageLanded({ ...loading, complete: true })).toBe(true);
  });

  it("holds while a restored position is still veiled or navigating", () => {
    expect(firstPageLanded({ ...loading, total: 12, openingPending: true })).toBe(false);
    expect(firstPageLanded({ ...loading, total: 12, navigationPending: true })).toBe(false);
  });

  it("lands on a failure so the list can show its error", () => {
    const failure = {
      type: "error" as const,
      retry: () => undefined,
      refetch: () => undefined,
      error: { type: "app" as const, message: "The sync connection dropped" },
    };

    expect(firstPageLanded({ ...loading, error: failure })).toBe(true);
    expect(firstPageLanded({ ...loading, navigationFailed: true })).toBe(true);
  });
});
