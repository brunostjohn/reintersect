import type { ConnectorMemoryEvent } from "@reintersect/effect/schema";
import type { ConnectorMemoryTarget } from "#memory/connectorSource";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { buildConnectorMemorySource, connectorEventMachineWritten } from "#memory/connectorSource";
import {
  githubPullRequestEvent,
  linearIssueEvent as issueEvent,
} from "#testFixtures/connectorEvents";

const CURRENT_DATE = "2026-09-17";

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer)),
);

const seedGithubConnection = Effect.fn("test.seedGithubConnection")(function* () {
  const db = yield* PrismaService;

  yield* db.integrationConnection.create({
    data: {
      id: "connector-source-github",
      memberId: BRUNO_MEMBER_ID,
      provider: "Github",
      githubProviderSpecifics: {
        create: { accessToken: "token", refreshToken: "refresh", login: "brunostjohn" },
      },
    },
  });
});

const pullRequestEvent: ConnectorMemoryEvent = {
  ...githubPullRequestEvent,
  author: { login: "brunostjohn", name: "Bruno St John" },
  comments: [
    {
      author: { login: "fabia" },
      body: "Confirmed the cap holds on the biggest circle we have.",
      createdAt: "2026-09-16T12:00:00.000Z",
    },
  ],
};

const commentEvent: ConnectorMemoryEvent = {
  ...pullRequestEvent,
  eventId: "comment:555",
  action: "commented",
};

const botComment = {
  author: { login: "graphite-app[bot]" },
  body: "This stack of pull requests is managed by Graphite.",
  createdAt: "2026-09-16T12:30:00.000Z",
  bot: true,
  botName: "graphite-app",
};

const REPOSITORY_TARGET: ConnectorMemoryTarget = {
  kind: "repository",
  repositoryId: "123456789",
  repositoryFullName: "reintersect/reintersect",
};

const build = (event: ConnectorMemoryEvent, target: ConnectorMemoryTarget) =>
  buildConnectorMemorySource({
    connectorResourceId: "connector-resource-1",
    currentDate: CURRENT_DATE,
    event,
    organizationId: REINTERSECT_ORG_ID,
    target,
  });

describe("buildConnectorMemorySource", () => {
  it.effect(
    "renders a pull request into a repository source with its comments",
    () =>
      Effect.gen(function* () {
        yield* seedGithubConnection();

        const built = yield* build(pullRequestEvent, REPOSITORY_TARGET);

        expect(built.source.mode).toStrictEqual({
          personalExtraction: false,
          sourceKind: "connector",
        });
        expect(built.source.newMessages.map(({ handle }) => handle)).toStrictEqual(["s1", "s2"]);
        expect(built.source.newMessages[0]?.text).toContain("Cap the memory window");
        expect(built.source.newMessages[0]?.from).toBe("m1");
        expect(built.source.newMessages[0]?.observedOn).toBe("2026-09-16T10:00:00.000Z");
        expect(built.source.newMessages[1]?.observedOn).toBe("2026-09-16T12:00:00.000Z");
        expect(built.source.repositories.map(({ handle }) => handle)).toStrictEqual(["r1"]);
        expect(built.source.circles).toStrictEqual([]);
        expect(Option.getOrNull(built.owner)?.memberId).toBe(BRUNO_MEMBER_ID);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the pull request description as background when a comment arrives",
    () =>
      Effect.gen(function* () {
        const built = yield* build(commentEvent, REPOSITORY_TARGET);

        expect(built.source.newMessages.map(({ context }) => context)).toStrictEqual([true, false]);
        expect(built.source.newMessages[0]?.text).toContain("Cap the memory window");
        expect(built.source.newMessages[1]?.text).toContain("Confirmed the cap holds");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "extracts the description of an opened pull request",
    () =>
      Effect.gen(function* () {
        const built = yield* build(
          { ...githubPullRequestEvent, eventId: "opened", action: "opened" },
          REPOSITORY_TARGET,
        );

        expect(built.source.newMessages.map(({ context }) => context)).toStrictEqual([false]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "extracts an imported pull request's description beside its reviews",
    () =>
      Effect.gen(function* () {
        const built = yield* build(
          { ...pullRequestEvent, eventId: "backfill:2026-09-16T13:00:00.000Z", action: "imported" },
          REPOSITORY_TARGET,
        );

        expect(built.source.newMessages.map(({ context }) => context)).toStrictEqual([
          false,
          false,
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves bot and app reviews out of an imported pull request",
    () =>
      Effect.gen(function* () {
        const built = yield* build(
          {
            ...pullRequestEvent,
            eventId: "backfill:2026-09-16T13:00:00.000Z",
            action: "imported",
            comments: [botComment, ...pullRequestEvent.comments],
          },
          REPOSITORY_TARGET,
        );

        expect(built.source.newMessages).toHaveLength(1 + pullRequestEvent.comments.length);
        expect(built.source.newMessages.some(({ text }) => text.includes(botComment.body))).toBe(
          false,
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "names an author it cannot map instead of citing a person handle",
    () =>
      Effect.gen(function* () {
        const built = yield* build(pullRequestEvent, REPOSITORY_TARGET);

        expect(built.source.newMessages[0]?.from).toBeNull();
        expect(built.source.newMessages[0]?.text.startsWith("Author: Bruno St John")).toBe(true);
        expect(built.source.newMessages[1]?.text.startsWith("Author: fabia")).toBe(true);
        expect(built.source.people).toStrictEqual([]);
        expect(Option.isNone(built.owner)).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "renders a Linear issue into the linked circle and never declares a member scope",
    () =>
      Effect.gen(function* () {
        const built = yield* build(issueEvent, {
          kind: "circle",
          teamId: ALL_HANDS_TEAM_ID,
          name: "All hands",
        });

        expect(built.source.circles.map(({ handle }) => handle)).toStrictEqual(["c1"]);
        expect(built.source.repositories).toStrictEqual([]);
        expect(built.scopes.some((scope) => scope.kind === "member")).toBe(false);
        expect(built.source.people).toStrictEqual([]);
        expect(built.source.identities.members.map(({ handle }) => handle)).toStrictEqual(
          built.source.members.map(({ handle }) => handle),
        );
        expect(built.source.identities.circleIds).toStrictEqual([
          { handle: "c1", teamId: ALL_HANDS_TEAM_ID },
        ]);
        expect(built.source.identities.messageIds[0]).toStrictEqual({
          handle: "s1",
          kind: "connector",
          authorMemberId: null,
          connectorResourceId: "connector-resource-1",
          externalRef: "linear:issue:ABC-123",
          eventId: "created",
          externalUrl: "https://linear.app/reintersect/issue/ABC-123/link-linear-teams",
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "builds a workspace-scoped source with no circle or repository handles",
    () =>
      Effect.gen(function* () {
        const built = yield* build(issueEvent, { kind: "workspace" });

        expect(built.scopes).toStrictEqual([
          { kind: "workspace", organizationId: REINTERSECT_ORG_ID },
        ]);
        expect(built.source.circles).toStrictEqual([]);
        expect(built.source.repositories).toStrictEqual([]);
        expect(built.source.identities.circleIds).toStrictEqual([]);
        expect(built.source.identities.repositoryIds).toStrictEqual([]);
        expect(built.source.newMessages.map(({ handle }) => handle)).toStrictEqual(["s1"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("connectorEventMachineWritten", () => {
  it("flags a comment event whose every comment a bot or app wrote", () => {
    expect(connectorEventMachineWritten({ ...commentEvent, comments: [botComment] })).toBe(true);
    expect(
      connectorEventMachineWritten({
        ...commentEvent,
        action: "review_submitted",
        eventId: "review:7",
        comments: [botComment, { ...botComment, botName: "sentry" }],
      }),
    ).toBe(true);
  });

  it("keeps a comment event any person wrote", () => {
    expect(connectorEventMachineWritten(commentEvent)).toBe(false);
    expect(
      connectorEventMachineWritten({
        ...commentEvent,
        comments: [botComment, ...commentEvent.comments],
      }),
    ).toBe(false);
  });

  it("keeps events that carry no comment or are not comment events", () => {
    expect(connectorEventMachineWritten({ ...commentEvent, comments: [] })).toBe(false);
    expect(
      connectorEventMachineWritten({
        ...pullRequestEvent,
        action: "imported",
        comments: [botComment],
      }),
    ).toBe(false);
  });
});
