import type { SlackMemoryUnit } from "#chatImport/memoryPlan";
import { describe, expect, it } from "@effect/vitest";
import {
  AgentMemory,
  decodeMemoryExtraction,
  MemoryExtractionWireSchema,
  MemoryRepositoryAccessAllowAll,
  projectMemorySource,
  scopeKey,
} from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  createAllDbsLayer,
  emptyContent,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option, Schema } from "effect";
import { vi } from "vitest";
import { planChatImportMemory } from "#chatImport/memoryPlan";
import {
  buildChatArchiveMemorySource,
  chatWindowRef,
  SlackMemoryCircleRemovedError,
} from "#memory/chatArchiveSource";
import { MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";
import { makeCirclePublic } from "#stories/regate/testFixtures";
import {
  SLACK_MEMORY_IMPORT_ID,
  SLACK_MEMORY_POST_ID,
  seedSlackMemoryArchive,
  seedSlackMemoryChannels,
} from "#testFixtures/chatArchiveMemory";

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer)),
);

const PROMOTED_PARENT_TS = `${new Date("2026-09-10T10:00:00.000Z").getTime() / 1000}.000100`;

interface SeedChannelDayOptions {
  readonly channel: string;
  readonly day: string;
  readonly texts: ReadonlyArray<string>;
}

const seedChannelDay = ({ channel, day, texts }: SeedChannelDayOptions) =>
  Effect.flatMap(PrismaService, (db) => {
    const dayStart = new Date(`${day}T00:00:00.000Z`).getTime();

    return db.chatArchiveMessage.createMany({
      data: texts.map((plainText, n) => ({
        id: `${channel}_${n}`,
        organizationId: REINTERSECT_ORG_ID,
        importId: SLACK_MEMORY_IMPORT_ID,
        teamId: BRUNO_TEAM_ID,
        sourceChannelId: channel,
        provider: "slack" as const,
        sourceChannelName: channel.toLowerCase(),
        sourceMessageId: `${dayStart / 1000 + n}.000100`,
        kind: "message" as const,
        authorId: "memory-person-bruno",
        plainText,
        createdAt: new Date(dayStart + n * 1000),
      })),
    });
  });

const DAY_MS = 24 * 60 * 60 * 1000;

const wholeDay = (day: string) => {
  const start = Date.parse(`${day}T00:00:00.000Z`);

  return { day, part: 0, from: { at: start, id: "" }, through: { at: start + DAY_MS, id: "" } };
};

interface BuildWindowOptions {
  readonly day: string;
  readonly sourceChannelId: string;
}

const buildWindow = ({ day, sourceChannelId }: BuildWindowOptions) =>
  buildChatArchiveMemorySource({
    currentDate: "2026-09-27",
    importId: SLACK_MEMORY_IMPORT_ID,
    organizationId: REINTERSECT_ORG_ID,
    provider: "slack",
    window: { ...wholeDay(day), sourceChannelId, privateSource: false, teamId: BRUNO_TEAM_ID },
  });

const windowPrivacy = (units: ReadonlyArray<SlackMemoryUnit>) =>
  Array.filterMap(units, (unit) =>
    unit.kind === "window"
      ? Option.some([unit.window.sourceChannelId, unit.window.privateSource] as const)
      : Option.none(),
  );

const privateWindowFacts = (scopes: ReadonlyArray<Record<string, unknown>>) =>
  Schema.decodeUnknownSync(MemoryExtractionWireSchema)({
    memories: Array.map(scopes, (scope) => ({
      text: "The staging database moves to the new cluster on Friday 11 September 2026.",
      kind: "work_state",
      salience: "detail",
      scope,
      aboutMember: null,
      validUntil: null,
      dueOn: null,
      tag: null,
      operation: "add",
      supersedes: null,
      sources: [{ messageHandle: "s1", quote: null }],
      entities: [],
      relations: [],
    })),
    clarifications: [],
  });

const buildWindowWithPrivacy = (privateSource: boolean) =>
  buildChatArchiveMemorySource({
    currentDate: "2026-09-27",
    importId: SLACK_MEMORY_IMPORT_ID,
    organizationId: REINTERSECT_ORG_ID,
    provider: "slack",
    window: {
      ...wholeDay("2026-09-10"),
      privateSource,
      sourceChannelId: "C_OPS",
      teamId: BRUNO_TEAM_ID,
    },
  });

const HUGE_NOTE_PREFIX = 8;

const hugeNote = (n: number) =>
  `Huge ${String(n).padStart(2, "0")} ${"the rota stays the same this week ".repeat(160)}`;

const longNote = (n: number) =>
  `Note ${String(n).padStart(4, "0")} ${"the rota stays the same this week ".repeat(20)}`.slice(
    0,
    600,
  );

describe("planChatImportMemory", () => {
  it.effect("plans promoted posts and every channel day, however quiet, newest first", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;

      const plan = yield* planChatImportMemory(SLACK_MEMORY_IMPORT_ID);

      expect(Array.map(plan.units, ({ key }) => key)).toEqual([
        `${BRUNO_TEAM_ID}:C_RANDOM:2026-09-12`,
        `${BRUNO_TEAM_ID}:C_OPS:2026-09-11`,
        SLACK_MEMORY_POST_ID,
        `${BRUNO_TEAM_ID}:C_OPS:2026-09-10`,
      ]);
      expect(plan).toMatchObject({ capped: false, posts: 1, windows: 3 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks each window with the privacy of its source channel", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;
      yield* seedSlackMemoryChannels(["C_OPS"]);

      const plan = yield* planChatImportMemory(SLACK_MEMORY_IMPORT_ID);

      expect(windowPrivacy(plan.units)).toStrictEqual([
        ["C_RANDOM", false],
        ["C_OPS", true],
        ["C_OPS", true],
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("treats a window whose channel has no import record as private", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;

      const plan = yield* planChatImportMemory(SLACK_MEMORY_IMPORT_ID);

      expect(windowPrivacy(plan.units)).toStrictEqual([
        ["C_RANDOM", true],
        ["C_OPS", true],
        ["C_OPS", true],
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reads the current channel privacy when a retry or a reimport plans again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedSlackMemoryArchive;
      yield* seedSlackMemoryChannels([]);

      const first = yield* planChatImportMemory(SLACK_MEMORY_IMPORT_ID);

      yield* db.chatImportChannel.update({
        where: {
          importId_sourceChannelId: { importId: SLACK_MEMORY_IMPORT_ID, sourceChannelId: "C_OPS" },
        },
        data: { isPrivate: true },
      });
      yield* db.chatImport.update({
        where: { id: SLACK_MEMORY_IMPORT_ID },
        data: { memoryStatus: "running", memoryUnitsDone: 1 },
      });

      const retried = yield* planChatImportMemory(SLACK_MEMORY_IMPORT_ID);

      expect(Array.map(retried.units, ({ key }) => key)).toStrictEqual(
        Array.map(first.units, ({ key }) => key),
      );
      expect(windowPrivacy(first.units)).toStrictEqual([
        ["C_RANDOM", false],
        ["C_OPS", false],
        ["C_OPS", false],
      ]);
      expect(windowPrivacy(retried.units)).toStrictEqual([
        ["C_RANDOM", false],
        ["C_OPS", true],
        ["C_OPS", true],
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("buildChatArchiveMemorySource", () => {
  it.effect("renders one channel day without bots, promoted threads or older context", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;
      yield* makeCirclePublic(BRUNO_TEAM_ID);

      const built = yield* buildChatArchiveMemorySource({
        currentDate: "2026-09-27",
        importId: SLACK_MEMORY_IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        provider: "slack",
        window: {
          ...wholeDay("2026-09-10"),
          privateSource: false,
          sourceChannelId: "C_OPS",
          teamId: BRUNO_TEAM_ID,
        },
      });
      const { source } = built;

      expect(source.mode).toStrictEqual({
        personalExtraction: false,
        sourceKind: "circle_conversation",
        privateSource: false,
      });
      expect(Array.map(source.newMessages, ({ from, text }) => ({ from, text }))).toEqual([
        {
          from: null,
          text: "Author: Kai\n\nThe staging database moves to the new cluster on Friday.",
        },
        { from: "m1", text: "Then I will freeze migrations from Thursday night." },
        { from: null, text: "Author: Kai\n\nWorks for me." },
      ]);
      expect(source.newMessages[0]?.observedOn).toBe("2026-09-10T10:00:00+01:00");
      expect(source.circles).toMatchObject([{ handle: "c1", isPrimary: true }]);
      expect(source.identities.circleIds).toEqual([{ handle: "c1", teamId: BRUNO_TEAM_ID }]);
      expect(source.identities.messageIds[0]).toMatchObject({
        kind: "connector",
        externalRef: "slack:C_OPS:2026-09-10",
        eventId: "sam_ops_1",
        authorMemberId: null,
        externalUrl: expect.stringMatching(/\/circles\/[^/]+\/slack$/),
      });
      expect(built.truncated).toBe(false);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a private window's workspace fact in its circle and refuses other circles", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;

      const { source } = yield* buildWindowWithPrivacy(true);
      const { identities, registry } = projectMemorySource(source);
      const decoded = decodeMemoryExtraction({
        wire: privateWindowFacts([
          { kind: "workspace" },
          { kind: "circle", circleHandle: "c2" },
          { kind: "circle", circleHandle: "c1" },
        ]),
        source,
        registry,
        identities,
        mode: source.mode,
        now: new Date("2026-09-27T09:00:00.000Z"),
      });

      expect(source.mode.privateSource).toBe(true);
      expect(Array.map(decoded.issues, ({ code, path }) => [code, path])).toStrictEqual([
        ["private_source_rescoped", ["memories", 0, "scope"]],
        ["unknown_circle_handle", ["memories", 1, "circleHandle"]],
        ["duplicate_in_batch", ["memories", 2, "text"]],
      ]);
      expect(Array.map(decoded.operations, ({ memory }) => memory.scope)).toStrictEqual([
        { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: BRUNO_TEAM_ID },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a window in a private circle to that circle, whatever its channel was", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;

      const { source } = yield* buildWindowWithPrivacy(false);
      const { identities, registry } = projectMemorySource(source);
      const decoded = decodeMemoryExtraction({
        wire: privateWindowFacts([{ kind: "workspace" }, { kind: "circle", circleHandle: "c1" }]),
        source,
        registry,
        identities,
        mode: source.mode,
        now: new Date("2026-09-27T09:00:00.000Z"),
      });

      expect(source.mode.privateSource).toBe(true);
      expect(source.workspace.profile).toBeNull();
      expect(decoded.repairable).toBe(false);
      expect(Array.map(decoded.issues, ({ code, path }) => [code, path])).toStrictEqual([
        ["private_source_rescoped", ["memories", 0, "scope"]],
        ["duplicate_in_batch", ["memories", 1, "text"]],
      ]);
      expect(Array.map(decoded.operations, ({ memory }) => memory.scope)).toStrictEqual([
        { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: BRUNO_TEAM_ID },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps what a private window yields out of reach of members outside its circle", () =>
    Effect.gen(function* () {
      const agentMemory = yield* AgentMemory;

      yield* seedSlackMemoryArchive;

      const { source } = yield* buildWindowWithPrivacy(true);
      const { identities, registry } = projectMemorySource(source);
      const decoded = decodeMemoryExtraction({
        wire: privateWindowFacts([{ kind: "workspace" }, { kind: "circle", circleHandle: "c1" }]),
        source,
        registry,
        identities,
        mode: source.mode,
        now: new Date("2026-09-27T09:00:00.000Z"),
      });
      const outsider = yield* agentMemory.access.allowedScopesForMember({
        subject: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
      });
      const insider = yield* agentMemory.access.allowedScopesForMember({
        subject: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
      });
      const written = Array.map(decoded.operations, ({ memory }) => scopeKey(memory.scope));

      expect(written).toHaveLength(1);
      expect(Array.intersection(written, Array.map(outsider, scopeKey))).toStrictEqual([]);
      expect(Array.intersection(written, Array.map(insider, scopeKey))).toStrictEqual(written);
    }).pipe(Effect.provide(Layer.merge(testLayer, MemoryRepositoryAccessAllowAll))),
  );

  it.effect("points a Discord window at the Discord archive", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;

      const { source } = yield* buildChatArchiveMemorySource({
        currentDate: "2026-09-27",
        importId: SLACK_MEMORY_IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        provider: "discord",
        window: {
          ...wholeDay("2026-09-10"),
          privateSource: false,
          sourceChannelId: "C_OPS",
          teamId: BRUNO_TEAM_ID,
        },
      });

      expect(source.identities.messageIds[0]).toMatchObject({
        externalRef: "discord:C_OPS:2026-09-10",
        externalUrl: expect.stringMatching(/\/circles\/[^/]+\/discord$/),
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("looks up promoted thread parents only for the window's channel and threads", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedSlackMemoryArchive;

      const findMany = vi.spyOn(db.chatArchiveMessage, "findMany");

      yield* buildWindow({ day: "2026-09-10", sourceChannelId: "C_OPS" });

      expect(
        findMany.mock.calls.filter(([args]) => args.where?.createdAt === undefined),
      ).toStrictEqual([
        [
          {
            where: {
              importId: SLACK_MEMORY_IMPORT_ID,
              sourceChannelId: "C_OPS",
              kind: "threadParent",
              postId: { not: null },
              OR: [
                { sourceThreadId: { in: [PROMOTED_PARENT_TS] } },
                { sourceThreadId: null, sourceMessageId: { in: [PROMOTED_PARENT_TS] } },
              ],
            },
            select: { sourceMessageId: true, sourceThreadId: true },
          },
        ],
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("drops replies of a promoted thread whose starter is not the thread id", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedSlackMemoryArchive;
      yield* db.teamMessageBoardPost.create({
        data: {
          id: "memory-forum-post",
          authorId: BRUNO_MEMBER_ID,
          content: emptyContent,
          teamId: BRUNO_TEAM_ID,
          title: emptyContent,
        },
      });
      yield* db.chatArchiveMessage.createMany({
        data: Array.map(
          [
            {
              id: "forum_parent",
              sourceMessageId: "S_STARTER",
              kind: "threadParent" as const,
              plainText: "Which region should the new cluster run in?",
              postId: "memory-forum-post",
              promotedAt: new Date("2026-09-14T09:00:00.000Z"),
              createdAt: new Date("2026-09-14T09:00:00.000Z"),
            },
            {
              id: "forum_reply",
              sourceMessageId: "S_REPLY",
              kind: "threadReply" as const,
              plainText: "Frankfurt, it is closest to the customers.",
              createdAt: new Date("2026-09-14T09:05:00.000Z"),
            },
            {
              id: "forum_message",
              sourceMessageId: "S_MESSAGE",
              kind: "message" as const,
              plainText: "Standup moves to ten tomorrow.",
              createdAt: new Date("2026-09-14T09:10:00.000Z"),
            },
          ],
          (row) => ({
            ...row,
            organizationId: REINTERSECT_ORG_ID,
            importId: SLACK_MEMORY_IMPORT_ID,
            teamId: BRUNO_TEAM_ID,
            sourceChannelId: "C_FORUM",
            provider: "slack" as const,
            sourceChannelName: "forum",
            sourceThreadId: row.kind === "message" ? null : "T_FORUM",
            authorId: "memory-person-bruno",
          }),
        ),
      });

      const { source } = yield* buildWindow({ day: "2026-09-14", sourceChannelId: "C_FORUM" });

      expect(Array.map(source.newMessages, ({ text }) => text)).toEqual([
        "Standup moves to ten tomorrow.",
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("pages through a busy channel day and keeps every message in order", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedSlackMemoryArchive;
      yield* seedChannelDay({
        channel: "C_BUSY",
        day: "2026-09-14",
        texts: Array.makeBy(600, (n) => `Rota check ${n}.`),
      });

      const findMany = vi.spyOn(db.chatArchiveMessage, "findMany");
      const built = yield* buildWindow({ day: "2026-09-14", sourceChannelId: "C_BUSY" });
      const windowLoads = findMany.mock.calls.filter(
        ([args]) => args.where?.createdAt !== undefined,
      );

      expect(windowLoads.length).toBeGreaterThan(1);
      expect(Array.map(built.source.newMessages, ({ text }) => text)).toStrictEqual(
        Array.makeBy(600, (n) => `Rota check ${n}.`),
      );
      expect(built.truncated).toBe(false);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stops loading a channel day once the window budget is spent", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedSlackMemoryArchive;
      yield* seedChannelDay({
        channel: "C_LOUD",
        day: "2026-09-15",
        texts: Array.makeBy(1000, longNote),
      });

      const findMany = vi.spyOn(db.chatArchiveMessage, "findMany");
      const built = yield* buildWindow({ day: "2026-09-15", sourceChannelId: "C_LOUD" });
      const requestedRows = Array.reduce(
        findMany.mock.calls.filter(([args]) => args.where?.createdAt !== undefined),
        0,
        (total, [args]) => total + (args.take ?? Number.POSITIVE_INFINITY),
      );

      expect(requestedRows).toBeLessThan(1000);
      expect(built.truncated).toBe(true);
      expect(built.windowChars).toBe(MEMORY_WINDOW_MAX_CHARS);
      expect(Array.map(built.source.newMessages, ({ text }) => text)).toStrictEqual(
        Array.makeBy(MEMORY_WINDOW_MAX_CHARS / 600, longNote),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reads a planned busy day part by part, every message once and none truncated", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;
      yield* seedChannelDay({
        channel: "C_HUGE",
        day: "2026-09-16",
        texts: Array.makeBy(30, hugeNote),
      });

      const plan = yield* planChatImportMemory(SLACK_MEMORY_IMPORT_ID);
      const parts = Array.filterMap(plan.units, (unit) =>
        unit.kind === "window" && unit.window.sourceChannelId === "C_HUGE"
          ? Option.some(unit.window)
          : Option.none(),
      );
      const built = yield* Effect.forEach(Array.reverse(parts), (window) =>
        buildChatArchiveMemorySource({
          currentDate: "2026-09-27",
          importId: SLACK_MEMORY_IMPORT_ID,
          organizationId: REINTERSECT_ORG_ID,
          provider: "slack",
          window,
        }),
      );
      const texts = Array.flatMap(built, ({ source }) =>
        Array.map(source.newMessages, ({ text }) => text.slice(0, HUGE_NOTE_PREFIX)),
      );

      expect(Array.map(parts, ({ part }) => part)).toEqual([2, 1, 0]);
      expect(Array.map(built, ({ truncated }) => truncated)).toEqual([false, false, false]);
      expect(texts).toEqual(Array.makeBy(30, (n) => hugeNote(n).slice(0, HUGE_NOTE_PREFIX)));
      expect(built[1]?.source.identities.messageIds[0]).toMatchObject({
        externalRef: "slack:C_HUGE:2026-09-16:1",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it("keeps the day's reference for its first part and numbers the later parts", () => {
    const window = {
      ...wholeDay("2026-09-10"),
      privateSource: false,
      sourceChannelId: "C_OPS",
      teamId: BRUNO_TEAM_ID,
    };

    expect(chatWindowRef({ provider: "slack", window })).toBe("slack:C_OPS:2026-09-10");
    expect(chatWindowRef({ provider: "discord", window: { ...window, part: 2 } })).toBe(
      "discord:C_OPS:2026-09-10:2",
    );
  });

  it.effect("fails with a typed error when the window's circle no longer exists", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;

      const exit = yield* buildChatArchiveMemorySource({
        currentDate: "2026-09-27",
        importId: SLACK_MEMORY_IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        provider: "slack",
        window: {
          ...wholeDay("2026-09-10"),
          privateSource: false,
          sourceChannelId: "C_OPS",
          teamId: "team-removed",
        },
      }).pipe(Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(
          new SlackMemoryCircleRemovedError({
            message: "The circle this chat window was imported into no longer exists.",
            teamId: "team-removed",
          }),
        ),
      );
    }).pipe(Effect.provide(testLayer)),
  );
});
