import type { HttpBody } from "@effect/platform";
import type { ConnectorMemoryEvent } from "@reintersect/effect/schema";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { WorkspaceIntegrations } from "@reintersect/effect/services";
import { AnalyticsTestLayer, AppSecretsEncryptionTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Exit, Layer, Option } from "effect";
import { editWriteBackComment, postWriteBackComment } from "#memory/writeBackProvider";
import { GithubCoding } from "#services/githubCoding";
import {
  linearIssueEvent as issueEvent,
  githubPullRequestEvent as pullRequestEvent,
} from "#testFixtures/connectorEvents";

const BODY = "**Reintersect context**\n\n- Thread: [Digest windows](https://app.test/x) (by Bruno)";
const LINEAR_COMMENT = { id: "comment-1", url: "https://linear.app/reintersect/issue/ABC-123#c1" };
const LOST_ACCESS_AT = new Date("2026-09-21T10:00:00.000Z");
const GITHUB_COMMENT = {
  id: 9001,
  html_url: "https://github.com/reintersect/reintersect/pull/12#issuecomment-9001",
};

const requestBody = (request: HttpClientRequest.HttpClientRequest) =>
  JSON.parse(new TextDecoder().decode((request.body as HttpBody.Uint8Array).body));

interface ClientLayerOptions {
  readonly payload: unknown;
  readonly requests: Array<HttpClientRequest.HttpClientRequest>;
  readonly status?: number;
}

const clientLayer = ({ payload, requests, status = 200 }: ClientLayerOptions) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
      requests.push(request);

      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify(payload), {
            status,
            headers: { "content-type": "application/json" },
          }),
        ),
      );
    }),
  );

const githubLayer = (repositoryIds: Array<ReadonlyArray<string>>) =>
  Layer.succeed(GithubCoding, {
    sandboxCredential: (options: { readonly repositoryIds: ReadonlyArray<string> }) => {
      repositoryIds.push(options.repositoryIds);

      return Effect.succeed(
        Option.some({ accessToken: "repository-token", expiresAt: new Date() }),
      );
    },
  } as never);

const integrationsLayer = (refreshed: Array<unknown>) =>
  Layer.succeed(WorkspaceIntegrations, {
    ensureFreshForOrg: (options: unknown) => {
      refreshed.push(options);

      return Effect.succeed([]);
    },
  } as never);

interface ProviderLayerOptions {
  readonly payload: unknown;
  readonly refreshed?: Array<unknown>;
  readonly repositoryIds?: Array<ReadonlyArray<string>>;
  readonly requests: Array<HttpClientRequest.HttpClientRequest>;
  readonly status?: number;
}

const providerLayer = ({
  payload,
  refreshed = [],
  repositoryIds = [],
  requests,
  status,
}: ProviderLayerOptions) =>
  Layer.mergeAll(
    clientLayer({ payload, requests, status }),
    githubLayer(repositoryIds),
    integrationsLayer(refreshed),
    AnalyticsTestLayer,
    AppSecretsEncryptionTestLayer,
    createAllDbsLayer({ seed: true }),
  );

interface SeedLinearOptions {
  readonly lostAccess?: boolean;
  readonly scope: string;
}

const seedLinearIntegration = Effect.fn("test.seedLinearIntegration")(function* ({
  lostAccess = false,
  scope,
}: SeedLinearOptions) {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.create({
    data: {
      id: "write-back-provider-linear",
      organizationId: REINTERSECT_ORG_ID,
      provider: "Linear",
      installedByMemberId: BRUNO_MEMBER_ID,
      refreshFailedAt: lostAccess ? LOST_ACCESS_AT : null,
      linearProviderSpecifics: {
        create: { accessToken: "workspace-token", refreshToken: "refresh-token", scope },
      },
    },
  });
});

const seedGithubIntegration = Effect.fn("test.seedGithubIntegration")(function* () {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.create({
    data: {
      id: "write-back-provider-github",
      organizationId: REINTERSECT_ORG_ID,
      provider: "Github",
      installedByMemberId: BRUNO_MEMBER_ID,
      githubProviderSpecifics: {
        create: { installationId: "4711", accessToken: "installation-token" },
      },
    },
  });
});

const githubRefreshFailedAt = Effect.fn("test.githubRefreshFailedAt")(function* () {
  const db = yield* PrismaService;

  const integration = yield* db.workspaceIntegration.findUniqueOrThrow({
    where: { id: "write-back-provider-github" },
    select: { refreshFailedAt: true },
  });

  return integration.refreshFailedAt;
});

const post = (event: ConnectorMemoryEvent) =>
  postWriteBackComment({ body: BODY, event, organizationId: REINTERSECT_ORG_ID });

const edit = (event: ConnectorMemoryEvent) =>
  editWriteBackComment({
    body: BODY,
    commentId: "comment-1",
    event,
    organizationId: REINTERSECT_ORG_ID,
  });

const UNAUTHENTICATED = { errors: [{ message: "Authentication required, not authenticated" }] };

const refreshFailedAt = Effect.fn("test.refreshFailedAt")(function* () {
  const db = yield* PrismaService;

  const integration = yield* db.workspaceIntegration.findUniqueOrThrow({
    where: { id: "write-back-provider-linear" },
    select: { refreshFailedAt: true },
  });

  return integration.refreshFailedAt;
});

describe("postWriteBackComment", () => {
  it.effect(
    "posts to GitHub with a token minted for the event's repository",
    () => {
      const requests: Array<HttpClientRequest.HttpClientRequest> = [];
      const repositoryIds: Array<ReadonlyArray<string>> = [];

      return Effect.gen(function* () {
        const posted = yield* post(pullRequestEvent);

        expect(posted).toEqual({ id: "9001", url: GITHUB_COMMENT.html_url });
        expect(repositoryIds).toStrictEqual([["123456789"]]);
        expect(requests[0]?.url).toBe(
          "https://api.github.com/repos/reintersect/reintersect/issues/12/comments",
        );
        expect(requests[0]?.headers.authorization).toBe("Bearer repository-token");
        expect(requestBody(requests[0] as HttpClientRequest.HttpClientRequest)).toEqual({
          body: BODY,
        });
      }).pipe(Effect.provide(providerLayer({ payload: GITHUB_COMMENT, repositoryIds, requests })));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "posts to Linear with the workspace token after refreshing the connection",
    () => {
      const requests: Array<HttpClientRequest.HttpClientRequest> = [];
      const refreshed: Array<unknown> = [];

      return Effect.gen(function* () {
        yield* seedLinearIntegration({ scope: "read,write,comments:create" });

        const posted = yield* post(issueEvent);

        expect(posted).toEqual(LINEAR_COMMENT);
        expect(refreshed).toStrictEqual([{ orgId: REINTERSECT_ORG_ID, providers: ["Linear"] }]);
        expect(requests[0]?.headers.authorization).toBe("Bearer workspace-token");
        expect(requestBody(requests[0] as HttpClientRequest.HttpClientRequest).variables).toEqual({
          issueId: "issue-1",
          body: BODY,
        });
      }).pipe(
        Effect.provide(
          providerLayer({
            payload: { data: { commentCreate: { success: true, comment: LINEAR_COMMENT } } },
            refreshed,
            requests,
          }),
        ),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "skips Linear when the stored connection cannot create comments",
    () => {
      const requests: Array<HttpClientRequest.HttpClientRequest> = [];

      return Effect.gen(function* () {
        yield* seedLinearIntegration({ scope: "read,write" });

        const error = yield* post(issueEvent).pipe(Effect.flip);

        expect(error._tag).toBe("WriteBackSkippedError");
        expect(error).toMatchObject({ reason: "missing_scope" });
        expect(requests).toHaveLength(0);
      }).pipe(Effect.provide(providerLayer({ payload: {}, requests })));
    },
    { timeout: 60_000 },
  );
  it.effect(
    "marks the Linear connection as lost when Linear will not accept the token",
    () => {
      const requests: Array<HttpClientRequest.HttpClientRequest> = [];

      return Effect.gen(function* () {
        yield* seedLinearIntegration({ scope: "read,write,comments:create" });

        const exit = yield* Effect.exit(post(issueEvent));

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* refreshFailedAt()).toBeInstanceOf(Date);
      }).pipe(Effect.provide(providerLayer({ payload: UNAUTHENTICATED, requests })));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the Linear connection alone when Linear refuses the comment for another reason",
    () => {
      const requests: Array<HttpClientRequest.HttpClientRequest> = [];

      return Effect.gen(function* () {
        yield* seedLinearIntegration({ scope: "read,write,comments:create" });

        const exit = yield* Effect.exit(post(issueEvent));

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* refreshFailedAt()).toBeNull();
      }).pipe(
        Effect.provide(
          providerLayer({ payload: { errors: [{ message: "Entity not found" }] }, requests }),
        ),
      );
    },
    { timeout: 60_000 },
  );
});

describe("editWriteBackComment", () => {
  it.effect(
    "marks the Linear connection as lost when an edit is refused for the token",
    () => {
      const requests: Array<HttpClientRequest.HttpClientRequest> = [];

      return Effect.gen(function* () {
        yield* seedLinearIntegration({ scope: "read,write,comments:create" });

        const exit = yield* Effect.exit(edit(issueEvent));

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* refreshFailedAt()).toBeInstanceOf(Date);
      }).pipe(Effect.provide(providerLayer({ payload: UNAUTHENTICATED, requests })));
    },
    { timeout: 60_000 },
  );
});

describe("postWriteBackComment on a rejected GitHub credential", () => {
  it.effect(
    "marks the GitHub connection as lost when GitHub refuses the token",
    () => {
      const requests: Array<HttpClientRequest.HttpClientRequest> = [];

      return Effect.gen(function* () {
        yield* seedGithubIntegration();

        const exit = yield* Effect.exit(post(pullRequestEvent));

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* githubRefreshFailedAt()).toBeInstanceOf(Date);
      }).pipe(
        Effect.provide(
          providerLayer({ payload: { message: "Bad credentials" }, requests, status: 401 }),
        ),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the GitHub connection alone when the pull request is simply missing",
    () => {
      const requests: Array<HttpClientRequest.HttpClientRequest> = [];

      return Effect.gen(function* () {
        yield* seedGithubIntegration();

        const exit = yield* Effect.exit(post(pullRequestEvent));

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* githubRefreshFailedAt()).toBeNull();
      }).pipe(
        Effect.provide(providerLayer({ payload: { message: "Not Found" }, requests, status: 404 })),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the GitHub connection alone when the installation is only rate limited",
    () => {
      const requests: Array<HttpClientRequest.HttpClientRequest> = [];

      return Effect.gen(function* () {
        yield* seedGithubIntegration();

        const exit = yield* Effect.exit(post(pullRequestEvent));

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* githubRefreshFailedAt()).toBeNull();
      }).pipe(
        Effect.provide(
          providerLayer({
            payload: { message: "API rate limit exceeded for installation ID 4711." },
            requests,
            status: 403,
          }),
        ),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "marks the GitHub connection as lost when an edit is refused for the token",
    () => {
      const requests: Array<HttpClientRequest.HttpClientRequest> = [];

      return Effect.gen(function* () {
        yield* seedGithubIntegration();

        const exit = yield* Effect.exit(edit(pullRequestEvent));

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* githubRefreshFailedAt()).toBeInstanceOf(Date);
      }).pipe(
        Effect.provide(
          providerLayer({ payload: { message: "Bad credentials" }, requests, status: 401 }),
        ),
      );
    },
    { timeout: 60_000 },
  );
});

describe("Linear write-back on a connection that needs a reconnect", () => {
  it.effect(
    "skips the comment and keeps the mark",
    () => {
      const requests: Array<HttpClientRequest.HttpClientRequest> = [];

      return Effect.gen(function* () {
        yield* seedLinearIntegration({ lostAccess: true, scope: "read,write,comments:create" });

        const error = yield* post(issueEvent).pipe(Effect.flip);

        expect(error).toMatchObject({ _tag: "WriteBackSkippedError", reason: "not_connected" });
        expect(requests).toHaveLength(0);
        expect(yield* refreshFailedAt()).toStrictEqual(LOST_ACCESS_AT);
      }).pipe(Effect.provide(providerLayer({ payload: {}, requests })));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "skips an edit and keeps the mark",
    () => {
      const requests: Array<HttpClientRequest.HttpClientRequest> = [];

      return Effect.gen(function* () {
        yield* seedLinearIntegration({ lostAccess: true, scope: "read,write,comments:create" });

        const error = yield* edit(issueEvent).pipe(Effect.flip);

        expect(error).toMatchObject({ _tag: "WriteBackSkippedError", reason: "not_connected" });
        expect(requests).toHaveLength(0);
        expect(yield* refreshFailedAt()).toStrictEqual(LOST_ACCESS_AT);
      }).pipe(Effect.provide(providerLayer({ payload: {}, requests })));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a healthy connection untouched",
    () => {
      const requests: Array<HttpClientRequest.HttpClientRequest> = [];

      return Effect.gen(function* () {
        yield* seedLinearIntegration({ scope: "read,write,comments:create" });

        yield* post(issueEvent);

        expect(yield* refreshFailedAt()).toBeNull();
      }).pipe(
        Effect.provide(
          providerLayer({
            payload: { data: { commentCreate: { success: true, comment: LINEAR_COMMENT } } },
            requests,
          }),
        ),
      );
    },
    { timeout: 60_000 },
  );
});
