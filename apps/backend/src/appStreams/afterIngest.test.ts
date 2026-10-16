import type { AppStreamHookStream } from "./afterIngest.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { Notifications } from "@reintersect/background-jobs";
import { AddNotificationError, BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Effect, Exit, Layer, Logger, Option } from "effect";
import { createServerTestLayer, MockConfigProvider } from "#__test__/index";
import { afterIngest } from "./afterIngest.ts";
import { AppStreamEventBody } from "./types.ts";

const STREAM = {
  id: "stream_1",
  teamId: "team_1",
  avatarKey: null,
  avatarUrl: null,
  avatarToolkitSlug: null,
  delivery: "digest",
  team: { slug: "releases", orgId: "org_1" },
  createdByMember: null,
} as const;

const EVENT = {
  source: "reintersect",
  title: Option.none(),
  body: AppStreamEventBody.Markdown({ markdown: "Deploy finished" }),
  threadKey: Option.none(),
  persona: { displayName: Option.none(), avatarUrl: Option.none() },
  idempotencyKey: Option.none(),
} as const;

const LINEAR_EVENT = {
  ...EVENT,
  body: AppStreamEventBody.Markdown({ markdown: "Closed https://linear.app/acme/issue/ENG-1" }),
};

const RESULT = {
  postId: "post_1",
  commentId: Option.none(),
  created: true,
  promoted: false,
  engaged: false,
  actorId: "actor_1",
  eventId: "event_1",
  teamId: "team_1",
};

interface CapturedLog {
  readonly level: string;
  readonly message: unknown;
}

const captureLogs = (logs: CapturedLog[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    }),
  );

const ServerLayer = createServerTestLayer({ seed: true });

const notificationsLayer = (notify: () => Effect.Effect<never, AddNotificationError>) =>
  Layer.merge(ServerLayer, Layer.succeed(Notifications, notify as unknown as Notifications));

const createStream = Effect.fn("test.createStream")(function* (
  avatar: Partial<Pick<AppStreamHookStream, "avatarKey" | "avatarUrl" | "avatarToolkitSlug">>,
) {
  const db = yield* PrismaService;

  const team = yield* db.team.create({
    data: {
      id: createId(),
      name: "Releases",
      emoji: "📦",
      slug: createId(),
      orgId: REINTERSECT_ORG_ID,
    },
  });
  const stream = yield* db.appStream.create({
    data: { id: createId(), teamId: team.id, name: "Deploy bot", ...avatar },
  });

  return {
    ...stream,
    team: { slug: team.slug, orgId: team.orgId },
    createdByMember: null,
  } satisfies AppStreamHookStream;
});

const readAvatar = Effect.fn("test.readAvatar")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.appStream.findUniqueOrThrow({
    where: { id },
    select: { avatarKey: true, avatarUrl: true, avatarToolkitSlug: true },
  });
});

const withServerLayer = <A, E>(
  effect: Effect.Effect<A, E, Layer.Layer.Success<typeof ServerLayer>>,
) => effect.pipe(Effect.provide(ServerLayer), Effect.withConfigProvider(MockConfigProvider));

describe("afterIngest", () => {
  it.effect("logs a failed stream activity enqueue with the stream id and continues", () =>
    Effect.gen(function* () {
      const logs: CapturedLog[] = [];

      yield* afterIngest({ stream: STREAM, event: EVENT, result: RESULT }).pipe(
        Effect.provide(
          Layer.merge(
            notificationsLayer(() =>
              Effect.fail(new AddNotificationError({ originalError: Option.none() })),
            ),
            captureLogs(logs),
          ),
        ),
        Effect.withConfigProvider(MockConfigProvider),
      );

      expect(logs).toContainEqual({
        level: "WARN",
        message: [
          "Failed to schedule the app stream activity",
          expect.objectContaining({ streamId: STREAM.id }),
        ],
      });
    }),
  );

  it.effect("lets a stream activity enqueue defect propagate", () =>
    Effect.gen(function* () {
      const exit = yield* afterIngest({ stream: STREAM, event: EVENT, result: RESULT }).pipe(
        Effect.provide(notificationsLayer(() => Effect.die("queue client crashed"))),
        Effect.withConfigProvider(MockConfigProvider),
        Effect.exit,
      );

      expect(exit).toStrictEqual(Exit.die("queue client crashed"));
    }),
  );

  it.effect.each([
    { name: "an unengaged conversation", engaged: false, extractions: 0 },
    { name: "an engaged conversation", engaged: true, extractions: 1 },
  ])("schedules memory extraction for $name only when engaged", ({ engaged, extractions }) =>
    withServerLayer(
      Effect.gen(function* () {
        const jobs = yield* BackgroundJobsTest;

        yield* afterIngest({ stream: STREAM, event: EVENT, result: { ...RESULT, engaged } });

        const scheduled = yield* jobs.getScheduledJobs;

        expect(scheduled.filter(({ jobId }) => jobId === "extract-post-memories")).toHaveLength(
          extractions,
        );
      }),
    ),
  );

  it.effect("adopts the detected toolkit logo for a stream without an avatar", () =>
    withServerLayer(
      Effect.gen(function* () {
        const stream = yield* createStream({});

        yield* afterIngest({ stream, event: LINEAR_EVENT, result: RESULT });

        expect(yield* readAvatar(stream.id)).toStrictEqual({
          avatarKey: null,
          avatarUrl: null,
          avatarToolkitSlug: "linear",
        });
      }),
    ),
  );

  it.effect.each([
    { avatarKey: "app-streams/avatar.png" },
    { avatarUrl: "https://example.com/bot.png" },
    { avatarToolkitSlug: "sentry" },
  ])("leaves a stream with an avatar untouched (%o)", (avatar) =>
    withServerLayer(
      Effect.gen(function* () {
        const stream = yield* createStream(avatar);

        yield* afterIngest({ stream, event: LINEAR_EVENT, result: RESULT });

        expect(yield* readAvatar(stream.id)).toStrictEqual({
          avatarKey: null,
          avatarUrl: null,
          avatarToolkitSlug: null,
          ...avatar,
        });
      }),
    ),
  );

  it.effect("never gives an installed app's stream a toolkit logo", () =>
    withServerLayer(
      Effect.gen(function* () {
        const stream = yield* createStream({});

        yield* afterIngest({
          stream,
          event: { ...LINEAR_EVENT, source: "app" },
          result: RESULT,
        });

        expect((yield* readAvatar(stream.id)).avatarToolkitSlug).toBeNull();
      }),
    ),
  );

  it.effect("writes nothing when no toolkit is detected", () =>
    withServerLayer(
      Effect.gen(function* () {
        const stream = yield* createStream({});

        yield* afterIngest({ stream, event: EVENT, result: RESULT });

        expect((yield* readAvatar(stream.id)).avatarToolkitSlug).toBeNull();
      }),
    ),
  );
});
