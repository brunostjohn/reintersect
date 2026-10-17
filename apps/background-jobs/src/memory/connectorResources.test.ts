import type { ConnectorMemoryEvent } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { getConversationPermalink } from "@reintersect/effect/schema";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  emptyContent,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Duration, Effect, Layer, Option, Schema, TestClock } from "effect";
import {
  connectorResourceState,
  removeConnectorResource,
  syncConnectorResources,
} from "#memory/connectorResources";
import { ConnectorSchedulerLive } from "#memory/connectorScheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import {
  linearIssueEvent as createdIssue,
  linearIssueDetails,
  githubPullRequestEvent as mergedPullRequest,
} from "#testFixtures/connectorEvents";

const ORIGIN = "https://app.reintersect.com";
const POST_ID = "connector-resources-post";
const MIRROR_POST_ID = "connector-resources-mirror-post";
const PULL_REQUEST_REF = "github:pr:reintersect/reintersect#12";
const PULL_REQUEST_URL = "https://github.com/reintersect/reintersect/pull/12";
const ISSUE_REF = "linear:issue:ABC-123";

const conversationLink = (postId: string) =>
  getConversationPermalink({ origin: ORIGIN, postId, teamSlug: "all-hands" });

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  ConnectorSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
);

const seedPost = Effect.fn("test.seedPost")(function* (id: string) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: emptyContent,
      content: emptyContent,
    },
  });
});

const seedResource = Effect.fn("test.seedResource")(function* (externalRef: string) {
  const db = yield* PrismaService;

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Github",
      externalRef,
      url: PULL_REQUEST_URL,
      title: "Pull request reintersect/reintersect#12",
      description: "The first description.",
      state: "open",
      authorLogin: "someone-else",
      authorName: "Someone Else",
      details: { _tag: "github", repositoryFullName: "reintersect/reintersect", number: 12 },
      syncedAt: new Date("2026-09-15T09:00:00.000Z"),
    },
  });
});

interface SeedBindingOptions {
  readonly boundBy: "post" | "tool" | "write_back" | "dismissed";
  readonly externalRef: string;
  readonly postId: string;
}

const seedBinding = Effect.fn("test.seedBinding")(function* (options: SeedBindingOptions) {
  const db = yield* PrismaService;

  yield* db.postResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId: options.postId,
      provider: "Github",
      externalRef: options.externalRef,
      boundBy: options.boundBy,
    },
  });
});

const resourceRows = Effect.fn("test.resourceRows")(function* () {
  const db = yield* PrismaService;

  return yield* db.connectorResource.findMany({
    select: {
      authorLogin: true,
      authorName: true,
      description: true,
      details: true,
      externalRef: true,
      organizationId: true,
      provider: true,
      state: true,
      syncedAt: true,
      title: true,
      url: true,
    },
    orderBy: { externalRef: "asc" },
  });
});

const VersionRows = Schema.Tuple(Schema.Struct({ version: Schema.String }));

const rowVersion = Effect.fn("test.rowVersion")(function* (externalRef: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT xmin::text AS "version" FROM "ConnectorResource" WHERE "externalRef" = ${externalRef}`,
  );

  return Schema.decodeUnknownSync(VersionRows)(rows)[0].version;
});

const bindingRows = Effect.fn("test.bindingRows")(function* () {
  const db = yield* PrismaService;

  return yield* db.postResource.findMany({
    select: { boundBy: true, externalRef: true, postId: true, provider: true },
    orderBy: [{ externalRef: "asc" }, { boundBy: "asc" }],
  });
});

describe("connectorResourceState", () => {
  const state = (event: ConnectorMemoryEvent) => Option.getOrNull(connectorResourceState(event));

  it("maps every connector action onto the state its resource shows", () => {
    expect(state({ ...mergedPullRequest, action: "opened" })).toBe("open");
    expect(state(mergedPullRequest)).toBe("merged");
    expect(state({ ...mergedPullRequest, action: "closed" })).toBe("closed");
    expect(state({ ...mergedPullRequest, action: "review_submitted" })).toBeNull();
    expect(state(createdIssue)).toBeNull();
    expect(
      state({ ...createdIssue, linear: { ...linearIssueDetails, state: "In Progress" } }),
    ).toBe("In Progress");
  });
});

const sync = (event: ConnectorMemoryEvent, organizationId = REINTERSECT_ORG_ID) =>
  syncConnectorResources({ event, organizationId });

describe("syncConnectorResources", () => {
  it.effect("writes everything a pull request event carries onto the record", () =>
    Effect.gen(function* () {
      yield* seedPost(POST_ID);
      yield* seedResource(PULL_REQUEST_REF);
      yield* seedBinding({ boundBy: "post", externalRef: PULL_REQUEST_REF, postId: POST_ID });

      yield* sync(mergedPullRequest);

      const [record] = yield* resourceRows();

      expect(record).toMatchObject({
        externalRef: PULL_REQUEST_REF,
        title: "Cap the memory window",
        description: "The extraction window now stops at 60000 characters.",
        state: "merged",
        authorLogin: "brunostjohn",
        authorName: null,
        details: { _tag: "github", repositoryFullName: "reintersect/reintersect", number: 12 },
      });
      expect(record?.syncedAt).not.toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("lets a comment refresh the title without touching the body or the author", () =>
    Effect.gen(function* () {
      yield* seedPost(POST_ID);
      yield* seedResource(PULL_REQUEST_REF);
      yield* seedBinding({ boundBy: "post", externalRef: PULL_REQUEST_REF, postId: POST_ID });

      yield* sync({
        ...mergedPullRequest,
        action: "commented",
        title: "Cap the window",
        body: "",
        author: { login: "fabia" },
      });

      expect((yield* resourceRows())[0]).toMatchObject({
        title: "Cap the window",
        description: "The first description.",
        state: "open",
        authorLogin: "someone-else",
        authorName: "Someone Else",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves the record unwritten while events repeat it, then renews the sync stamp", () =>
    Effect.gen(function* () {
      yield* sync(mergedPullRequest);

      const written = yield* rowVersion(PULL_REQUEST_REF);

      yield* TestClock.adjust(Duration.seconds(10));
      yield* sync(mergedPullRequest);
      yield* sync({ ...mergedPullRequest, action: "commented" });

      const repeated = yield* rowVersion(PULL_REQUEST_REF);

      yield* TestClock.adjust(Duration.minutes(1));
      yield* sync(mergedPullRequest);

      expect(repeated).toBe(written);
      expect(yield* rowVersion(PULL_REQUEST_REF)).not.toBe(written);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a record for an extracted reference no conversation binds", () =>
    Effect.gen(function* () {
      yield* sync(mergedPullRequest);

      expect(yield* resourceRows()).toMatchObject([
        { externalRef: PULL_REQUEST_REF, title: "Cap the memory window", state: "merged" },
      ]);
      expect(yield* bindingRows()).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("binds a linked conversation of the organization and nothing else", () =>
    Effect.gen(function* () {
      yield* seedPost(POST_ID);
      yield* sync({
        ...mergedPullRequest,
        reintersectLinks: [
          conversationLink(POST_ID),
          conversationLink(POST_ID),
          conversationLink("connector-resources-unknown-post"),
        ],
      });

      expect(yield* resourceRows()).toMatchObject([
        {
          externalRef: PULL_REQUEST_REF,
          organizationId: REINTERSECT_ORG_ID,
          provider: "Github",
          state: "merged",
          title: "Cap the memory window",
          url: PULL_REQUEST_URL,
        },
      ]);
      expect(yield* bindingRows()).toStrictEqual([
        { boundBy: "tool", externalRef: PULL_REQUEST_REF, postId: POST_ID, provider: "Github" },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("never binds a conversation another organization owns", () =>
    Effect.gen(function* () {
      yield* seedPost(POST_ID);
      yield* sync(
        { ...createdIssue, reintersectLinks: [conversationLink(POST_ID)] },
        SANDBOX_ORG_ID,
      );

      expect(yield* resourceRows()).toMatchObject([{ organizationId: SANDBOX_ORG_ID }]);
      expect(yield* bindingRows()).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});

const DISMISSED_AT = new Date("2026-09-20T09:00:00.000Z");

const seedDismissedBinding = Effect.fn("test.seedDismissedBinding")(function* (
  boundBy: "post" | "dismissed",
) {
  const db = yield* PrismaService;

  yield* db.postResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId: POST_ID,
      provider: "Github",
      externalRef: PULL_REQUEST_REF,
      boundBy,
      dismissedAt: DISMISSED_AT,
      dismissedById: BRUNO_MEMBER_ID,
    },
  });
});

const dismissedBinding = Effect.fn("test.dismissedBinding")(function* () {
  const db = yield* PrismaService;

  return yield* db.postResource.findFirstOrThrow({
    where: { postId: POST_ID, externalRef: PULL_REQUEST_REF },
    select: { boundBy: true, dismissedAt: true, dismissedById: true },
  });
});

describe("syncConnectorResources dismissals", () => {
  it.effect("leaves a dismissed binding dismissed while the record refreshes", () =>
    Effect.gen(function* () {
      yield* seedPost(POST_ID);
      yield* seedResource(PULL_REQUEST_REF);
      yield* seedDismissedBinding("post");

      yield* sync({ ...mergedPullRequest, reintersectLinks: [conversationLink(POST_ID)] });

      expect(yield* dismissedBinding()).toStrictEqual({
        boundBy: "post",
        dismissedAt: DISMISSED_AT,
        dismissedById: BRUNO_MEMBER_ID,
      });
      expect((yield* resourceRows())[0]).toMatchObject({ title: "Cap the memory window" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("never turns the tombstone of a related resource back into a binding", () =>
    Effect.gen(function* () {
      yield* seedPost(POST_ID);
      yield* seedResource(PULL_REQUEST_REF);
      yield* seedDismissedBinding("dismissed");

      yield* sync({ ...mergedPullRequest, reintersectLinks: [conversationLink(POST_ID)] });

      expect(yield* dismissedBinding()).toMatchObject({
        boundBy: "dismissed",
        dismissedAt: DISMISSED_AT,
      });
    }).pipe(Effect.provide(testLayer)),
  );
});

const seedMemory = Effect.fn("test.seedMemory")(function* (
  memoryId: string,
  refs: ReadonlyArray<string | null>,
) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id: memoryId,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "workspace",
      scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
      kind: "knowledge",
      text: `Memory ${memoryId}`,
      contentHash: memoryId,
      provenance: {
        create: refs.map((externalRef, index) => ({
          sourceKind: "connector" as const,
          sourceKey: `${memoryId}:${index}`,
          externalRef,
          observedAt: DISMISSED_AT,
        })),
      },
    },
  });
});

describe("removeConnectorResource", () => {
  it.effect("retracts the memories the removed reference alone sourced", () =>
    Effect.gen(function* () {
      const scheduled = yield* BackgroundJobsTest;

      yield* seedResource(PULL_REQUEST_REF);
      yield* seedMemory("connector-resources-only-source", [PULL_REQUEST_REF]);
      yield* seedMemory("connector-resources-shared-source", [PULL_REQUEST_REF, ISSUE_REF]);

      yield* removeConnectorResource({
        event: {
          _tag: "connectorResourceRemoved",
          provider: "github",
          externalRef: PULL_REQUEST_REF,
          eventId: "removed",
        },
        organizationId: REINTERSECT_ORG_ID,
      });

      expect(yield* scheduled.getScheduledJobs).toStrictEqual([
        expect.objectContaining({
          jobId: "retract-memories",
          payload: {
            organizationId: REINTERSECT_ORG_ID,
            memoryIds: ["connector-resources-only-source"],
          },
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("retracts nothing when no memory names the removed reference", () =>
    Effect.gen(function* () {
      const scheduled = yield* BackgroundJobsTest;

      yield* seedResource(PULL_REQUEST_REF);
      yield* seedMemory("connector-resources-other-source", [ISSUE_REF]);

      yield* removeConnectorResource({
        event: {
          _tag: "connectorResourceRemoved",
          provider: "github",
          externalRef: PULL_REQUEST_REF,
          eventId: "removed",
        },
        organizationId: REINTERSECT_ORG_ID,
      });

      expect(yield* scheduled.getScheduledJobs).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("tombstones the record its provider removed and keeps every binding", () =>
    Effect.gen(function* () {
      yield* seedPost(POST_ID);
      yield* seedPost(MIRROR_POST_ID);
      yield* seedResource(PULL_REQUEST_REF);
      yield* seedBinding({ boundBy: "post", externalRef: PULL_REQUEST_REF, postId: POST_ID });
      yield* seedBinding({
        boundBy: "dismissed",
        externalRef: PULL_REQUEST_REF,
        postId: MIRROR_POST_ID,
      });

      yield* removeConnectorResource({
        event: {
          _tag: "connectorResourceRemoved",
          provider: "github",
          externalRef: PULL_REQUEST_REF,
          eventId: "removed",
        },
        organizationId: REINTERSECT_ORG_ID,
      });

      const db = yield* PrismaService;

      expect(
        yield* db.connectorResource.findMany({ select: { externalRef: true, goneAt: true } }),
      ).toStrictEqual([{ externalRef: PULL_REQUEST_REF, goneAt: expect.any(Date) }]);
      expect((yield* bindingRows()).map(({ externalRef }) => externalRef)).toStrictEqual([
        PULL_REQUEST_REF,
        PULL_REQUEST_REF,
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves the record another organization owns alone", () =>
    Effect.gen(function* () {
      yield* seedResource(ISSUE_REF);

      yield* removeConnectorResource({
        event: {
          _tag: "connectorResourceRemoved",
          provider: "linear",
          externalRef: ISSUE_REF,
          eventId: "removed",
        },
        organizationId: SANDBOX_ORG_ID,
      });

      expect(yield* resourceRows()).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );
});
