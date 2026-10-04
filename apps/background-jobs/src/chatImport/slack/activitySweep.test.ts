import type { SlackMessageSearch, SlackSearchMatch } from "@reintersect/effect/services";
import type { SweepChannel } from "#chatImport/slack/snapshotMapping";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  SlackApiError,
  SlackPlatformCause,
  SlackRateLimitedError,
} from "@reintersect/effect/errors";
import { Slack } from "@reintersect/effect/services";
import { makeSlackStub } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import {
  Array,
  Clock,
  Context,
  Deferred,
  Effect,
  Fiber,
  HashMap,
  HashSet,
  Layer,
  Option,
  Order,
  Redacted,
  Ref,
  Stream,
  TestClock,
} from "effect";
import { activityWindow, sweepEvidence } from "#chatImport/slack/activityEvidence";
import { ensureActivityEvidence, sweepActivity } from "#chatImport/slack/activitySweep";
import { probeOrder } from "#chatImport/slack/snapshotMapping";

const IMPORT_ID = "chat-import-sweep";

const NOW = Date.parse("2026-09-24T12:00:00.000Z");

const WINDOW = activityWindow(NOW, 30);

const SWEEP = "after:2026-08-23";

const TOKEN = Redacted.make("xoxp-sweep");

interface SearchCall {
  readonly query: string;
  readonly cursor: Option.Option<string>;
  readonly atMs: number;
}

class SearchCalls extends Context.Tag("test/SearchCalls")<
  SearchCalls,
  Ref.Ref<ReadonlyArray<SearchCall>>
>() {}

type SearchResult = ReturnType<Slack["searchMessages"]>;

interface SearchRequest {
  readonly query: string;
  readonly cursor: Option.Option<string>;
  readonly index: number;
}

const unexpected = () => Effect.dieMessage("Unexpected Slack call");

const tsAt = (iso: string) => (Date.parse(iso) / 1000).toFixed(6);

const match = (
  at: string,
  channelId: string,
  author: Partial<Pick<SlackSearchMatch, "userId" | "username" | "botId">> = {},
): SlackSearchMatch => ({
  ts: tsAt(at),
  channelId: Option.some(channelId),
  userId: Option.none(),
  username: Option.none(),
  botId: Option.none(),
  subtype: Option.none(),
  ...author,
});

interface PageOptions {
  readonly matches: ReadonlyArray<SlackSearchMatch>;
  readonly nextCursor?: string;
  readonly total?: number;
}

const page = ({ matches, nextCursor, total = matches.length }: PageOptions): SearchResult =>
  Effect.succeed<SlackMessageSearch>({
    total,
    newestTs: Option.map(Array.head(matches), ({ ts }) => ts),
    matches,
    nextCursor: Option.fromNullable(nextCursor),
  });

const endless = (request: SearchRequest) =>
  request.query.startsWith("in:#")
    ? page({ matches: [], total: 2 })
    : page({ matches: [match("2026-09-23T00:00:00Z", "CBUSY")], nextCursor: `p${request.index}` });

const slackLayer = (search: (request: SearchRequest) => SearchResult) =>
  Layer.effect(
    Slack,
    Effect.gen(function* () {
      const calls = yield* SearchCalls;

      return Slack.make({
        ...makeSlackStub(),
        authorizeUrl: () => "",
        exchangeCode: unexpected,
        revokeToken: unexpected,
        teamInfo: unexpected,
        listConversations: () => Stream.dieMessage("Unexpected Slack call"),
        listConversationMembers: unexpected,
        listUsers: () => Stream.dieMessage("Unexpected Slack call"),
        listEmoji: unexpected,
        listBookmarks: unexpected,
        listPins: unexpected,
        postMessage: unexpected,
        searchMessages: ({ query, cursor }) =>
          Effect.gen(function* () {
            const atMs = yield* Clock.currentTimeMillis;
            const previous = yield* Ref.getAndUpdate(calls, Array.append({ query, cursor, atMs }));

            return yield* search({ query, cursor, index: previous.length });
          }),
        downloadPrivateFile: unexpected,
        downloadImage: unexpected,
      });
    }),
  ).pipe(Layer.provideMerge(Layer.effect(SearchCalls, Ref.make<ReadonlyArray<SearchCall>>([]))));

const searchCalls = Effect.flatMap(SearchCalls, Ref.get);

const queries = Effect.map(searchCalls, (calls) => Array.map(calls, ({ query }) => query));

const ticking = TestClock.adjust("1 second").pipe(
  Effect.zipRight(Effect.yieldNow()),
  Effect.forever,
);

const advanceSeconds = (seconds: number) =>
  Effect.repeatN(
    TestClock.adjust("1 second").pipe(Effect.zipRight(Effect.yieldNow())),
    seconds - 1,
  );

const targets = (...names: ReadonlyArray<string>) =>
  Effect.succeed(Array.map(names, (name) => ({ sourceChannelId: `C${name.toUpperCase()}`, name })));

interface SweepOptions {
  readonly targets: Parameters<typeof sweepActivity>[0]["targets"];
  readonly closes: Effect.Effect<void>;
}

const sweep = ({ targets: swept, closes }: SweepOptions) =>
  TestClock.setTime(NOW).pipe(
    Effect.zipRight(sweepActivity({ token: TOKEN, window: WINDOW, targets: swept, closes })),
  );

const channel = (fields: Partial<SweepChannel> & Pick<SweepChannel, "name">): SweepChannel => ({
  sourceChannelId: `C${fields.name.toUpperCase()}`,
  topic: "",
  purpose: "",
  isArchived: false,
  memberCount: null,
  memberSourceIds: [],
  ...fields,
});

const SWEEP_PAGES = new Map([
  ["*", { matches: [match("2026-09-23T00:00:00Z", "CX")], nextCursor: "p2", total: 9 }],
  ["p2", { matches: [match("2026-09-10T00:00:00Z", "CX")], nextCursor: "p3", total: 9 }],
  [
    "p3",
    {
      matches: [match("2026-08-30T00:00:00Z", "CX"), match("2026-08-25T06:00:00Z", "CY")],
      nextCursor: "p4",
      total: 9,
    },
  ],
]);

const cursorPages = (pages: ReadonlyMap<string, PageOptions>) => (request: SearchRequest) =>
  request.query.startsWith("in:#")
    ? page({ matches: [], total: 4 })
    : Option.match(
        Option.flatMap(request.cursor, (current) => Option.fromNullable(pages.get(current))),
        {
          onNone: () => Effect.dieMessage("The sweep asked for a page Slack never offered"),
          onSome: page,
        },
      );

const CAPPED_PAGES = new Map([
  [
    "*",
    {
      matches: [match("2026-09-23T00:00:00Z", "CX"), match("2026-09-22T00:00:00Z", "CX")],
      nextCursor: "p2",
      total: 250,
    },
  ],
  ["p2", { matches: [match("2026-09-21T00:00:00Z", "CX")], total: 250 }],
]);

const COMPLETE_PAGES = new Map([
  [
    "*",
    {
      matches: [
        match("2026-09-23T00:00:00Z", "CX"),
        { ...match("2026-09-22T00:00:00Z", "CX"), channelId: Option.none() },
      ],
      nextCursor: "p2",
      total: 3,
    },
  ],
  ["p2", { matches: [match("2026-09-21T00:00:00Z", "CX")], total: 3 }],
]);

const GROWING_PAGES = new Map([
  [
    "*",
    {
      matches: [match("2026-09-23T00:00:00Z", "CX"), match("2026-09-22T00:00:00Z", "CX")],
      nextCursor: "p2",
      total: 3,
    },
  ],
  ["p2", { matches: [match("2026-09-21T00:00:00Z", "CX")], total: 5 }],
]);

const SHRINKING_PAGES = new Map([
  [
    "*",
    {
      matches: [match("2026-09-23T00:00:00Z", "CX"), match("2026-09-22T00:00:00Z", "CX")],
      nextCursor: "p2",
      total: 4,
    },
  ],
  ["p2", { matches: [match("2026-09-20T00:00:00Z", "CX")], total: 3 }],
]);

describe("sweepActivity", () => {
  it.effect("pages back through the window and is exhausted once it passes the window start", () =>
    Effect.gen(function* () {
      const outcome = yield* sweep({ targets: targets("a", "b", "c"), closes: Effect.never }).pipe(
        Effect.raceFirst(ticking),
      );

      expect(yield* queries).toEqual([SWEEP, `in:#a ${SWEEP}`, SWEEP, `in:#b ${SWEEP}`, SWEEP]);
      expect(Array.map(yield* searchCalls, ({ cursor }) => cursor)).toEqual([
        Option.some("*"),
        Option.none(),
        Option.some("p2"),
        Option.none(),
        Option.some("p3"),
      ]);
      expect(outcome).toMatchObject({
        pages: 3,
        probes: 2,
        exhausted: true,
        watermarkMs: Option.some(WINDOW.startMs),
      });
      expect(outcome.matches).toHaveLength(4);
    }).pipe(Effect.provide(slackLayer(cursorPages(SWEEP_PAGES)))),
  );

  it.effect("keeps probing and claims no full coverage when Slack ends the cursor early", () =>
    Effect.gen(function* () {
      const outcome = yield* sweep({ targets: targets("a", "b", "c"), closes: Effect.never }).pipe(
        Effect.raceFirst(ticking),
      );
      const oldestSeen = Date.parse("2026-09-21T00:00:00Z");

      expect(yield* queries).toEqual([
        SWEEP,
        `in:#a ${SWEEP}`,
        SWEEP,
        `in:#b ${SWEEP}`,
        `in:#c ${SWEEP}`,
      ]);
      expect(outcome).toMatchObject({
        pages: 2,
        probes: 3,
        exhausted: false,
        watermarkMs: Option.some(oldestSeen),
        totalAtStart: Option.some(250),
      });
      expect(outcome.matches).toHaveLength(3);

      const [unseen] = sweepEvidence({
        sourceChannelIds: ["CUNSEEN"],
        matches: outcome.matches,
        probes: outcome.probed,
        watermarkMs: outcome.watermarkMs,
        botUserIds: HashSet.empty(),
        windowStartMs: WINDOW.startMs,
      });

      expect(unseen).toMatchObject({ recentMessageCount: 0, coveredSince: new Date(oldestSeen) });
      expect(oldestSeen).toBeGreaterThan(WINDOW.startMs);
    }).pipe(Effect.provide(slackLayer(cursorPages(CAPPED_PAGES)))),
  );

  it.effect("is exhausted when the cursor ends with every reported match returned", () =>
    Effect.gen(function* () {
      const outcome = yield* sweep({ targets: targets("a", "b", "c"), closes: Effect.never }).pipe(
        Effect.raceFirst(ticking),
      );

      expect(yield* queries).toEqual([SWEEP, `in:#a ${SWEEP}`, SWEEP]);
      expect(outcome).toMatchObject({
        pages: 2,
        probes: 1,
        exhausted: true,
        watermarkMs: Option.some(WINDOW.startMs),
        totalAtStart: Option.some(3),
      });

      const [unseen] = sweepEvidence({
        sourceChannelIds: ["CUNSEEN"],
        matches: outcome.matches,
        probes: outcome.probed,
        watermarkMs: outcome.watermarkMs,
        botUserIds: HashSet.empty(),
        windowStartMs: WINDOW.startMs,
      });

      expect(unseen).toMatchObject({
        recentMessageCount: 0,
        coveredSince: new Date(WINDOW.startMs),
      });
    }).pipe(Effect.provide(slackLayer(cursorPages(COMPLETE_PAGES)))),
  );

  it.effect("measures the sweep against the total Slack reported when it began", () =>
    Effect.gen(function* () {
      const outcome = yield* sweep({ targets: targets("a", "b"), closes: Effect.never }).pipe(
        Effect.raceFirst(ticking),
      );

      expect(outcome).toMatchObject({ pages: 2, exhausted: true, totalAtStart: Option.some(3) });
    }).pipe(Effect.provide(slackLayer(cursorPages(GROWING_PAGES)))),
  );

  it.effect("claims no full coverage when messages left the results mid sweep", () =>
    Effect.gen(function* () {
      const outcome = yield* sweep({ targets: targets("a", "b"), closes: Effect.never }).pipe(
        Effect.raceFirst(ticking),
      );

      expect(outcome).toMatchObject({
        pages: 2,
        exhausted: false,
        watermarkMs: Option.some(Date.parse("2026-09-20T00:00:00Z")),
      });
    }).pipe(Effect.provide(slackLayer(cursorPages(SHRINKING_PAGES)))),
  );

  it.effect("keeps the oldest message it reached as the watermark when a page fails", () =>
    Effect.gen(function* () {
      const outcome = yield* sweep({ targets: targets("a", "b"), closes: Effect.never }).pipe(
        Effect.raceFirst(ticking),
      );

      expect(yield* queries).toEqual([SWEEP, `in:#a ${SWEEP}`, SWEEP, `in:#b ${SWEEP}`]);
      expect(outcome).toMatchObject({
        pages: 1,
        probes: 2,
        exhausted: false,
        watermarkMs: Option.some(Date.parse("2026-09-20T00:00:00Z")),
      });
    }).pipe(
      Effect.provide(
        slackLayer(({ query, index }) => {
          if (query.startsWith("in:#")) return page({ matches: [], total: 4 });
          if (index > 0) {
            return Effect.fail(
              new SlackApiError({
                operation: "searchMessages",
                cause: new SlackPlatformCause({ code: "internal_error" }),
              }),
            );
          }

          return page({
            matches: [match("2026-09-22T00:00:00Z", "CX"), match("2026-09-20T00:00:00Z", "CX")],
            nextCursor: "p2",
          });
        }),
      ),
    ),
  );

  it.effect("probes unseen channels that look like feeds first, then most people first", () =>
    Effect.gen(function* () {
      const ordered = probeOrder(
        [
          channel({ name: "a", memberSourceIds: ["U1", "U2", "U3", "U4", "U5"] }),
          channel({ name: "b", memberSourceIds: ["U1", "U2", "U3"] }),
          channel({ name: "c", memberSourceIds: ["U1", "B1", "B2", "B3", "B4", "B5"] }),
          channel({ name: "d", isArchived: true, memberCount: 40 }),
          channel({ name: "e", memberCount: 4 }),
          channel({ name: "deploy-updates", memberSourceIds: ["U1", "B1"] }),
          channel({ name: "zz", purpose: "Notifications from Sentry", memberCount: 0 }),
        ],
        HashSet.make("B1", "B2", "B3", "B4", "B5"),
      );

      expect(Array.map(ordered, ({ name }) => name)).toEqual([
        "deploy-updates",
        "zz",
        "a",
        "e",
        "b",
        "c",
      ]);

      const outcome = yield* sweep({ targets: Effect.succeed(ordered), closes: Effect.never }).pipe(
        Effect.raceFirst(ticking),
      );

      expect(yield* queries).toEqual([
        SWEEP,
        `in:#deploy-updates ${SWEEP}`,
        SWEEP,
        `in:#zz ${SWEEP}`,
        SWEEP,
        `in:#e ${SWEEP}`,
        SWEEP,
        `in:#b ${SWEEP}`,
        SWEEP,
        `in:#c ${SWEEP}`,
      ]);
      expect(outcome).toMatchObject({ pages: 5, probes: 5, exhausted: false });
      expect(Array.sort(HashMap.keys(outcome.probed), Order.string)).toEqual([
        "CB",
        "CC",
        "CDEPLOY-UPDATES",
        "CE",
        "CZZ",
      ]);
    }).pipe(
      Effect.provide(
        slackLayer((request) =>
          request.query.startsWith("in:#")
            ? endless(request)
            : page({
                matches: [match("2026-09-23T00:00:00Z", "CA")],
                nextCursor: `p${request.index}`,
              }),
        ),
      ),
    ),
  );

  it.effect("waits for Slack's retry delay before searching again", () =>
    Effect.gen(function* () {
      yield* sweep({ targets: targets("a"), closes: Effect.never }).pipe(Effect.raceFirst(ticking));

      const calls = yield* searchCalls;

      expect(Array.map(calls, ({ query }) => query)).toEqual([SWEEP, SWEEP]);
      expect((calls[1]?.atMs ?? 0) - (calls[0]?.atMs ?? 0)).toBeGreaterThanOrEqual(30_000);
    }).pipe(
      Effect.provide(
        slackLayer(({ index }) =>
          index === 0
            ? Effect.fail(
                new SlackRateLimitedError({ operation: "searchMessages", retryAfterMs: 30_000 }),
              )
            : page({ matches: [] }),
        ),
      ),
    ),
  );

  it.effect("closes the time box a grace period after the member fetch finishes", () =>
    Effect.gen(function* () {
      const membersFetched = yield* Deferred.make<void>();

      yield* TestClock.setTime(NOW);

      const running = yield* sweepActivity({
        token: TOKEN,
        window: WINDOW,
        targets: targets(...Array.makeBy(200, (index) => `quiet-${index}`)),
        closes: Deferred.await(membersFetched).pipe(Effect.zipRight(Effect.sleep("60 seconds"))),
      }).pipe(Effect.fork);

      yield* advanceSeconds(30);

      expect(Option.isNone(yield* Fiber.poll(running))).toBe(true);

      yield* Deferred.succeed(membersFetched, undefined);
      yield* advanceSeconds(59);

      expect(Option.isNone(yield* Fiber.poll(running))).toBe(true);

      yield* advanceSeconds(2);

      const outcome = yield* Fiber.join(running);
      const calls = yield* searchCalls;

      expect(outcome.exhausted).toBe(false);
      expect(outcome.pages).toBeGreaterThan(10);
      expect(outcome.probes).toBeGreaterThan(10);
      expect(outcome.watermarkMs).toEqual(Option.some(Date.parse("2026-09-23T00:00:00Z")));
      expect(Array.every(calls, ({ atMs }) => atMs <= NOW + 90_000)).toBe(true);
    }).pipe(Effect.provide(slackLayer(endless))),
  );
});

const unsearched = () => Effect.dieMessage("The evidence check never searches Slack");

const dbLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), slackLayer(unsearched));

interface SeedImportOptions {
  readonly source?: "oauth" | "export";
  readonly tokenScopes?: string;
}

const seedImport = Effect.fn("test.seedSweepImport")(function* ({
  source = "oauth",
  tokenScopes = "channels:read,search:read",
}: SeedImportOptions = {}) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source,
      windowDays: 30,
      proposalStatus: "running",
      private: { create: { tokenScopes } },
      channels: {
        createMany: {
          data: [
            { sourceChannelId: "CA", name: "a", memberSourceIds: ["U1", "U2"] },
            { sourceChannelId: "CB", name: "b", memberSourceIds: ["U3"] },
          ],
        },
      },
    },
  });
});

const loadImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.chatImport.findUniqueOrThrow({
    where: { id: IMPORT_ID },
    include: { channels: { orderBy: { sourceChannelId: "asc" } } },
  });
});

describe("ensureActivityEvidence", () => {
  it.effect("passes an import whose token can search, without sweeping again", () =>
    Effect.gen(function* () {
      yield* seedImport();

      expect(yield* ensureActivityEvidence(IMPORT_ID)).toBe(true);
      expect(yield* queries).toEqual([]);
      expect(yield* loadImport).toMatchObject({
        status: "active",
        activitySweptAt: null,
        channels: [
          { sourceChannelId: "CA", recentMessageCount: null, activityCoveredSince: null },
          { sourceChannelId: "CB", recentMessageCount: null, activityCoveredSince: null },
        ],
      });
    }).pipe(Effect.provide(dbLayer)),
  );

  it.effect("passes an export import, which needs no search access", () =>
    Effect.gen(function* () {
      yield* seedImport({ source: "export", tokenScopes: "" });

      expect(yield* ensureActivityEvidence(IMPORT_ID)).toBe(true);
      expect(yield* queries).toEqual([]);
      expect((yield* loadImport).status).toBe("active");
    }).pipe(Effect.provide(dbLayer)),
  );

  it.effect("fails the import for a reconnect when the token cannot search", () =>
    Effect.gen(function* () {
      yield* seedImport({ tokenScopes: "channels:read,users:read" });

      expect(yield* ensureActivityEvidence(IMPORT_ID)).toBe(false);
      expect(yield* queries).toEqual([]);
      expect(yield* loadImport).toMatchObject({
        status: "failed",
        failedStage: "circles",
        failureCode: "scopeMissing",
        proposalStatus: "failed",
        activitySweptAt: null,
      });
    }).pipe(Effect.provide(dbLayer)),
  );
});
