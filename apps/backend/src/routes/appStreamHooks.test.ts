import { RateLimiter } from "@effect/experimental";
import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { sign } from "@octokit/webhooks-methods";
import { createId } from "@paralleldrive/cuid2";
import { Notifications } from "@reintersect/background-jobs";
import {
  AddNotificationError,
  BackgroundJobsTest,
  NotificationsTest,
} from "@reintersect/background-jobs/test";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import {
  appStreamActivitySelect,
  appStreamActivity as storedStreamActivity,
  updateTeamHead,
} from "@reintersect/database/turnState";
import { decodeUlidTime, deterministicUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { appStreamHookPath, appStreamToken } from "@reintersect/effect/utils";
import { Array, ConfigProvider, Effect, Layer, Option, Order, Redacted } from "effect";
import { createServerTestLayer } from "#__test__/index";
import issueCommentEdited from "#appStreams/__fixtures__/github/issue_comment_edited.json";
import ping from "#appStreams/__fixtures__/github/ping.json";
import pullRequestOpened from "#appStreams/__fixtures__/github/pull_request_opened.json";
import formEncodedFixture from "#appStreams/__fixtures__/slack/form-encoded.json";
import { AppStreamIngest } from "#appStreams/ingest";
import { AppStreamHookRoutes } from "#routes/appStreamHooks";

const SIGNING_SECRET = "app-stream-test-secret";

interface HookRequest {
  readonly body: string;
  readonly contentType?: string;
  readonly headers?: Record<string, string>;
}

interface TestStream {
  readonly id: string;
  readonly teamId: string;
  readonly token: string;
  readonly path: string;
}

const createTestLayer = () =>
  Layer.mergeAll(
    AppStreamIngest.DefaultWithoutDependencies.pipe(
      Layer.provideMerge(createServerTestLayer({ seed: true })),
    ),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

const createStream = Effect.fn("test.createStream")(function* (
  data: {
    readonly revokedAt?: Date;
    readonly remember?: boolean;
    readonly delivery?: "digest" | "instant";
  } = {},
) {
  const db = yield* PrismaService;

  const team = yield* db.team.create({
    data: {
      id: createId(),
      name: "Releases",
      emoji: "📦",
      slug: createId(),
      orgId: (yield* db.member.findUniqueOrThrow({ where: { id: BRUNO_MEMBER_ID } }))
        .organizationId,
    },
  });
  const stream = yield* db.appStream.create({
    data: {
      id: createId(),
      teamId: team.id,
      name: "Deploy bot",
      createdByMemberId: BRUNO_MEMBER_ID,
      secret: { create: { nonce: createId() } },
      ...data,
    },
    include: { secret: true },
  });
  const token = appStreamToken({
    secret: Redacted.make(SIGNING_SECRET),
    streamId: stream.id,
    nonce: stream.secret?.nonce ?? "",
  });

  return {
    id: stream.id,
    teamId: team.id,
    token,
    path: appStreamHookPath(stream.id, token),
  } satisfies TestStream;
});

const makeHookClient = Effect.gen(function* () {
  const services = yield* Effect.context<
    | PrismaService
    | AppStreamIngest
    | RateLimiter.RateLimiter
    | Layer.Layer.Success<ReturnType<typeof createServerTestLayer>>
  >();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    Layer.merge(
      HttpLayerRouter.addAll(AppStreamHookRoutes),
      Layer.setConfigProvider(
        ConfigProvider.fromMap(new Map([["APP_STREAM_SIGNING_SECRET", SIGNING_SECRET]])),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return {
    post: (path: string, { body, contentType = "application/json", headers = {} }: HookRequest) =>
      Effect.promise(() =>
        handler(
          new Request(`http://localhost${path}`, {
            method: "POST",
            headers: { "content-type": contentType, ...headers },
            body,
          }),
          services,
        ),
      ),
  };
});

const json = (response: Response) => Effect.promise(() => response.json());

const streamClock = Effect.fn("test.streamClock")(function* (id: string) {
  const db = yield* PrismaService;

  const stream = yield* db.appStream.findUniqueOrThrow({
    where: { id },
    select: { ...appStreamActivitySelect, lastFailureAt: true, lastFailureReason: true },
  });

  return { ...stream, ...storedStreamActivity(stream) };
});

const seedStreamClock = Effect.fn("test.seedStreamClock")(function* (
  id: string,
  lastEventAt: Date,
) {
  const db = yield* PrismaService;

  yield* db.appStreamActivity.upsert({
    where: { id },
    create: { id, lastEventAt },
    update: { lastEventAt },
  });
});

const scheduledJobIds = Effect.gen(function* () {
  const jobs = yield* BackgroundJobsTest;

  return Array.map(yield* jobs.getScheduledJobs, ({ jobId }) => jobId);
});

const appStreamActivity = Effect.gen(function* () {
  const notifications = yield* NotificationsTest;

  return Array.filter(
    yield* notifications.getScheduledNotifications,
    ({ id }) => id === "app-stream-activity",
  );
});

const capturedEvents = (event: string) =>
  Effect.gen(function* () {
    const posthog = yield* PosthogTest;

    return Array.filter(yield* posthog.getCapturedEvents, (message) => message.event === event);
  });

const promote = Effect.fn("test.promote")(function* (postId: string, teamId: string) {
  const db = yield* PrismaService;

  const feedId = deterministicUlid(1000, postId);

  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: { promotedAt: new Date() },
  });
  yield* db.teamMessageBoardEvent.create({
    data: { id: feedId, teamId, postId, sortPath: feedId, activitySortPath: feedId },
  });
  yield* updateTeamHead({ teamId, data: { latestActivityId: feedId } });
});

describe("app stream hook route", () => {
  it.scoped(
    "creates a conversation and answers with its permalink",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const response = yield* client.post(stream.path, {
        body: JSON.stringify({ title: "Deploy finished", body: "All checks passed." }),
      });
      const body = yield* json(response);
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: body.conversation_id },
      });
      const member = yield* db.member.findUniqueOrThrow({ where: { id: BRUNO_MEMBER_ID } });
      const [created] = yield* capturedEvents("app_conversation_created");

      expect(response.status).toBe(200);
      expect(body).toEqual({
        ok: true,
        conversation_id: post.id,
        url: expect.stringContaining(`/conversation/${post.id}`),
        created: true,
      });
      expect(post.appStreamId).toBe(stream.id);
      expect(yield* scheduledJobIds).toContain("sync-post-to-meilisearch");
      expect(yield* scheduledJobIds).not.toContain("extract-post-memories");
      expect(created?.distinctId).toBe(member.userId);
      expect(created?.properties).toMatchObject({
        stream_id: stream.id,
        conversation_id: post.id,
        format: "reintersect",
        has_thread_key: false,
        persona_override: false,
      });
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "schedules the stream activity notification for a new unpromoted conversation",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream({ delivery: "instant" });
      const response = yield* client.post(stream.path, {
        body: JSON.stringify({ body: "Deploy finished" }),
      });
      const { conversation_id: postId } = yield* json(response);
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
      const [scheduled, ...rest] = yield* appStreamActivity;

      expect(rest).toEqual([]);
      expect(scheduled?.payload).toEqual({
        appStreamId: stream.id,
        delivery: "instant",
        eventId: scheduled?.idempotencyKey,
        postId,
        replyId: null,
        teamId: stream.teamId,
      });
      expect(scheduled?.options.delay).toBe(5000);
      expect(post.createdAt.getTime()).toBe(decodeUlidTime(scheduled?.idempotencyKey ?? ""));
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "answers invalid_token for a bad token and for an unknown stream without analytics",
    Effect.fn(function* () {
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const request = { body: JSON.stringify({ body: "hi" }) };
      const badToken = yield* client.post(appStreamHookPath(stream.id, "not-the-token"), request);
      const unknown = yield* client.post(appStreamHookPath(createId(), stream.token), request);
      const rejected = yield* capturedEvents("app_stream_event_rejected");

      expect(badToken.status).toBe(403);
      expect(unknown.status).toBe(403);
      expect(yield* json(badToken)).toEqual({
        ok: false,
        error: "invalid_token",
        message: "This stream URL isn't valid.",
      });
      expect(yield* json(unknown)).toMatchObject({ ok: false, error: "invalid_token" });
      expect(rejected).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "answers stream_revoked once the token verifies without analytics",
    Effect.fn(function* () {
      const client = yield* makeHookClient;

      const stream = yield* createStream({ revokedAt: new Date() });
      const response = yield* client.post(stream.path, { body: JSON.stringify({ body: "hi" }) });

      expect(response.status).toBe(410);
      expect(yield* json(response)).toMatchObject({ ok: false, error: "stream_revoked" });
      expect(yield* capturedEvents("app_stream_event_rejected")).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "rate limits one stream past sixty events a minute",
    Effect.fn(function* () {
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const responses = yield* Effect.forEach(
        Array.range(1, 61),
        () => client.post(stream.path, { body: "{" }),
        { concurrency: "unbounded" },
      );
      const limited = Array.filter(responses, (response) => response.status === 429);

      expect(
        Array.sort(
          Array.map(responses, (response) => response.status),
          Order.number,
        ),
      ).toEqual([...Array.replicate(400, 60), 429]);
      expect(Number(limited[0]?.headers.get("retry-after"))).toBeGreaterThan(0);
      expect(yield* json(limited[0] as Response)).toMatchObject({
        ok: false,
        error: "rate_limited",
        retry_after_seconds: expect.any(Number),
      });
      expect(
        Array.map(
          yield* capturedEvents("app_stream_event_rejected"),
          ({ properties }) => properties?.reason,
        ),
      ).toEqual(Array.replicate("invalid_json", 60));
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "captures payload rejections with a snake_case reason",
    Effect.fn(function* () {
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const response = yield* client.post(stream.path, { body: "{" });
      const rejected = yield* capturedEvents("app_stream_event_rejected");

      expect(response.status).toBe(400);
      expect(rejected.map(({ properties }) => properties)).toEqual([
        expect.objectContaining({ stream_id: stream.id, reason: "invalid_json" }),
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "ingests a GitHub event after a minute of ignored deliveries",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const ignored = yield* Effect.forEach(
        Array.range(1, 60),
        () =>
          client.post(stream.path, {
            body: JSON.stringify(issueCommentEdited),
            headers: { "x-github-event": "issue_comment" },
          }),
        { concurrency: "unbounded" },
      );
      const payload = JSON.stringify(pullRequestOpened);
      const response = yield* client.post(stream.path, {
        body: payload,
        headers: {
          "x-github-event": "pull_request",
          "x-github-delivery": createId(),
          "x-hub-signature-256": yield* Effect.promise(() => sign(stream.token, payload)),
        },
      });

      expect(Array.map(ignored, ({ status }) => status)).toEqual(Array.replicate(202, 60));
      expect(response.status).toBe(200);
      expect(yield* json(response)).toMatchObject({ ok: true, created: true });
      expect(yield* db.teamMessageBoardPost.count({ where: { appStreamId: stream.id } })).toBe(1);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "parses a body without X-GitHub-Event on the same URL as a generic event",
    Effect.fn(function* () {
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const response = yield* client.post(stream.path, { body: JSON.stringify(pullRequestOpened) });
      const rejected = yield* capturedEvents("app_stream_event_rejected");

      expect(response.status).toBe(400);
      expect(yield* json(response)).toMatchObject({
        ok: false,
        error: "invalid_payload",
        message:
          "The body isn't a recognized event. GitHub webhooks need the X-GitHub-Event header.",
      });
      expect(rejected.map(({ properties }) => properties?.reason)).toEqual([
        "unrecognized_payload",
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "parses a body with X-GitHub-Event on the same URL as a GitHub event",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const response = yield* client.post(stream.path, {
        body: JSON.stringify(pullRequestOpened),
        headers: { "x-github-event": "pull_request" },
      });
      const body = yield* json(response);
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: body.conversation_id },
      });
      const [created] = yield* capturedEvents("app_conversation_created");

      expect(response.status).toBe(200);
      expect(post.appThreadKey).toBe("acme/api#42");
      expect(created?.properties).toMatchObject({ format: "github" });
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "records the last delivery failure for a verified stream",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const response = yield* client.post(stream.path, { body: "{" });
      const failed = yield* db.appStream.findUniqueOrThrow({ where: { id: stream.id } });

      expect(response.status).toBe(400);
      expect(failed.lastFailureAt).not.toBeNull();
      expect(failed.lastFailureReason).toBe("invalid_json");
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "records rate_limited as the last delivery failure",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      yield* Effect.forEach(Array.range(1, 60), () => client.post(stream.path, { body: "{" }), {
        concurrency: "unbounded",
      });
      const limited = yield* client.post(stream.path, { body: "{" });
      const failed = yield* db.appStream.findUniqueOrThrow({ where: { id: stream.id } });

      expect(limited.status).toBe(429);
      expect(failed.lastFailureAt).not.toBeNull();
      expect(failed.lastFailureReason).toBe("rate_limited");
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "records no delivery failure for an invalid token",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const response = yield* client.post(appStreamHookPath(stream.id, "not-the-token"), {
        body: "{",
      });
      const untouched = yield* db.appStream.findUniqueOrThrow({ where: { id: stream.id } });

      expect(response.status).toBe(403);
      expect(untouched.lastFailureAt).toBeNull();
      expect(untouched.lastFailureReason).toBeNull();
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "keeps the last delivery failure after a later accepted event",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      yield* client.post(stream.path, { body: "{" });
      const failed = yield* db.appStream.findUniqueOrThrow({ where: { id: stream.id } });
      const accepted = yield* client.post(stream.path, { body: JSON.stringify({ body: "hi" }) });
      const after = yield* streamClock(stream.id);

      expect(accepted.status).toBe(200);
      expect(after.lastFailureAt).toEqual(failed.lastFailureAt);
      expect(after.lastFailureReason).toBe("invalid_json");
      expect(after.lastEventAt?.getTime()).toBeGreaterThanOrEqual(
        failed.lastFailureAt?.getTime() ?? Number.POSITIVE_INFINITY,
      );
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "refuses payloads over 256 KB by header and by body",
    Effect.fn(function* () {
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const declared = yield* client.post(stream.path, {
        body: JSON.stringify({ body: "hi" }),
        headers: { "content-length": "300000" },
      });
      const actual = yield* client.post(stream.path, {
        body: JSON.stringify({ body: "x".repeat(270_000) }),
      });

      expect(declared.status).toBe(413);
      expect(actual.status).toBe(413);
      expect(yield* json(actual)).toMatchObject({ ok: false, error: "payload_too_large" });
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "detects a Slack payload in JSON and in a form-encoded payload field",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const slackJson = yield* client.post(stream.path, {
        body: JSON.stringify({ text: "*Deploy* finished", channel: "#ops" }),
      });
      const slackForm = yield* client.post(stream.path, {
        body: formEncodedFixture.body,
        contentType: formEncodedFixture.contentType,
      });
      const formBody = yield* json(slackForm);
      const formPost = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: formBody.conversation_id },
        include: { author: true },
      });
      const formats = Array.map(
        yield* capturedEvents("app_conversation_created"),
        ({ properties }) => properties?.format,
      );

      expect(slackJson.status).toBe(200);
      expect(slackForm.status).toBe(200);
      expect(formPost.author.displayName).toBe("backup-bot");
      expect(formats).toEqual(["slack", "slack"]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "appends to an unpromoted thread without notifying the circle",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const first = yield* client.post(stream.path, {
        body: JSON.stringify({ body: "Build started", thread_key: "build-9" }),
      });
      const second = yield* client.post(stream.path, {
        body: JSON.stringify({ body: "Build passed", thread_key: "build-9" }),
      });
      const firstBody = yield* json(first);
      const secondBody = yield* json(second);
      const activity = yield* db.teamMessageBoardActivity.count({
        where: { postId: firstBody.conversation_id },
      });
      const comment = yield* db.teamMessageBoardPostComment.findFirstOrThrow({
        where: { postId: firstBody.conversation_id },
      });

      expect(second.status).toBe(200);
      expect(secondBody).toMatchObject({
        conversation_id: firstBody.conversation_id,
        created: false,
      });
      expect(activity).toBe(0);
      expect(yield* scheduledJobIds).toContain("sync-comment-to-meilisearch");
      expect(yield* scheduledJobIds).not.toContain("create-comment-notifications");
      expect(yield* capturedEvents("app_conversation_created")).toHaveLength(1);
      expect((yield* appStreamActivity).map(({ payload }) => payload)).toEqual([
        expect.objectContaining({ postId: firstBody.conversation_id, replyId: null }),
        expect.objectContaining({ postId: firstBody.conversation_id, replyId: comment.id }),
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "notifies the circle with the app actor when appending to a promoted thread",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const first = yield* client.post(stream.path, {
        body: JSON.stringify({ body: "Incident opened", thread_key: "inc-1" }),
      });
      const { conversation_id: postId } = yield* json(first);
      yield* promote(postId, stream.teamId);
      const second = yield* client.post(stream.path, {
        body: JSON.stringify({ body: "Incident resolved", thread_key: "inc-1" }),
      });
      const comment = yield* db.teamMessageBoardPostComment.findFirstOrThrow({
        where: { postId },
      });
      const notifications = Array.filter(
        yield* jobs.getScheduledJobs,
        ({ jobId }) => jobId === "create-comment-notifications",
      );

      expect(second.status).toBe(200);
      expect(notifications).toEqual([
        expect.objectContaining({
          payload: { actorId: comment.authorId, commentId: comment.id, mentionedMemberIds: [] },
          idempotencyKey: comment.id,
        }),
      ]);
      expect(yield* scheduledJobIds).toContain("extract-post-memories");
      expect((yield* appStreamActivity).map(({ payload }) => payload)).toEqual([
        expect.objectContaining({ postId, replyId: null }),
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "creates a titled conversation from a GitHub pull request",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const payload = JSON.stringify(pullRequestOpened);
      const response = yield* client.post(stream.path, {
        body: payload,
        headers: {
          "x-github-event": "pull_request",
          "x-github-delivery": createId(),
          "x-hub-signature-256": yield* Effect.promise(() => sign(stream.token, payload)),
        },
      });
      const body = yield* json(response);
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: body.conversation_id },
      });

      expect(response.status).toBe(200);
      expect(body.created).toBe(true);
      expect(post.aiGeneratedTitle).toBe("#42 Add rate limiting to the ingest route");
      expect(post.appThreadKey).toBe("acme/api#42");
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "acknowledges GitHub pings and ignored actions without a conversation",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const pinged = yield* client.post(stream.path, {
        body: JSON.stringify(ping),
        headers: { "x-github-event": "ping" },
      });
      const ignored = yield* client.post(stream.path, {
        body: JSON.stringify(issueCommentEdited),
        headers: { "x-github-event": "issue_comment" },
      });
      const touched = yield* streamClock(stream.id);

      expect(pinged.status).toBe(200);
      expect(yield* json(pinged)).toEqual({ ok: true, ignored: "ping" });
      expect(ignored.status).toBe(202);
      expect(yield* json(ignored)).toEqual({ ok: true, ignored: "issue_comment.edited" });
      expect(touched.lastEventAt).not.toBeNull();
      expect(touched.eventCount).toBe(0);
      expect(yield* db.teamMessageBoardPost.count({ where: { appStreamId: stream.id } })).toBe(0);
      expect(yield* appStreamActivity).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "refuses a GitHub delivery with a bad signature and records it",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const payload = JSON.stringify(pullRequestOpened);
      const response = yield* client.post(stream.path, {
        body: payload,
        headers: {
          "x-github-event": "pull_request",
          "x-hub-signature-256": yield* Effect.promise(() => sign("another-secret", payload)),
        },
      });

      const failed = yield* db.appStream.findUniqueOrThrow({ where: { id: stream.id } });

      expect(response.status).toBe(403);
      expect(yield* json(response)).toEqual({
        ok: false,
        error: "invalid_token",
        message:
          "The X-Hub-Signature-256 header doesn't match this URL's token. Leave the GitHub webhook secret empty.",
      });
      expect(failed.lastFailureAt).not.toBeNull();
      expect(failed.lastFailureReason).toBe("invalid_signature");
      expect(yield* db.teamMessageBoardPost.count({ where: { appStreamId: stream.id } })).toBe(0);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "accepts a GitHub delivery with a matching signature and records no failure",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const payload = JSON.stringify(pullRequestOpened);
      const response = yield* client.post(stream.path, {
        body: payload,
        headers: {
          "x-github-event": "pull_request",
          "x-hub-signature-256": yield* Effect.promise(() => sign(stream.token, payload)),
        },
      });
      const accepted = yield* db.appStream.findUniqueOrThrow({ where: { id: stream.id } });

      expect(response.status).toBe(200);
      expect(accepted.lastFailureAt).toBeNull();
      expect(accepted.lastFailureReason).toBeNull();
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "ingests a Reintersect body sent with a stray X-GitHub-Event header",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const response = yield* client.post(stream.path, {
        body: JSON.stringify({ title: "Deploy finished", body: "All checks passed." }),
        headers: { "x-github-event": "foo" },
      });
      const body = yield* json(response);
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: body.conversation_id },
      });
      const [created] = yield* capturedEvents("app_conversation_created");

      expect(response.status).toBe(200);
      expect(body).toMatchObject({ ok: true, created: true });
      expect(post.appStreamId).toBe(stream.id);
      expect(created?.properties).toMatchObject({ format: "reintersect" });
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "ignores a GitHub event it doesn't render",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const response = yield* client.post(stream.path, {
        body: JSON.stringify({
          action: "created",
          starred_at: "2026-09-25T10:00:00Z",
          repository: { id: 1, name: "api", full_name: "acme/api" },
          sender: { login: "octocat", id: 1 },
        }),
        headers: { "x-github-event": "star" },
      });

      expect(response.status).toBe(202);
      expect(yield* json(response)).toEqual({ ok: true, ignored: "star.created" });
      expect(yield* db.teamMessageBoardPost.count({ where: { appStreamId: stream.id } })).toBe(0);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "records a failure newer than an accepted event that ran ahead of the clock",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const lastEventAt = new Date(Date.now() + 5000);
      yield* seedStreamClock(stream.id, lastEventAt);
      const response = yield* client.post(stream.path, { body: "{" });
      const failed = yield* db.appStream.findUniqueOrThrow({ where: { id: stream.id } });

      expect(response.status).toBe(400);
      expect(failed.lastFailureAt?.getTime()).toBeGreaterThan(lastEventAt.getTime());
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "replays an idempotent event with the identical body and ingests it once",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const request = {
        body: JSON.stringify({ body: "Nightly export done", idempotency_key: "export-2026-09-24" }),
      };
      const first = yield* client.post(stream.path, request);
      const replay = yield* client.post(stream.path, request);
      const firstText = yield* Effect.promise(() => first.text());
      const replayText = yield* Effect.promise(() => replay.text());

      expect(replay.status).toBe(200);
      expect(replayText).toBe(firstText);
      expect(yield* db.teamMessageBoardPost.count({ where: { appStreamId: stream.id } })).toBe(1);
      expect((yield* streamClock(stream.id)).eventCount).toBe(1);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "accepts the event when analytics delivery fails",
    Effect.fn(function* () {
      const posthog = yield* PosthogTest;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      yield* posthog.failCaptures;
      const response = yield* client.post(stream.path, { body: JSON.stringify({ body: "hi" }) });

      expect(response.status).toBe(200);
      expect(yield* json(response)).toMatchObject({ ok: true, created: true });
      expect(yield* posthog.getCaptureAttempts).not.toHaveLength(0);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "accepts the event when the stream activity enqueue fails",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient.pipe(
        Effect.provideService(Notifications, (() =>
          Effect.fail(
            new AddNotificationError({ originalError: Option.none() }),
          )) as unknown as Notifications),
      );

      const stream = yield* createStream();
      const response = yield* client.post(stream.path, { body: JSON.stringify({ body: "hi" }) });

      expect(response.status).toBe(200);
      expect(yield* json(response)).toMatchObject({ ok: true, created: true });
      expect(yield* db.teamMessageBoardPost.count({ where: { appStreamId: stream.id } })).toBe(1);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "leaves a conversation's last app event alone on a GitHub ping",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const accepted = yield* client.post(stream.path, { body: JSON.stringify({ body: "hi" }) });
      const conversation = yield* db.teamMessageBoardPost.findFirstOrThrow({
        where: { appStreamId: stream.id },
        select: { id: true },
      });
      const before = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: conversation.id },
      });
      const pinged = yield* client.post(stream.path, {
        body: JSON.stringify(ping),
        headers: { "x-github-event": "ping" },
      });
      const after = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: conversation.id },
      });

      expect(accepted.status).toBe(200);
      expect(pinged.status).toBe(200);
      expect(before.lastAppEventAt).not.toBeNull();
      expect(after).toEqual(before);
      expect((yield* streamClock(stream.id)).eventCount).toBe(1);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "never moves lastEventAt backwards on a GitHub ping",
    Effect.fn(function* () {
      const client = yield* makeHookClient;

      const stream = yield* createStream();
      const future = new Date(Date.now() + 60_000);
      yield* seedStreamClock(stream.id, future);
      const pinged = yield* client.post(stream.path, {
        body: JSON.stringify(ping),
        headers: { "x-github-event": "ping" },
      });
      const touched = yield* streamClock(stream.id);

      expect(pinged.status).toBe(200);
      expect(touched.lastEventAt).toEqual(future);
    }, Effect.provide(createTestLayer())),
  );
});
