import type { MemoryScope, MemorySubject } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PENDING_CHOICE_CONVERSATION_ID } from "@reintersect/database/agentFixtures";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { MemoryRepositoryAccessAllowAll, MemoryRepositoryAccessDegraded } from "./repositoryAccess";
import { allowedScopesForConversation } from "./scopes";

const BRUNO: MemorySubject = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const SHARED_WITH_CIRCLE_CONVERSATION_ID = "ltcvsharedcircle";
const SHARED_WITH_MEMBER_CONVERSATION_ID = "ltcvsharedactive";
const SANDBOX_REPOSITORY_ID = "904812";
const NAMED_REPOSITORY_ID = "551100";

const seededLayer = createAllDbsLayer({ seed: true });

const allowAll = Layer.merge(seededLayer, MemoryRepositoryAccessAllowAll);

const degraded = Layer.merge(seededLayer, MemoryRepositoryAccessDegraded);

const circleIds = (scopes: ReadonlyArray<MemoryScope>) =>
  scopes.filter((scope) => scope.kind === "circle").map((scope) => scope.teamId);

const repositoryIds = (scopes: ReadonlyArray<MemoryScope>) =>
  scopes.filter((scope) => scope.kind === "repository").map((scope) => scope.repositoryId);

const sharedScopes = (extraRepositoryIds?: ReadonlyArray<string>) =>
  allowedScopesForConversation({
    conversationId: SHARED_WITH_CIRCLE_CONVERSATION_ID,
    extraRepositoryIds,
    subject: BRUNO,
  });

const privateScopes = allowedScopesForConversation({
  conversationId: PENDING_CHOICE_CONVERSATION_ID,
  subject: BRUNO,
});

const seedSandboxRepository = Effect.flatMap(PrismaService, (db) =>
  db.memberAgentConversationCodingSandbox.create({
    data: {
      id: "memorysandbox0000000001",
      conversationId: SHARED_WITH_CIRCLE_CONVERSATION_ID,
      vercelSandboxName: "memory-scopes-fixture",
      lastTurnAt: new Date("2026-02-01T09:00:00.000Z"),
      expiresAt: new Date("2026-02-01T10:00:00.000Z"),
      repositories: {
        create: {
          id: "memoryrepository00000001",
          githubInstallationId: "install_1",
          githubRepositoryId: SANDBOX_REPOSITORY_ID,
          owner: "reintersect",
          name: "reintersect",
          localPath: "/repo/reintersect",
          defaultBranch: "dev",
          baseSha: "abc123",
        },
      },
    },
  }),
);

const deactivateAustin = Effect.flatMap(PrismaService, (db) =>
  db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } }),
);

const shareWithCircle = (teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.sharedCircleToMemberAgentConversation.create({
      data: {
        id: `memoryscopesshare${teamId}`,
        conversationId: SHARED_WITH_CIRCLE_CONVERSATION_ID,
        grantedById: BRUNO_MEMBER_ID,
        permission: "read",
        teamId,
      },
    }),
  );

describe("allowedScopesForConversation", () => {
  it.effect(
    "grants only the circle the conversation was shared with, never the parties' other circles",
    () =>
      Effect.gen(function* () {
        const scopes = yield* sharedScopes();

        expect(scopes).not.toHaveLength(0);
        expect(circleIds(scopes)).toEqual([FRENS_TEAM_ID]);
        expect(circleIds(scopes)).not.toContain(ALL_HANDS_TEAM_ID);
        expect(circleIds(scopes)).not.toContain(AUSTIN_TEAM_ID);
        expect(scopes).toContainEqual({ kind: "workspace", organizationId: REINTERSECT_ORG_ID });
      }).pipe(Effect.provide(allowAll)),
    { timeout: 60_000 },
  );

  it.effect(
    "holds no personal scope in a shared conversation",
    () =>
      Effect.gen(function* () {
        const scopes = yield* sharedScopes();

        expect(scopes).not.toHaveLength(0);
        expect(scopes.some((scope) => scope.kind === "member")).toBe(false);
      }).pipe(Effect.provide(allowAll)),
    { timeout: 60_000 },
  );

  it.effect(
    "holds the personal scope in a private conversation",
    () =>
      Effect.gen(function* () {
        const scopes = yield* privateScopes;

        expect(scopes).toContainEqual({
          kind: "member",
          organizationId: REINTERSECT_ORG_ID,
          memberId: BRUNO_MEMBER_ID,
        });
      }).pipe(Effect.provide(allowAll)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the shared circle alone after a party is deactivated",
    () =>
      Effect.gen(function* () {
        expect(circleIds(yield* sharedScopes())).toEqual([FRENS_TEAM_ID]);

        yield* deactivateAustin;

        expect(circleIds(yield* sharedScopes())).toEqual([FRENS_TEAM_ID]);
      }).pipe(Effect.provide(allowAll)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps only the shared circles every reader is in, never the union of the shares",
    () =>
      Effect.gen(function* () {
        yield* shareWithCircle(ALL_HANDS_TEAM_ID);

        const scopes = yield* sharedScopes();

        expect(circleIds(scopes)).toEqual([ALL_HANDS_TEAM_ID]);
        expect(circleIds(scopes)).not.toContain(FRENS_TEAM_ID);
        expect(scopes).toContainEqual({ kind: "workspace", organizationId: REINTERSECT_ORG_ID });
      }).pipe(Effect.provide(allowAll)),
    { timeout: 60_000 },
  );

  it.effect(
    "grants no circle when no shared circle holds every reader",
    () =>
      Effect.gen(function* () {
        yield* shareWithCircle(FABIA_TEAM_ID);

        const scopes = yield* sharedScopes();

        expect(circleIds(scopes)).toEqual([]);
        expect(scopes).toContainEqual({ kind: "workspace", organizationId: REINTERSECT_ORG_ID });
      }).pipe(Effect.provide(allowAll)),
    { timeout: 60_000 },
  );

  it.effect(
    "grants only the circles every party shares when the conversation is shared with members",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const circlesOf = (memberId: string) =>
          db.teamMember
            .findMany({ where: { memberId, disabled: false }, select: { teamId: true } })
            .pipe(Effect.map((rows) => new Set(rows.map(({ teamId }) => teamId))));
        const bruno = yield* circlesOf(BRUNO_MEMBER_ID);
        const fabia = yield* circlesOf(FABIA_MEMBER_ID);
        const shared = [...bruno].filter((teamId) => fabia.has(teamId)).sort();

        const scopes = yield* allowedScopesForConversation({
          conversationId: SHARED_WITH_MEMBER_CONVERSATION_ID,
          subject: BRUNO,
        });

        expect(shared.length).toBeGreaterThan(0);
        expect([...circleIds(scopes)].sort()).toEqual(shared);
      }).pipe(Effect.provide(allowAll)),
    { timeout: 60_000 },
  );

  it.effect(
    "serves the repositories the conversation's sandbox has open",
    () =>
      Effect.gen(function* () {
        yield* seedSandboxRepository;

        const scopes = yield* sharedScopes([NAMED_REPOSITORY_ID]);

        expect(repositoryIds(scopes)).toStrictEqual([SANDBOX_REPOSITORY_ID, NAMED_REPOSITORY_ID]);
        expect(scopes).toContainEqual({
          kind: "repository",
          organizationId: REINTERSECT_ORG_ID,
          repositoryId: SANDBOX_REPOSITORY_ID,
          repositoryFullName: "reintersect/reintersect",
        });
      }).pipe(Effect.provide(allowAll)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the sandbox repositories and drops the rest when repository access is degraded",
    () =>
      Effect.gen(function* () {
        yield* seedSandboxRepository;

        const scopes = yield* sharedScopes([NAMED_REPOSITORY_ID]);

        expect(repositoryIds(scopes)).toStrictEqual([SANDBOX_REPOSITORY_ID]);
      }).pipe(Effect.provide(degraded)),
    { timeout: 60_000 },
  );

  it.effect(
    "serves nothing for a conversation that is not there",
    () =>
      Effect.gen(function* () {
        expect(
          yield* allowedScopesForConversation({ conversationId: "missing", subject: BRUNO }),
        ).toStrictEqual([]);
      }).pipe(Effect.provide(allowAll)),
    { timeout: 60_000 },
  );
});
