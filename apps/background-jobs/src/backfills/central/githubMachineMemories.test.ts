import type { BackfillScope, JsonObject, ProcessBackfillOptions } from "./types";
import {
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
  KeyValueStore,
  UrlParams,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory } from "@reintersect/agent-memory";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Exit, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { GithubMachineMemoriesBackfill } from "./githubMachineMemories";
import { BackfillItemFailed } from "./types";

const CUTOFF = new Date("2026-10-24T00:00:00.000Z");
const BEFORE = new Date("2026-10-20T00:00:00.000Z");
const AFTER = new Date("2026-10-25T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };
const RETRACTABLE = [
  "m01-bot-comment",
  "m02-bot-edit",
  "m03-app-comment",
  "m04-bot-review",
  "m05-review-comment",
  "m17-deleted-named",
  "m18-deleted-bot-quote",
  "m19-deleted-redescribed",
  "m23-app-comment-by-member",
];
const PULL_REQUEST_12_CACHE_KEY = "github-machine-memories::acme::github:pr:acme/app#12";

const resource = (number: number, organizationId = "acme", repository = "acme/app") => ({
  id: `${organizationId}-pr-${number}`,
  organizationId,
  externalRef: `github:pr:${repository}#${number}`,
});

const PULL_REQUEST_12 = resource(12);
const PULL_REQUEST_13 = resource(13);
const PULL_REQUEST_14 = resource(14);
const PULL_REQUEST_15 = resource(15);
const PULL_REQUEST_16 = resource(16);
const PULL_REQUEST_17 = resource(17);
const IMPORTED = "backfill:2026-09-24T10:00:00Z";
const GLOBEX_PULL_REQUEST = resource(7, "globex", "globex/site");

interface ConnectorSourceOptions {
  readonly pullRequest?: typeof PULL_REQUEST_12;
  readonly quote?: string;
  readonly authorMemberId?: string;
}

const connector = (
  eventId: string,
  { pullRequest = PULL_REQUEST_12, quote, authorMemberId }: ConnectorSourceOptions = {},
) => ({
  sourceKind: "connector" as const,
  eventId,
  externalRef: pullRequest.externalRef,
  connectorResourceId: pullRequest.id,
  quote: quote ?? null,
  authorMemberId: authorMemberId ?? null,
});

const MANUAL_SOURCE = {
  sourceKind: "manual" as const,
  eventId: null,
  externalRef: null,
  connectorResourceId: null,
  quote: null,
  authorMemberId: null,
};

interface SeedMemory {
  readonly id: string;
  readonly sources: ReadonlyArray<ReturnType<typeof connector> | typeof MANUAL_SOURCE>;
  readonly text?: string;
  readonly organizationId?: string;
  readonly createdAt?: Date;
  readonly supersededAt?: Date;
}

const MEMORIES: ReadonlyArray<SeedMemory> = [
  {
    id: "m01-bot-comment",
    sources: [connector("comment:101"), connector("comment:101:edited:2026-10-20T10:00:00Z")],
  },
  { id: "m02-bot-edit", sources: [connector("comment:101:edited:2026-10-21T10:00:00Z")] },
  { id: "m03-app-comment", sources: [connector("comment:102")] },
  { id: "m04-bot-review", sources: [connector("review:301")] },
  { id: "m05-review-comment", sources: [connector("comment:105")] },
  { id: "m06-human-comment", sources: [connector("comment:103")] },
  { id: "m07-human-review", sources: [connector("review:302")] },
  { id: "m08-mixed", sources: [connector("comment:101"), connector("comment:103")] },
  { id: "m09-pull-request", sources: [connector("opened")] },
  {
    id: "m10-pull-request-and-bot",
    sources: [connector("edited:2026-10-20T09:00:00Z"), connector("comment:101")],
  },
  { id: "m11-other-source", sources: [connector("comment:101"), MANUAL_SOURCE] },
  { id: "m12-deleted-review", sources: [connector("review:303")] },
  { id: "m13-retracted", sources: [connector("comment:101")], supersededAt: BEFORE },
  { id: "m14-after-cutoff", sources: [connector("comment:101")], createdAt: AFTER },
  { id: "m15-description", sources: [connector("opened", { pullRequest: PULL_REQUEST_13 })] },
  {
    id: "m16-globex-bot",
    organizationId: "globex",
    sources: [connector("comment:201", { pullRequest: GLOBEX_PULL_REQUEST })],
  },
  {
    id: "m17-deleted-named",
    text: "Graphite Automations added one comment to the pull request",
    sources: [connector("comment:104")],
  },
  {
    id: "m18-deleted-bot-quote",
    text: "A new error showed up in this pull request",
    sources: [connector("comment:106", { quote: "sentry[bot] flagged a new error" })],
  },
  {
    id: "m19-deleted-redescribed",
    text: "The extraction window stops at 60000 characters and drops empty windows",
    sources: [
      connector("comment:106", { quote: "The extraction window NOW stops at 60000 characters." }),
      connector("comment:107", { quote: "It also drops empty windows." }),
    ],
  },
  {
    id: "m20-deleted-unmatched-quote",
    text: "The team deploys on Vercel and watches Sentry on Friday",
    sources: [
      connector("comment:107", { quote: "we deploy on vercel and watch sentry on friday" }),
    ],
  },
  {
    id: "m21-deleted-no-quote",
    text: "Ship it after the freeze",
    sources: [connector("comment:107")],
  },
  {
    id: "m22-human-and-deleted-named",
    text: "Graphite Automations approved the pull request",
    sources: [connector("comment:103"), connector("comment:104")],
  },
  {
    id: "m23-app-comment-by-member",
    sources: [connector("comment:102", { authorMemberId: BRUNO_MEMBER_ID })],
  },
  {
    id: "m30-unreadable",
    text: "Graphite Automations posted a stack comment",
    sources: [connector("comment:501", { pullRequest: PULL_REQUEST_14 })],
  },
  {
    id: "m31-beyond-the-bound",
    text: "Graphite Automations posted a stack comment",
    sources: [connector("comment:999999", { pullRequest: PULL_REQUEST_15 })],
  },
  {
    id: "m32-member-review",
    sources: [
      connector("review:601", { pullRequest: PULL_REQUEST_16, authorMemberId: BRUNO_MEMBER_ID }),
    ],
  },
  {
    id: "m40-import-bot-review",
    sources: [
      connector(IMPORTED, {
        pullRequest: PULL_REQUEST_17,
        quote: "The retry loop never backs off",
      }),
    ],
  },
  {
    id: "m41-import-description",
    sources: [
      connector(IMPORTED, {
        pullRequest: PULL_REQUEST_17,
        quote: "Moves the queue drain into the worker",
      }),
    ],
  },
  {
    id: "m42-import-human-review",
    sources: [
      connector(IMPORTED, {
        pullRequest: PULL_REQUEST_17,
        quote: "keep the queue drain on the worker",
      }),
    ],
  },
  { id: "m43-import-null-quote", sources: [connector(IMPORTED, { pullRequest: PULL_REQUEST_17 })] },
  {
    id: "m44-import-and-human-comment",
    sources: [
      connector(IMPORTED, { pullRequest: PULL_REQUEST_17, quote: "never backs off" }),
      connector("comment:701", { pullRequest: PULL_REQUEST_17 }),
    ],
  },
  {
    id: "m45-import-unmatched",
    sources: [connector(IMPORTED, { pullRequest: PULL_REQUEST_17, quote: "the deploy is frozen" })],
  },
];

const PULL_REQUEST_12_LISTINGS = {
  "/repos/acme/app/issues/12/comments": [
    {
      id: 101,
      user: { login: "github-actions[bot]", type: "Bot" },
      performed_via_github_app: null,
    },
    {
      id: 102,
      user: { login: "brunostjohn", type: "User" },
      performed_via_github_app: { slug: "graphite-app", name: "Graphite" },
    },
    { id: 103, user: { login: "Heal-Bot", type: "User" }, performed_via_github_app: null },
  ],
  "/repos/acme/app/pulls/12/comments": [
    { id: 105, user: { login: "github-actions[bot]", type: "Bot" } },
  ],
  "/repos/acme/app/pulls/12/reviews": [
    { id: 301, user: { login: "sentry[bot]", type: "Bot" } },
    { id: 302, user: { login: "Heal-Bot", type: "User" } },
  ],
};

const GITHUB_BODIES: Readonly<Record<string, unknown>> = {
  ...PULL_REQUEST_12_LISTINGS,
  "/repos/acme/app/pulls/12": {
    title: "Cap the memory window",
    body: "The extraction window now stops at 60000 characters.\n\nIt also drops **empty** windows.",
  },
  "/repos/acme/app/pulls/15/comments": [],
  "/repos/acme/app/pulls/15/reviews": [],
  "/repos/acme/app/issues/17/comments": [
    { id: 701, body: "Looks right to me.", user: { login: "Heal-Bot", type: "User" } },
  ],
  "/repos/acme/app/pulls/17/comments": [],
  "/repos/acme/app/pulls/17/reviews": [
    {
      id: 801,
      body: "Bug: the retry loop never backs off when the queue is empty.",
      user: { login: "sentry[bot]", type: "Bot" },
    },
    {
      id: 802,
      body: "Please keep the queue drain on the worker.",
      user: { login: "Heal-Bot", type: "User" },
    },
  ],
  "/repos/acme/app/pulls/17": {
    title: "Drain the queue",
    body: "Moves the queue drain into the worker.",
  },
};

const PULL_REQUEST_12_AUTHORS = {
  listedAt: CUTOFF.getTime(),
  issueComments: {
    complete: true,
    authors: { "101": "machine", "102": "machine", "103": "human" },
  },
  reviewComments: { complete: true, authors: { "105": "machine" } },
  reviews: { complete: true, authors: { "301": "machine", "302": "human" } },
  importVerdicts: {},
};

const LISTING_REQUESTS = [
  "/repos/acme/app/issues/12/comments",
  "/repos/acme/app/pulls/12/comments",
  "/repos/acme/app/pulls/12/reviews",
];

const PULL_REQUEST_17_REQUESTS = [
  "/rate_limit",
  "/repos/acme/app/issues/17/comments",
  "/repos/acme/app/pulls/17/comments",
  "/repos/acme/app/pulls/17/reviews",
  "/repos/acme/app/pulls/17",
];

const fullPage = (page: number) =>
  Array.makeBy(100, (index) => ({
    id: page * 1000 + index,
    user: { login: "fabia", type: "User" },
  }));

interface GithubReplyOptions {
  readonly budget: number;
  readonly headerRemaining: string;
}

const githubReply = (
  request: HttpClientRequest.HttpClientRequest,
  { budget, headerRemaining }: GithubReplyOptions,
) => {
  const path = new URL(request.url).pathname;
  const page = Number(Option.getOrElse(UrlParams.getFirst(request.urlParams, "page"), () => "1"));
  const body = Option.orElse(Option.fromNullable(GITHUB_BODIES[path]), () =>
    Option.liftPredicate(fullPage(page), () => path === "/repos/acme/app/issues/15/comments"),
  );
  const headers = { "content-type": "application/json", "x-ratelimit-remaining": headerRemaining };

  if (path === "/rate_limit") {
    return new Response(
      JSON.stringify({ resources: { core: { limit: 5000, remaining: budget } } }),
      { status: 200, headers },
    );
  }

  return new Response(JSON.stringify(Option.getOrElse(body, () => ({ message: "Not Found" }))), {
    status: Option.isSome(body) ? 200 : 404,
    headers,
  });
};

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.createMany({
    data: [
      { id: "acme", name: "Acme", createdAt: BEFORE },
      { id: "globex", name: "Globex", createdAt: BEFORE },
    ],
  });
  yield* db.connectorResource.createMany({
    data: Array.map(
      [
        PULL_REQUEST_12,
        PULL_REQUEST_13,
        PULL_REQUEST_14,
        PULL_REQUEST_15,
        PULL_REQUEST_16,
        PULL_REQUEST_17,
        GLOBEX_PULL_REQUEST,
      ],
      (pullRequest) => ({
        ...pullRequest,
        provider: "Github" as const,
        url: `https://github.com/${pullRequest.externalRef}`,
        title: pullRequest.id,
        description: "",
        details: {},
        createdAt: BEFORE,
      }),
    ),
  });
  yield* Effect.forEach(
    MEMORIES,
    ({ id, sources, text = id, organizationId = "acme", createdAt = BEFORE, supersededAt }) =>
      db.agentMemory.create({
        data: {
          id,
          organizationId,
          scopeKind: "workspace",
          scopeKey: `workspace:${organizationId}`,
          kind: "knowledge",
          text,
          contentHash: id,
          createdAt,
          supersededAt: supersededAt ?? null,
          provenance: {
            create: Array.map(sources, (source, index) => ({
              ...source,
              sourceKey: `${id}:${index}`,
              observedAt: createdAt,
            })),
          },
        },
      }),
  );
});

const CREDENTIAL = Option.some({ accessToken: "ghs_installation_token", expiresAt: AFTER });

interface MakeStubsOptions {
  readonly credential?: typeof CREDENTIAL;
  readonly budget?: number;
  readonly headerRemaining?: string;
}

const makeStubs = ({
  credential = CREDENTIAL,
  budget = 4000,
  headerRemaining = "4000",
}: MakeStubsOptions = {}) => {
  const sent: Array<string> = [];
  const retractMemories = vi.fn(({ memoryIds }: { readonly memoryIds: ReadonlyArray<string> }) =>
    Effect.succeed({ retracted: [...memoryIds], touchedScopes: [] }),
  );
  const scheduleMemoriesSync = vi.fn((_memoryIds: ReadonlyArray<string>) => Effect.void);
  const sandboxCredential = vi.fn(() => Effect.succeed(credential));
  const expire = vi.fn(() => Effect.succeed(true));

  return {
    layer: Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
          sent.push(new URL(request.url).pathname);

          return Effect.succeed(
            HttpClientResponse.fromWeb(request, githubReply(request, { budget, headerRemaining })),
          );
        }),
      ),
      KeyValueStore.layerMemory,
      Layer.succeed(RedisClientService, { expire } as never),
      Layer.succeed(GithubCoding, { sandboxCredential } as never),
      Layer.succeed(AgentMemory, { retractMemories } as never),
      Layer.succeed(SearchSyncScheduler, { scheduleMemoriesSync } as never),
      MemorySchedulingNoop,
    ),
    expire,
    retractMemories,
    sandboxCredential,
    scheduleMemoriesSync,
    sent,
  };
};

interface ProcessRequestOptions {
  readonly id: string;
  readonly parameters?: JsonObject;
  readonly scope?: BackfillScope;
}

const processRequest = ({
  id,
  parameters = { dryRun: false },
  scope = EVERYWHERE,
}: ProcessRequestOptions): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters,
  target: { kind: "pull_request", id, workspaceIds: [], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const discover = (scope: BackfillScope) =>
  GithubMachineMemoriesBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const cachePullRequest12 = (listedAt = CUTOFF.getTime()) =>
  Effect.flatMap(KeyValueStore.KeyValueStore, (kv) =>
    kv.set(PULL_REQUEST_12_CACHE_KEY, JSON.stringify({ ...PULL_REQUEST_12_AUTHORS, listedAt })),
  );

const NO_IMPORTS = { import_machine: 0, import_human: 0, import_unknown: 0 };

const EMPTY_PATHS = {
  machine: 0,
  machine_deleted_named: 0,
  machine_deleted_redescribed: 0,
  deleted_unknown: 0,
  unknown: 0,
  human: 0,
  ...NO_IMPORTS,
};

const PULL_REQUEST_12_PATHS = {
  machine: 6,
  machine_deleted_named: 2,
  machine_deleted_redescribed: 1,
  deleted_unknown: 3,
  unknown: 0,
  human: 4,
  ...NO_IMPORTS,
};

const PULL_REQUEST_17_PATHS = {
  ...EMPTY_PATHS,
  machine: 1,
  unknown: 2,
  human: 3,
  import_machine: 2,
  import_human: 2,
  import_unknown: 2,
};

describe("GithubMachineMemoriesBackfill", () => {
  it("publishes a dry run default that never retracts", () => {
    expect(GithubMachineMemoriesBackfill.metadata.parameterSchema).toMatchObject({
      properties: {
        dryRun: { type: "boolean", default: true, description: expect.any(String) },
      },
    });
  });

  it.effect(
    "discovers pull requests with comment or review memories, inside the scope",
    () => {
      const stubs = makeStubs();

      return Effect.gen(function* () {
        yield* seedFixture;

        const everywhere = yield* discover(EVERYWHERE);
        const globex = yield* discover({ kind: "workspaces", workspaceIds: ["globex"] });

        expect(Array.map(everywhere.items, ({ id }) => id)).toEqual([
          "acme-pr-12",
          "acme-pr-14",
          "acme-pr-15",
          "acme-pr-16",
          "acme-pr-17",
          "globex-pr-7",
        ]);
        expect(everywhere.nextCursor).toBeNull();
        expect(globex.items).toEqual([
          { kind: "pull_request", id: "globex-pr-7", workspaceIds: ["globex"], attributes: {} },
        ]);
        expect(stubs.sent).toEqual([]);
      }).pipe(Effect.provide(stubs.layer));
    },
    { timeout: 120_000 },
  );

  it.effect(
    "classifies sources from three listings per pull request and retracts the machine-written ones",
    () => {
      const stubs = makeStubs();

      return Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* GithubMachineMemoriesBackfill.process(
          processRequest({ id: "acme-pr-12" }),
        );

        expect(result).toEqual({
          status: "succeeded",
          metrics: {
            scanned: 19,
            ineligible: 3,
            retractable: 9,
            retracted: 9,
            kept: 10,
            memberShortCircuited: 0,
            requests: 4,
            pullRequestsCached: 0,
            pullRequestsListed: 1,
            pullRequestsFetched: 1,
            cachedPullRequest: 0,
            ...PULL_REQUEST_12_PATHS,
            "bot:github-actions[bot]": 2,
            "bot:graphite-app": 1,
            "bot:sentry[bot]": 1,
          },
        });
        expect(stubs.retractMemories).toHaveBeenCalledTimes(1);
        expect(stubs.retractMemories).toHaveBeenCalledWith({
          organizationId: "acme",
          memoryIds: RETRACTABLE,
        });
        expect(
          stubs.scheduleMemoriesSync.mock.calls.flatMap(([memoryIds]) => memoryIds),
        ).toHaveLength(RETRACTABLE.length);
        expect(stubs.sent).toEqual([
          "/rate_limit",
          ...LISTING_REQUESTS,
          "/repos/acme/app/pulls/12",
        ]);
        expect(stubs.sandboxCredential).toHaveBeenCalledWith({ orgId: "acme", repositoryIds: [] });
        expect(stubs.expire).toHaveBeenCalledWith(
          `reintersect::{key-value-store}::${PULL_REQUEST_12_CACHE_KEY}`,
          Duration.days(14),
        );
      }).pipe(Effect.provide(stubs.layer));
    },
    { timeout: 120_000 },
  );

  it.effect(
    "reports the same paths on a dry run and warms the cache for the real run",
    () => {
      const stubs = makeStubs();

      return Effect.gen(function* () {
        yield* seedFixture;
        yield* TestClock.setTime(CUTOFF.getTime());

        const dry = yield* GithubMachineMemoriesBackfill.process(
          processRequest({ id: "acme-pr-12", parameters: {} }),
        );
        const real = yield* GithubMachineMemoriesBackfill.process(
          processRequest({ id: "acme-pr-12" }),
        );

        expect(dry).toMatchObject({
          status: "succeeded",
          metrics: { retractable: 9, retracted: 0, requests: 4, ...PULL_REQUEST_12_PATHS },
        });
        expect(real).toMatchObject({
          status: "succeeded",
          metrics: {
            retractable: 9,
            retracted: 9,
            requests: 1,
            cachedPullRequest: 1,
            ...PULL_REQUEST_12_PATHS,
          },
        });
        expect(stubs.retractMemories).toHaveBeenCalledTimes(1);
        expect(stubs.sent).toEqual([
          "/rate_limit",
          ...LISTING_REQUESTS,
          "/repos/acme/app/pulls/12",
          "/rate_limit",
          "/repos/acme/app/pulls/12",
        ]);
      }).pipe(Effect.provide(stubs.layer));
    },
    { timeout: 120_000 },
  );

  it.effect(
    "makes no listing request on a cache hit",
    () => {
      const stubs = makeStubs();

      return Effect.gen(function* () {
        yield* seedFixture;
        yield* cachePullRequest12();

        const result = yield* GithubMachineMemoriesBackfill.process(
          processRequest({ id: "acme-pr-12" }),
        );

        expect(result).toMatchObject({
          status: "succeeded",
          metrics: { retracted: 9, requests: 1, cachedPullRequest: 1, ...PULL_REQUEST_12_PATHS },
        });
        expect(stubs.sent).toEqual(["/rate_limit", "/repos/acme/app/pulls/12"]);
      }).pipe(Effect.provide(stubs.layer));
    },
    { timeout: 120_000 },
  );

  it.effect(
    "lists again when the cache predates a memory whose source it doesn't hold",
    () => {
      const stubs = makeStubs();

      return Effect.gen(function* () {
        yield* seedFixture;
        yield* cachePullRequest12(BEFORE.getTime() - 1);

        const result = yield* GithubMachineMemoriesBackfill.process(
          processRequest({ id: "acme-pr-12" }),
        );

        expect(result).toMatchObject({
          status: "succeeded",
          metrics: { requests: 4, cachedPullRequest: 0, ...PULL_REQUEST_12_PATHS },
        });
        expect(stubs.sent).toEqual([
          "/rate_limit",
          ...LISTING_REQUESTS,
          "/repos/acme/app/pulls/12",
        ]);
      }).pipe(Effect.provide(stubs.layer));
    },
    { timeout: 120_000 },
  );

  it.effect(
    "keeps every source of a pull request whose listing is not found",
    () => {
      const stubs = makeStubs();

      return Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* GithubMachineMemoriesBackfill.process(
          processRequest({ id: "acme-pr-14" }),
        );

        expect(result).toEqual({
          status: "succeeded",
          metrics: {
            scanned: 1,
            ineligible: 0,
            retractable: 0,
            retracted: 0,
            kept: 1,
            memberShortCircuited: 0,
            requests: 1,
            pullRequestsCached: 0,
            pullRequestsListed: 1,
            pullRequestsFetched: 0,
            cachedPullRequest: 0,
            ...EMPTY_PATHS,
            unknown: 1,
          },
        });
        expect(stubs.retractMemories).not.toHaveBeenCalled();
        expect(stubs.sent).toEqual(["/rate_limit", "/repos/acme/app/issues/14/comments"]);
        expect(stubs.expire).not.toHaveBeenCalled();
      }).pipe(Effect.provide(stubs.layer));
    },
    { timeout: 120_000 },
  );

  it.effect(
    "treats a source beyond the listing's page bound as unknown",
    () => {
      const stubs = makeStubs();

      return Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* GithubMachineMemoriesBackfill.process(
          processRequest({ id: "acme-pr-15" }),
        );

        expect(result).toMatchObject({
          status: "succeeded",
          metrics: { retracted: 0, kept: 1, requests: 12, ...EMPTY_PATHS, unknown: 1 },
        });
        expect(
          Array.filter(stubs.sent, (path) => path === "/repos/acme/app/issues/15/comments"),
        ).toHaveLength(10);
      }).pipe(Effect.provide(stubs.layer));
    },
    { timeout: 120_000 },
  );

  it.effect(
    "resolves a member's review without any GitHub request",
    () => {
      const stubs = makeStubs();

      return Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* GithubMachineMemoriesBackfill.process(
          processRequest({ id: "acme-pr-16" }),
        );

        expect(result).toMatchObject({
          status: "succeeded",
          metrics: {
            retracted: 0,
            memberShortCircuited: 1,
            requests: 0,
            ...EMPTY_PATHS,
            human: 1,
          },
        });
        expect(stubs.sent).toEqual([]);
        expect(stubs.sandboxCredential).not.toHaveBeenCalled();
      }).pipe(Effect.provide(stubs.layer));
    },
    { timeout: 120_000 },
  );

  it.effect(
    "fails the record before any listing when the GitHub budget is under the floor",
    () => {
      const stubs = makeStubs({ budget: 999 });

      return Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* Effect.exit(
          GithubMachineMemoriesBackfill.process(processRequest({ id: "acme-pr-12" })),
        );

        expect(result).toEqual(
          Exit.fail(new BackfillItemFailed({ code: "github_budget_reserved" })),
        );
        expect(stubs.sent).toEqual(["/rate_limit"]);
        expect(stubs.retractMemories).not.toHaveBeenCalled();
      }).pipe(Effect.provide(stubs.layer));
    },
    { timeout: 120_000 },
  );

  it.effect(
    "stops the record when a listing reports the budget under the floor",
    () => {
      const stubs = makeStubs({ headerRemaining: "999" });

      return Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* Effect.exit(
          GithubMachineMemoriesBackfill.process(processRequest({ id: "acme-pr-12" })),
        );

        expect(result).toEqual(
          Exit.fail(new BackfillItemFailed({ code: "github_budget_reserved" })),
        );
        expect(stubs.sent).toEqual(["/rate_limit", "/repos/acme/app/issues/12/comments"]);
        expect(stubs.retractMemories).not.toHaveBeenCalled();
      }).pipe(Effect.provide(stubs.layer));
    },
    { timeout: 120_000 },
  );

  it.effect(
    "attributes import memories by where their quote appears",
    () => {
      const stubs = makeStubs();

      return Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* GithubMachineMemoriesBackfill.process(
          processRequest({ id: "acme-pr-17" }),
        );

        expect(result).toEqual({
          status: "succeeded",
          metrics: {
            scanned: 6,
            ineligible: 0,
            retractable: 1,
            retracted: 1,
            kept: 5,
            memberShortCircuited: 0,
            requests: 4,
            pullRequestsCached: 0,
            pullRequestsListed: 1,
            pullRequestsFetched: 1,
            cachedPullRequest: 0,
            ...PULL_REQUEST_17_PATHS,
            "bot:sentry[bot]": 2,
          },
        });
        expect(stubs.retractMemories).toHaveBeenCalledWith({
          organizationId: "acme",
          memoryIds: ["m40-import-bot-review"],
        });
        expect(stubs.sent).toEqual(PULL_REQUEST_17_REQUESTS);
      }).pipe(Effect.provide(stubs.layer));
    },
    { timeout: 120_000 },
  );

  it.effect(
    "caches import verdicts on a dry run so the real run lists nothing",
    () => {
      const stubs = makeStubs();

      return Effect.gen(function* () {
        yield* seedFixture;
        yield* TestClock.setTime(CUTOFF.getTime());

        const dry = yield* GithubMachineMemoriesBackfill.process(
          processRequest({ id: "acme-pr-17", parameters: {} }),
        );
        const real = yield* GithubMachineMemoriesBackfill.process(
          processRequest({ id: "acme-pr-17" }),
        );

        expect(dry).toMatchObject({
          status: "succeeded",
          metrics: { retractable: 1, retracted: 0, requests: 4, ...PULL_REQUEST_17_PATHS },
        });
        expect(real).toMatchObject({
          status: "succeeded",
          metrics: {
            retractable: 1,
            retracted: 1,
            requests: 0,
            cachedPullRequest: 1,
            ...PULL_REQUEST_17_PATHS,
          },
        });
        expect(stubs.retractMemories).toHaveBeenCalledTimes(1);
        expect(stubs.retractMemories).toHaveBeenCalledWith({
          organizationId: "acme",
          memoryIds: ["m40-import-bot-review"],
        });
        expect(stubs.sent).toEqual(PULL_REQUEST_17_REQUESTS);
      }).pipe(Effect.provide(stubs.layer));
    },
    { timeout: 120_000 },
  );

  it.effect(
    "keeps everything when the workspace has no GitHub credential",
    () => {
      const stubs = makeStubs({ credential: Option.none() });

      return Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* GithubMachineMemoriesBackfill.process(
          processRequest({ id: "acme-pr-12" }),
        );

        expect(result).toEqual({ status: "skipped", reason: "github_unavailable" });
        expect(stubs.retractMemories).not.toHaveBeenCalled();
        expect(stubs.sent).toEqual([]);
      }).pipe(Effect.provide(stubs.layer));
    },
    { timeout: 120_000 },
  );

  it.effect(
    "skips a pull request outside the run's scope",
    () => {
      const stubs = makeStubs();

      return Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* GithubMachineMemoriesBackfill.process(
          processRequest({
            id: "acme-pr-12",
            scope: { kind: "workspaces", workspaceIds: ["globex"] },
          }),
        );

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(stubs.retractMemories).not.toHaveBeenCalled();
      }).pipe(Effect.provide(stubs.layer));
    },
    { timeout: 120_000 },
  );
});
