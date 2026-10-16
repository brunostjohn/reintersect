import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { NodeContext } from "@effect/platform-node";
import { ReintersectApiInvalidRequestError } from "@reintersect/api";
import {
  ReintersectAppCheckApi,
  ReintersectAppManifestSchema,
  ReintersectAppManifestsApi,
} from "@reintersect/api/apps";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Layer, Option, Redacted, Schema } from "effect";
import { issueAppDeployToken } from "#apps/deploy/deployTokens";
import { ReintersectAppDeveloperMiddlewareLive } from "#apps/registry/developerMiddleware";
import { ReintersectAppManifestsApiLive } from "#apps/registry/manifestsApi";
import { RegistryTestLayer, testManifest } from "#apps/registry/testFixtures";
import { memoryRedis, ORIGIN, RateLimiterTestLayer } from "#cli/testFixtures";
import { BetterAuth } from "#services/index";
import { ReintersectAppCheckApiLive } from "./checkApi";

interface JsonResponse {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

interface SeedVersionOptions {
  readonly appId: string;
  readonly number: number;
  readonly status: "Preview" | "Published" | "Superseded";
  readonly name: string;
}

const REPOSITORY_ID = "424242";

export const OWNER_KEY = "rei_owner_key";

export const MEMBER_KEY = "rei_member_key";

const KEY_MEMBERS = new Map([
  [OWNER_KEY, { userId: BRUNO_USER_ID, memberId: BRUNO_MEMBER_ID }],
  [MEMBER_KEY, { userId: FABIA_USER_ID, memberId: FABIA_MEMBER_ID }],
]);

const toolingBetterAuth = Layer.succeed(BetterAuth, {
  apiKey: {
    verify: ({ key }: { readonly key: string }) =>
      Effect.succeed(
        Option.match(Option.fromNullable(KEY_MEMBERS.get(key)), {
          onNone: () => ({
            valid: false,
            error: { code: "INVALID_API_KEY", message: "Invalid" },
            key: null,
          }),
          onSome: ({ memberId, userId }) => ({
            valid: true,
            error: null,
            key: {
              id: `apikey_${memberId}`,
              referenceId: userId,
              metadata: { access: "readWrite", memberId },
            },
          }),
        }),
      ),
  },
} as never);

export const ToolingTestLayer = Layer.mergeAll(
  RegistryTestLayer,
  memoryRedis(new Map()),
  toolingBetterAuth,
  RateLimiterTestLayer,
  NodeContext.layer,
);

const ToolingTestApi = HttpApi.make("ReintersectAppApi")
  .add(ReintersectAppManifestsApi)
  .add(ReintersectAppCheckApi)
  .addError(ReintersectApiInvalidRequestError);

const ToolingHandlersLive = Layer.mergeAll(
  ReintersectAppManifestsApiLive,
  ReintersectAppCheckApiLive,
).pipe(Layer.provideMerge(ReintersectAppDeveloperMiddlewareLive));

export const makeToolingHttpClient = Effect.gen(function* () {
  const services = yield* Effect.context<Layer.Layer.Context<typeof ToolingHandlersLive>>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(ToolingTestApi).pipe(
      Layer.provide(ToolingHandlersLive),
      Layer.provide(
        Layer.mergeAll(Layer.succeedContext(services), HttpServer.layerContext, NodeContext.layer),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (path: string, init: RequestInit = {}) =>
    Effect.promise(async (): Promise<JsonResponse> => {
      const response = await handler(new Request(`${ORIGIN}${path}`, init));

      const text = await response.text();

      return { status: response.status, body: text === "" ? {} : JSON.parse(text) };
    });
});

export const bearer = (token: string): RequestInit => ({
  headers: { authorization: `Bearer ${token}` },
});

export const postJson = (body: unknown, token?: string): RequestInit => ({
  method: "POST",
  headers: {
    "content-type": "application/json",
    ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
  },
  body: JSON.stringify(body),
});

export const issueDeployToken = Effect.fn("test.issueDeployToken")(function* (appId: string) {
  const db = yield* PrismaService;

  yield* db.appGithubTrust.create({
    data: {
      appId,
      repository: "acme/deploys",
      repositoryId: REPOSITORY_ID,
      ref: null,
      environment: null,
      defaultBranch: "main",
    },
    select: { id: true },
  });

  const { token } = yield* issueAppDeployToken({
    appId,
    workspaceId: REINTERSECT_ORG_ID,
    repository: "acme/deploys",
    repositoryId: REPOSITORY_ID,
    ref: "refs/heads/main",
    sha: "0123456789abcdef0123456789abcdef01234567",
    environment: null,
    baseRef: null,
    previewOnly: true,
  });

  return Redacted.value(token);
});

export const seedVersion = Effect.fn("test.seedVersion")(function* ({
  appId,
  number,
  status,
  name,
}: SeedVersionOptions) {
  const db = yield* PrismaService;

  const manifest = yield* Schema.encode(ReintersectAppManifestSchema)(testManifest({ name }));

  return yield* db.appVersion.create({
    data: {
      appId,
      number,
      status,
      manifest,
      manifestHash: `hash_${number}`,
      accessDigest: `digest_${number}`,
      createdVia: "Member",
      createdByMemberId: BRUNO_MEMBER_ID,
    },
    select: { id: true, number: true },
  });
});
