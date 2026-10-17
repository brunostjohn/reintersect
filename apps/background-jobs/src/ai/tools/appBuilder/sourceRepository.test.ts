import type { HostedRepositoryKind } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CurrentUser, HostedRepositories } from "@reintersect/effect/services";
import { Effect } from "effect";
import {
  capturedEvents,
  HostedRepositoriesTestLayer,
} from "#ai/tools/hostedRepositories/hostedRepositoryToolFixtures";
import { withHostedRefusals } from "#ai/tools/hostedRepositories/refusals";
import { AppBuilderTurn } from "./context";
import { appSourceRepositoryOf, linkAppRepository } from "./sourceRepository";

const APP_ID = "app-standup-poll";

const turnOf = (memberId: string, userId: string) => ({
  user: { memberId, userId, orgId: REINTERSECT_ORG_ID },
  conversationId: "app-builder-chat",
  agentKind: "reintersect" as const,
  codingSandbox: true,
  mode: "attended" as const,
});

const OWNER = turnOf(FABIA_MEMBER_ID, FABIA_USER_ID);
const ADMIN = turnOf(AUSTIN_MEMBER_ID, AUSTIN_USER_ID);
const OTHER = turnOf(BRUNO_MEMBER_ID, BRUNO_USER_ID);

const seed = (kind: HostedRepositoryKind = "AppSource") =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const repositories = yield* HostedRepositories;

    const { repository } = yield* repositories.create({
      workspaceId: REINTERSECT_ORG_ID,
      creatorMemberId: FABIA_MEMBER_ID,
      kind,
      name: "standup-poll",
      preferGithub: false,
    });

    yield* db.app.create({
      data: {
        id: APP_ID,
        slug: "standup-poll",
        name: "Standup Poll",
        organizationId: REINTERSECT_ORG_ID,
        ownerMemberId: FABIA_MEMBER_ID,
        clientId: "rac_standup-poll",
      },
    });

    return repository;
  });

const link = (turn: typeof OWNER, repositoryId: string) =>
  withHostedRefusals(linkAppRepository({ appId: APP_ID, repositoryId })).pipe(
    Effect.provideService(AppBuilderTurn, turn),
    Effect.provideService(CurrentUser, turn.user),
  );

const linkedRepositoryId = Effect.flatMap(PrismaService, (db) =>
  db.app.findUniqueOrThrow({ where: { id: APP_ID }, select: { sourceRepositoryId: true } }),
).pipe(Effect.map(({ sourceRepositoryId }) => sourceRepositoryId));

describe("LinkAppRepository", () => {
  it.effect(
    "links the owner's app, answers already-linked on a repeat and shows it in ShowAppPreview",
    () =>
      Effect.gen(function* () {
        const repository = yield* seed();

        const first = yield* link(OWNER, repository.id);
        const again = yield* link(OWNER, repository.id);

        expect(first).toMatchObject({
          status: "linked",
          appId: APP_ID,
          appName: "Standup Poll",
          repository: { repositoryId: repository.id, provider: "code_storage" },
        });
        expect(again).toMatchObject({ status: "already-linked" });
        expect(yield* linkedRepositoryId).toBe(repository.id);
        expect(yield* appSourceRepositoryOf(APP_ID)).toMatchObject({
          repositoryId: repository.id,
          provider: "code_storage",
          defaultBranch: "main",
        });
        expect(
          (yield* capturedEvents("app_source_linked")).map(({ properties }) => properties),
        ).toMatchObject([
          {
            app_id: APP_ID,
            repository_id: repository.id,
            provider: "code_storage",
            agent_kind: "reintersect",
            via: "link",
          },
        ]);
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "lets a workspace admin link another member's app",
    () =>
      Effect.gen(function* () {
        const repository = yield* seed();

        expect(yield* link(ADMIN, repository.id)).toMatchObject({ status: "linked" });
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses a member who neither owns the app nor administers the workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const repository = yield* seed();

        yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { role: "member" } });

        expect(yield* link(OTHER, repository.id)).toMatchObject({
          status: "refused",
          reason: "app-forbidden",
        });
        expect(yield* linkedRepositoryId).toBeNull();
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses a repository that isn't an app source",
    () =>
      Effect.gen(function* () {
        const repository = yield* seed("AgentArtifact");

        expect(yield* link(OWNER, repository.id)).toMatchObject({
          status: "refused",
          reason: "wrong-kind",
        });
        expect(yield* appSourceRepositoryOf(APP_ID)).toBeNull();
      }).pipe(Effect.provide(HostedRepositoriesTestLayer)),
    { timeout: 30_000 },
  );
});
