import { HttpApi, HttpApiBuilder } from "@effect/platform";
import { NodeContext, NodeHttpServer } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest, S3Test } from "@reintersect/effect/test";
import { verifyAppStreamToken } from "@reintersect/effect/utils";
import { ConfigProvider, Effect, Layer, Redacted } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { AppStreamApi } from "#api";
import { AppStreamApiLive } from "./appStreams";

vi.mock("#db", () => ({ createRedis: () => undefined, redis: undefined }));
vi.mock("#effects", () => ({ ReintersectRuntime: {} }));

vi.mock("#middleware/index", async () => {
  const { HttpServerRequest } = await import("@effect/platform");
  const database = await import("@reintersect/database");
  const { Effect: E, Layer: L } = await import("effect");
  const { CurrentOrgAndMember, OrgMiddleware } = await import("#middleware/org/definition");
  const { CurrentPaid, PaidMiddleware } = await import("#middleware/paid/definition");

  const currentMember = E.map(database.PrismaService, (db) =>
    E.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;

      const member = yield* db.member
        .findUniqueOrThrow({
          where: { id: request.headers["x-test-member-id"] ?? "" },
          include: { user: true, organization: true },
        })
        .pipe(E.orDie);

      return {
        paid: true,
        member,
        org: member.organization,
        user: member.user,
        session: { userId: member.userId, activeOrganizationId: member.organizationId },
      } as never;
    }),
  );

  return {
    CurrentOrgAndMember,
    CurrentPaid,
    OrgMiddlewareLive: L.effect(OrgMiddleware, currentMember),
    PaidMiddlewareLive: L.effect(PaidMiddleware, currentMember),
  };
});

const SIGNING_SECRET = "app-stream-test-secret";
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const TestApi = HttpApi.make("Api").add(AppStreamApi);

const TestLayer = createServerTestLayer({ seed: true });

interface CallOptions {
  readonly memberId: string;
  readonly method: "GET" | "POST" | "PUT";
  readonly path: string;
  readonly body?: unknown;
  readonly form?: FormData;
}

interface CreateStreamOptions {
  readonly slug: string;
  readonly memberId?: string;
}

const makeClient = Effect.gen(function* () {
  const services = yield* Effect.context<
    PrismaService | Layer.Layer.Success<ReturnType<typeof createServerTestLayer>>
  >();

  const { handler, dispose } = HttpApiBuilder.toWebHandler(
    Layer.mergeAll(
      HttpApiBuilder.api(TestApi).pipe(
        Layer.provide(AppStreamApiLive),
        Layer.provide(Layer.mergeAll(Layer.succeedContext(services), NodeContext.layer)),
      ) as Layer.Layer<HttpApi.Api>,
      NodeHttpServer.layerContext,
      Layer.setConfigProvider(
        ConfigProvider.fromMap(
          new Map([
            ["APP_STREAM_SIGNING_SECRET", SIGNING_SECRET],
            ["APHRODITE_BUCKET_NAME", "aphrodite-bucket-name"],
            ["APOLLO_BUCKET_NAME", "apollo-bucket-name"],
            ["APP_STAGE", "dev"],
          ]),
        ),
      ),
    ),
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return Effect.fn("test.call")(function* ({ memberId, method, path, body, form }: CallOptions) {
    const headers = new Headers({ "x-test-member-id": memberId });

    if (body !== undefined) headers.set("content-type", "application/json");

    const response = yield* Effect.promise(() =>
      handler(
        new Request(`http://localhost${path}`, {
          method,
          headers,
          body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
        }),
      ),
    );
    const json = yield* Effect.promise(() => response.json() as Promise<Record<string, string>>);

    return { status: response.status, json };
  });
});

const createCircle = Effect.gen(function* () {
  const db = yield* PrismaService;

  const team = yield* db.team.create({
    data: {
      id: createId(),
      name: "Releases",
      emoji: "📦",
      slug: `releases-${createId()}`,
      orgId: REINTERSECT_ORG_ID,
    },
  });

  yield* db.teamMember.createMany({
    data: [
      { teamId: team.id, memberId: BRUNO_MEMBER_ID, role: "owner" },
      { teamId: team.id, memberId: AUSTIN_MEMBER_ID, role: "member" },
      { teamId: team.id, memberId: BRUNO_RE_MEMBER_ID, role: "admin", disabled: true },
    ],
  });

  return team;
});

const tokenOf = (url: string) => {
  const [, hooks, streamId = "", token = "", suffix] = new URL(url).pathname.split("/");

  return { hooks, streamId, token, suffix };
};

const verifies = (url: string, nonce: string) => {
  const { streamId, token } = tokenOf(url);

  return verifyAppStreamToken({
    secret: Redacted.make(SIGNING_SECRET),
    streamId,
    nonce,
    token: decodeURIComponent(token),
  });
};

const readSecret = Effect.fn("test.readSecret")(function* (appStreamId: string) {
  const db = yield* PrismaService;

  return yield* db.appStreamSecret.findUniqueOrThrow({ where: { appStreamId } });
});

const capturedNamed = Effect.fn("test.capturedNamed")(function* (event: string) {
  const posthog = yield* PosthogTest;

  const captured = yield* posthog.getCapturedEvents;

  return captured.filter((message) => message.event === event);
});

const createStream = Effect.fn("test.createStream")(function* (
  call: Effect.Effect.Success<typeof makeClient>,
  { slug, memberId = BRUNO_MEMBER_ID }: CreateStreamOptions,
) {
  return yield* call({
    memberId,
    method: "POST",
    path: `/team/${slug}/app-streams`,
    body: { name: "  Deploy bot  ", delivery: "instant" },
  });
});

describe("AppStreamApi", () => {
  it.scoped(
    "creates a stream whose URL carries a verifiable token",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const call = yield* makeClient;

      const team = yield* createCircle;
      const created = yield* createStream(call, { slug: team.slug });
      const stream = yield* db.appStream.findUniqueOrThrow({ where: { id: created.json.id } });
      const secret = yield* readSecret(stream.id);
      const events = yield* capturedNamed("app_stream_created");

      expect(created.status).toBe(200);
      expect(stream).toMatchObject({
        teamId: team.id,
        name: "Deploy bot",
        delivery: "instant",
        remember: false,
        createdByMemberId: BRUNO_MEMBER_ID,
      });
      expect(tokenOf(created.json.url ?? "")).toMatchObject({
        hooks: "hooks",
        streamId: stream.id,
        suffix: undefined,
      });
      expect(verifies(created.json.url ?? "", secret.nonce)).toBe(true);
      expect(JSON.stringify(created.json)).not.toContain(secret.nonce);
      expect(JSON.stringify(created.json)).not.toContain(SIGNING_SECRET);
      expect(events).toMatchObject([
        {
          distinctId: BRUNO_USER_ID,
          properties: { stream_id: stream.id, delivery: "instant" },
        },
      ]);
    }, Effect.provide(TestLayer)),
  );

  it.scoped(
    "creates the stream even when analytics delivery fails",
    Effect.fn(function* () {
      const posthog = yield* PosthogTest;
      const call = yield* makeClient;

      yield* posthog.failCaptures;

      const team = yield* createCircle;
      const created = yield* createStream(call, { slug: team.slug });

      expect(created.status).toBe(200);
      expect(created.json.id).toBeDefined();
    }, Effect.provide(TestLayer)),
  );

  it.scoped(
    "answers 404 alike for non-admins, outsiders and unknown circles",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const call = yield* makeClient;

      const team = yield* createCircle;
      const plainMember = yield* createStream(call, {
        slug: team.slug,
        memberId: AUSTIN_MEMBER_ID,
      });
      const disabledAdmin = yield* createStream(call, {
        slug: team.slug,
        memberId: BRUNO_RE_MEMBER_ID,
      });
      const outsider = yield* createStream(call, { slug: team.slug, memberId: FABIA_MEMBER_ID });
      const missingCircle = yield* createStream(call, { slug: `missing-${createId()}` });
      const streams = yield* db.appStream.count({ where: { teamId: team.id } });

      const admin = yield* createStream(call, { slug: team.slug });

      expect(
        [plainMember, disabledAdmin, outsider, missingCircle].map(({ status, json }) => ({
          status,
          json,
        })),
      ).toStrictEqual(Array.from({ length: 4 }, () => missingCircle));
      expect(missingCircle).toMatchObject({ status: 404, json: { _tag: "NotFoundError" } });
      expect(streams).toBe(0);
      expect(admin.status).toBe(200);
    }, Effect.provide(TestLayer)),
  );

  it.scoped(
    "hides streams that belong to another circle",
    Effect.fn(function* () {
      const call = yield* makeClient;

      const team = yield* createCircle;
      const other = yield* createCircle;
      const created = yield* createStream(call, { slug: other.slug });
      const response = yield* call({
        memberId: BRUNO_MEMBER_ID,
        method: "GET",
        path: `/team/${team.slug}/app-streams/${created.json.id}/url`,
      });

      expect(response.status).toBe(404);
      expect(response.json._tag).toBe("AppStreamNotFoundError");
    }, Effect.provide(TestLayer)),
  );

  it.scoped(
    "returns the same URL until the secret is rotated",
    Effect.fn(function* () {
      const call = yield* makeClient;

      const team = yield* createCircle;
      const created = yield* createStream(call, { slug: team.slug });
      const path = `/team/${team.slug}/app-streams/${created.json.id}`;
      const before = yield* call({ memberId: BRUNO_MEMBER_ID, method: "GET", path: `${path}/url` });
      const oldSecret = yield* readSecret(created.json.id ?? "");
      const rotated = yield* call({
        memberId: BRUNO_MEMBER_ID,
        method: "POST",
        path: `${path}/rotate`,
      });
      const newSecret = yield* readSecret(created.json.id ?? "");
      const after = yield* call({ memberId: BRUNO_MEMBER_ID, method: "GET", path: `${path}/url` });
      const events = yield* capturedNamed("app_stream_secret_rotated");

      expect(before).toStrictEqual({ status: 200, json: { url: created.json.url } });
      expect(rotated.status).toBe(200);
      expect(rotated.json.url).not.toBe(created.json.url);
      expect(after.json.url).toBe(rotated.json.url);
      expect(newSecret.nonce).not.toBe(oldSecret.nonce);
      expect(newSecret.rotatedAt.getTime()).toBeGreaterThanOrEqual(oldSecret.rotatedAt.getTime());
      expect(verifies(created.json.url ?? "", newSecret.nonce)).toBe(false);
      expect(verifies(rotated.json.url ?? "", newSecret.nonce)).toBe(true);
      expect(events).toMatchObject([{ properties: { stream_id: created.json.id } }]);
    }, Effect.provide(TestLayer)),
  );

  it.scoped(
    "refuses url, rotate and avatar on a revoked stream",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const call = yield* makeClient;

      const team = yield* createCircle;
      const created = yield* createStream(call, { slug: team.slug });
      const path = `/team/${team.slug}/app-streams/${created.json.id}`;

      yield* db.appStream.update({
        where: { id: created.json.id },
        data: { revokedAt: new Date() },
      });

      const form = new FormData();
      form.append("avatar", new File([PNG_BYTES], "logo.png", { type: "image/png" }));

      const responses = yield* Effect.all([
        call({ memberId: BRUNO_MEMBER_ID, method: "GET", path: `${path}/url` }),
        call({ memberId: BRUNO_MEMBER_ID, method: "POST", path: `${path}/rotate` }),
        call({ memberId: BRUNO_MEMBER_ID, method: "PUT", path: `${path}/avatar`, form }),
      ]);
      const conversations = yield* db.teamMessageBoardPost.count({
        where: { appStreamId: created.json.id },
      });

      expect(responses.map(({ status }) => status)).toStrictEqual([409, 409, 409]);
      expect(responses.map(({ json }) => json._tag)).toStrictEqual([
        "AppStreamRevokedError",
        "AppStreamRevokedError",
        "AppStreamRevokedError",
      ]);
      expect(conversations).toBe(0);
    }, Effect.provide(TestLayer)),
  );

  it.scoped(
    "uploads a custom avatar, invalidates readiness and schedules its avatar ladder",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;
      const jobs = yield* BackgroundJobsTest;

      const call = yield* makeClient;

      const team = yield* createCircle;
      const created = yield* createStream(call, { slug: team.slug });
      const path = `/team/${team.slug}/app-streams/${created.json.id}/avatar`;
      const previousImageKey = `${team.id}/app-stream/${created.json.id}/old.png`;

      yield* db.appStream.update({
        where: { id: created.json.id },
        data: { avatarKey: previousImageKey, avatarTransformedAt: new Date(0) },
      });

      const form = new FormData();
      const textForm = new FormData();
      const svgForm = new FormData();

      form.append("avatar", new File([PNG_BYTES], "logo.png", { type: "image/png" }));
      textForm.append("avatar", new File(["hello"], "notes.txt", { type: "text/plain" }));
      svgForm.append("avatar", new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" }));

      const uploaded = yield* call({ memberId: BRUNO_MEMBER_ID, method: "PUT", path, form });
      const rejected = yield* call({
        memberId: BRUNO_MEMBER_ID,
        method: "PUT",
        path,
        form: textForm,
      });
      const stream = yield* db.appStream.findUniqueOrThrow({ where: { id: created.json.id } });
      const rejectedSvg = yield* call({
        memberId: BRUNO_MEMBER_ID,
        method: "PUT",
        path,
        form: svgForm,
      });
      const files = yield* s3.getUploadedFiles;
      const events = yield* capturedNamed("app_stream_updated");

      expect(uploaded.status).toBe(200);
      expect(uploaded.json.avatarKey).toMatch(
        new RegExp(`^${team.id}/app-stream/${created.json.id}/[a-z0-9]+\\.png$`),
      );
      expect(rejected.status).toBe(400);
      expect(rejectedSvg.status).toBe(400);
      expect(stream.avatarKey).toBe(uploaded.json.avatarKey);
      expect(stream.avatarTransformedAt).toBeNull();
      expect(yield* jobs.getScheduledJobs).toContainEqual(
        expect.objectContaining({
          jobId: "transform-image",
          payload: { target: { _tag: "app-stream", id: stream.id, previousImageKey } },
          options: expect.objectContaining({ attempts: 3 }),
        }),
      );
      expect(files).toMatchObject([
        { bucket: "apollo", key: uploaded.json.avatarKey, contentType: "image/png" },
      ]);
      expect(events).toMatchObject([
        { properties: { stream_id: created.json.id, setting: "avatar" } },
      ]);
    }, Effect.provide(TestLayer)),
  );
});
