import type { ReadProviderPageOptions } from "#memory/connectorBackfillProviders";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  MemoryRepositoryAccessAllowAll,
  MemoryRepositoryAccessDegraded,
} from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { GRANOLA_WORKSPACE_FOLDER_ID } from "@reintersect/effect/schema";
import { GranolaClient, WorkspaceIntegrations } from "@reintersect/effect/services";
import { AnalyticsTestLayer, AppSecretsEncryptionTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import { readProviderPage } from "#memory/connectorBackfillProviders";
import { GithubCoding } from "#services/githubCoding";

const GRANOLA_API_KEY = "grn_workspace_key";
const INSTALLATION_TOKEN = "ghs_installation_token";
const REPOSITORY_ID = "123456789";
const LINEAR_TEAM_ID = "9b6449c5-9323-4a80-a850-28c7e00c2f6d";
const LINEAR_ACCESS_TOKEN = "lin_workspace_token";
const LINEAR_LOST_ACCESS_AT = new Date("2026-09-21T10:00:00.000Z");
const SINCE = new Date("2026-08-01T00:00:00.000Z");

const PULL_REQUEST = {
  number: 12,
  title: "Cap the memory window",
  body: "The extraction window now stops at 60000 characters.",
  html_url: "https://github.com/reintersect/reintersect/pull/12",
  created_at: "2026-09-10T10:00:00.000Z",
  updated_at: "2026-09-16T13:00:00.000Z",
  merged_at: "2026-09-16T12:00:00.000Z",
  user: { login: "brunostjohn", name: "Bruno St John", email: null },
  base: { repo: { full_name: "reintersect/reintersect" } },
};

const REVIEW = {
  id: 55,
  body: "Ship it once the cap has a test.",
  state: "APPROVED",
  submitted_at: "2026-09-16T12:30:00.000Z",
  user: { login: "fabia", name: "Fabia Becaus", email: null },
};

const NOTE_SUMMARY = {
  id: "not_1",
  title: "Weekly sync",
  owner: { name: "Fabia Becaus", email: "fabia@reintersect.com" },
  created_at: "2026-09-16T10:00:00.000Z",
  updated_at: "2026-09-16T11:00:00.000Z",
};

interface SentRequest {
  readonly authorization: string;
  readonly params: Record<string, string>;
  readonly url: string;
}

interface RoutedStubOptions {
  readonly reply: (url: string) => Response;
  readonly sent: Array<SentRequest>;
}

const routedStub = ({ reply, sent }: RoutedStubOptions) => {
  const http = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
      sent.push({
        authorization: request.headers.authorization ?? "",
        params: Object.fromEntries(request.urlParams),
        url: request.url,
      });

      return Effect.succeed(HttpClientResponse.fromWeb(request, reply(request.url)));
    }),
  );

  return Layer.mergeAll(http, GranolaClient.Default.pipe(Layer.provide(http)));
};

const jsonResponse = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const githubReply = (url: string) =>
  url.endsWith("/reviews") ? jsonResponse([REVIEW]) : jsonResponse([PULL_REQUEST]);

const granolaReply = () => jsonResponse({ notes: [NOTE_SUMMARY], hasMore: true, cursor: "cur_2" });

const refusedReply = (status: number) => () =>
  new Response(JSON.stringify({ message: "Bad credentials" }), {
    status,
    headers: { "content-type": "application/json" },
  });

const linearUnauthenticatedReply = () =>
  jsonResponse({ errors: [{ message: "Authentication required, not authenticated" }] });

const GithubCodingStub = Layer.succeed(GithubCoding, {
  sandboxCredential: () =>
    Effect.succeed(
      Option.some({ accessToken: INSTALLATION_TOKEN, expiresAt: new Date("2026-09-17T00:00:00Z") }),
    ),
} as never);

const IntegrationsStub = Layer.succeed(WorkspaceIntegrations, {
  ensureFreshForOrg: () => Effect.succeed([]),
} as never);

const providerLayer = (options: RoutedStubOptions, access = MemoryRepositoryAccessAllowAll) =>
  Layer.mergeAll(
    routedStub(options),
    GithubCodingStub,
    IntegrationsStub,
    access,
    AnalyticsTestLayer,
    AppSecretsEncryptionTestLayer,
  );

const githubOptions: ReadProviderPageOptions = {
  covered: Option.none(),
  cursor: Option.none(),
  externalId: REPOSITORY_ID,
  externalName: Option.some("reintersect/reintersect"),
  organizationId: REINTERSECT_ORG_ID,
  provider: "Github",
  sinceAt: SINCE,
};

const linearOptions: ReadProviderPageOptions = {
  covered: Option.none(),
  cursor: Option.none(),
  externalId: LINEAR_TEAM_ID,
  externalName: Option.some("Reintersect"),
  organizationId: REINTERSECT_ORG_ID,
  provider: "Linear",
  sinceAt: SINCE,
};

const granolaOptions: ReadProviderPageOptions = {
  covered: Option.none(),
  cursor: Option.none(),
  externalId: "fol_1",
  externalName: Option.some("Design"),
  organizationId: REINTERSECT_ORG_ID,
  provider: "Granola",
  sinceAt: SINCE,
};

const testLayer = createAllDbsLayer({ seed: true });

const seedGithubIntegration = Effect.fn("test.seedGithubIntegration")(function* () {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.create({
    data: {
      id: "github-backfill-integration",
      organizationId: REINTERSECT_ORG_ID,
      provider: "Github",
      installedByMemberId: BRUNO_MEMBER_ID,
      status: "Active",
      githubProviderSpecifics: {
        create: { installationId: "4711", accessToken: INSTALLATION_TOKEN },
      },
    },
  });
});

const githubRefreshFailedAt = Effect.fn("test.githubRefreshFailedAt")(function* () {
  const db = yield* PrismaService;

  const integration = yield* db.workspaceIntegration.findUniqueOrThrow({
    where: { id: "github-backfill-integration" },
    select: { refreshFailedAt: true },
  });

  return integration.refreshFailedAt;
});

const seedLinearIntegration = Effect.fn("test.seedLinearIntegration")(function* (
  lostAccess = false,
) {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.create({
    data: {
      id: "linear-backfill-integration",
      organizationId: REINTERSECT_ORG_ID,
      provider: "Linear",
      installedByMemberId: BRUNO_MEMBER_ID,
      status: "Active",
      refreshFailedAt: lostAccess ? LINEAR_LOST_ACCESS_AT : null,
      linearProviderSpecifics: {
        create: { accessToken: LINEAR_ACCESS_TOKEN, refreshToken: "lin_refresh", scope: "read" },
      },
    },
  });
});

const linearRefreshFailedAt = Effect.fn("test.linearRefreshFailedAt")(function* () {
  const db = yield* PrismaService;

  const integration = yield* db.workspaceIntegration.findUniqueOrThrow({
    where: { id: "linear-backfill-integration" },
    select: { refreshFailedAt: true },
  });

  return integration.refreshFailedAt;
});

const LINEAR_PAGE = {
  data: {
    issues: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
  },
};

const seedGranolaIntegration = Effect.fn("test.seedGranolaIntegration")(function* () {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.create({
    data: {
      id: "granola-backfill-integration",
      organizationId: REINTERSECT_ORG_ID,
      provider: "Granola",
      installedByMemberId: BRUNO_MEMBER_ID,
      status: "Active",
      granolaProviderSpecifics: { create: { accessToken: GRANOLA_API_KEY } },
    },
  });
});

describe("readProviderPage", () => {
  it.effect(
    "attaches the pull request reviews as comments and reads the merged window once",
    () =>
      Effect.gen(function* () {
        const sent: Array<SentRequest> = [];

        const page = yield* readProviderPage(githubOptions).pipe(
          Effect.provide(providerLayer({ reply: githubReply, sent })),
        );

        expect(sent.map(({ url }) => url)).toEqual([
          "https://api.github.com/repos/reintersect/reintersect/pulls",
          "https://api.github.com/repos/reintersect/reintersect/pulls/12/reviews",
        ]);
        expect(sent[0]?.params).toMatchObject({ state: "closed", sort: "updated", page: "1" });
        expect(sent[0]?.authorization).toBe(`Bearer ${INSTALLATION_TOKEN}`);
        expect(page.events).toHaveLength(1);
        expect(page.events[0]).toMatchObject({
          provider: "github",
          externalRef: "github:pr:reintersect/reintersect#12",
          eventId: "backfill:2026-09-16T12:00:00.000Z",
          action: "imported",
          github: {
            repositoryId: REPOSITORY_ID,
            repositoryFullName: "reintersect/reintersect",
            number: 12,
          },
        });
        expect(page.events[0]).toMatchObject({
          comments: [
            {
              author: { login: "fabia", name: "Fabia Becaus" },
              body: "Ship it once the cap has a test.",
              createdAt: "2026-09-16T12:30:00.000Z",
            },
          ],
        });
        expect(Option.isNone(page.cursor)).toBe(true);
        expect(JSON.stringify(page.events)).not.toContain(INSTALLATION_TOKEN);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses a repository the installation can no longer reach",
    () =>
      Effect.gen(function* () {
        const sent: Array<SentRequest> = [];

        const exit = yield* Effect.exit(
          readProviderPage(githubOptions).pipe(
            Effect.provide(
              providerLayer({ reply: githubReply, sent }, MemoryRepositoryAccessDegraded),
            ),
          ),
        );

        expect(sent).toHaveLength(0);
        expect(Exit.isFailure(exit)).toBe(true);
        expect(
          Exit.isFailure(exit) ? Cause.failureOption(exit.cause) : Option.none(),
        ).toMatchObject({
          value: { _tag: "ConnectorNotConnectedError", provider: "Github" },
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "turns Granola notes in the folder into backfill pointers",
    () =>
      Effect.gen(function* () {
        const sent: Array<SentRequest> = [];

        yield* seedGranolaIntegration();

        const page = yield* readProviderPage(granolaOptions).pipe(
          Effect.provide(providerLayer({ reply: granolaReply, sent })),
        );

        expect(sent[0]?.url).toBe("https://public-api.granola.ai/v1/notes");
        expect(sent[0]?.params).toMatchObject({
          folder_id: "fol_1",
          created_after: SINCE.toISOString(),
        });
        expect(page.events).toEqual([
          {
            _tag: "granolaNotePointer",
            externalRef: "granola:note:not_1",
            eventId: "backfill:2026-09-16T11:00:00.000Z",
            noteId: "not_1",
            eventType: "note.generated",
          },
        ]);
        expect(page.cursor).toEqual(Option.some({ _tag: "granola", cursor: "cur_2" }));
        expect(JSON.stringify(page.events)).not.toContain(GRANOLA_API_KEY);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads every note the key can see when the link is the whole workspace",
    () =>
      Effect.gen(function* () {
        const sent: Array<SentRequest> = [];

        yield* seedGranolaIntegration();

        const page = yield* readProviderPage({
          ...granolaOptions,
          externalId: GRANOLA_WORKSPACE_FOLDER_ID,
          externalName: Option.some("Everything"),
        }).pipe(Effect.provide(providerLayer({ reply: granolaReply, sent })));

        expect(sent[0]?.url).toBe("https://public-api.granola.ai/v1/notes");
        expect(sent[0]?.params).not.toHaveProperty("folder_id");
        expect(sent[0]?.params).toMatchObject({ created_after: SINCE.toISOString() });
        expect(page.events).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a Linear connection that needs a reconnect and keeps its mark",
    () =>
      Effect.gen(function* () {
        const sent: Array<SentRequest> = [];

        yield* seedLinearIntegration(true);

        const exit = yield* Effect.exit(
          readProviderPage(linearOptions).pipe(
            Effect.provide(providerLayer({ reply: () => jsonResponse(LINEAR_PAGE), sent })),
          ),
        );

        expect(sent).toHaveLength(0);
        expect(
          Exit.isFailure(exit) ? Cause.failureOption(exit.cause) : Option.none(),
        ).toMatchObject({
          value: { _tag: "ConnectorNotConnectedError", provider: "Linear" },
        });
        expect(yield* linearRefreshFailedAt()).toStrictEqual(LINEAR_LOST_ACCESS_AT);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a healthy Linear connection untouched when a page comes back",
    () =>
      Effect.gen(function* () {
        const sent: Array<SentRequest> = [];

        yield* seedLinearIntegration();

        yield* readProviderPage(linearOptions).pipe(
          Effect.provide(providerLayer({ reply: () => jsonResponse(LINEAR_PAGE), sent })),
        );

        expect(yield* linearRefreshFailedAt()).toBeNull();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "marks the GitHub connection as lost when GitHub refuses the installation token",
    () =>
      Effect.gen(function* () {
        const sent: Array<SentRequest> = [];

        yield* seedGithubIntegration();

        const exit = yield* Effect.exit(
          readProviderPage(githubOptions).pipe(
            Effect.provide(providerLayer({ reply: refusedReply(401), sent })),
          ),
        );

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* githubRefreshFailedAt()).toBeInstanceOf(Date);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the GitHub connection alone when GitHub is simply having a bad day",
    () =>
      Effect.gen(function* () {
        const sent: Array<SentRequest> = [];

        yield* seedGithubIntegration();

        const exit = yield* Effect.exit(
          readProviderPage(githubOptions).pipe(
            Effect.provide(providerLayer({ reply: refusedReply(503), sent })),
          ),
        );

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* githubRefreshFailedAt()).toBeNull();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "marks the Linear connection as lost when Linear will not accept the stored token",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const sent: Array<SentRequest> = [];

        yield* seedLinearIntegration();

        const exit = yield* Effect.exit(
          readProviderPage(linearOptions).pipe(
            Effect.provide(providerLayer({ reply: linearUnauthenticatedReply, sent })),
          ),
        );
        const integration = yield* db.workspaceIntegration.findUniqueOrThrow({
          where: { id: "linear-backfill-integration" },
          select: { refreshFailedAt: true },
        });

        expect(Exit.isFailure(exit)).toBe(true);
        expect(sent).toHaveLength(1);
        expect(integration.refreshFailedAt).toBeInstanceOf(Date);
        expect(sent[0]?.authorization).toBe(`Bearer ${LINEAR_ACCESS_TOKEN}`);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the Linear connection alone when Linear rejects the query for another reason",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const sent: Array<SentRequest> = [];

        yield* seedLinearIntegration();

        const exit = yield* Effect.exit(
          readProviderPage(linearOptions).pipe(
            Effect.provide(
              providerLayer({
                reply: () => jsonResponse({ errors: [{ message: "Entity not found" }] }),
                sent,
              }),
            ),
          ),
        );
        const integration = yield* db.workspaceIntegration.findUniqueOrThrow({
          where: { id: "linear-backfill-integration" },
          select: { refreshFailedAt: true },
        });

        expect(Exit.isFailure(exit)).toBe(true);
        expect(integration.refreshFailedAt).toBeNull();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses a Granola folder without an active workspace key",
    () =>
      Effect.gen(function* () {
        const sent: Array<SentRequest> = [];

        const exit = yield* Effect.exit(
          readProviderPage(granolaOptions).pipe(
            Effect.provide(providerLayer({ reply: granolaReply, sent })),
          ),
        );

        expect(sent).toHaveLength(0);
        expect(Exit.isFailure(exit)).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
