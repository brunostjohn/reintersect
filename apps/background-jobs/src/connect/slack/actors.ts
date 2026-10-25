import type { SlackBotUser } from "@reintersect/effect/services";
import type { SlackOrigin } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { classifyDeliveryFailure, Slack } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Match, Option, String } from "effect";
import { SLACK_PROFILE_REFRESH } from "#connect/slack/types";
import { ConnectApplyRateLimitedError, ConnectApplyRetryableError } from "#connect/types";
import { linkActorPersons } from "#people/actorPersons";

export interface ResolveSlackActorOptions {
  readonly sourcePeerId: string;
  readonly slack: SlackOrigin;
  readonly slackUserId: string;
}

interface SlackActorProfile {
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly externalEmail: string | null;
}

const profileName = (user: SlackBotUser) =>
  Option.getOrElse(
    Array.findFirst([user.displayName, user.realName, user.name], String.isNonEmpty),
    () => user.id,
  );

const actorKey = ({ sourcePeerId, slackUserId }: ResolveSlackActorOptions) => ({
  sourcePeerId_externalUserId: { sourcePeerId, externalUserId: slackUserId },
});

const saveProfile = Effect.fn("connect.slack.saveActorProfile")(function* (
  options: ResolveSlackActorOptions,
  { externalEmail, ...shown }: SlackActorProfile,
) {
  const db = yield* PrismaService;

  const { sourcePeerId, slack, slackUserId } = options;
  const profile = {
    ...shown,
    externalWorkspaceName: slack.installation.externalWorkspaceName,
    profileRefreshedAt: new Date(yield* Clock.currentTimeMillis),
  };

  const actor = yield* db.actor.upsert({
    where: actorKey(options),
    create: {
      kind: "external",
      sourcePeerId,
      externalUserId: slackUserId,
      ...profile,
      private: { create: { externalEmail } },
    },
    update: {
      ...profile,
      private: { upsert: { create: { externalEmail }, update: { externalEmail } } },
    },
    select: { id: true },
  });

  yield* linkActorPersons([actor.id]).pipe(
    Effect.when(() => externalEmail !== null),
    logAndIgnoreFailure({
      label: "Couldn't link a Slack author to a person",
      context: { sourcePeerId },
    }),
  );

  return actor;
});

const fetchProfile = Effect.fn("connect.slack.fetchActorProfile")(function* (
  options: ResolveSlackActorOptions,
) {
  const client = yield* Slack;

  const profile = yield* client.userInfo({
    token: options.slack.token,
    userId: options.slackUserId,
  });

  return yield* saveProfile(options, {
    displayName: profileName(profile),
    avatarUrl: Option.getOrNull(profile.avatarUrl),
    externalEmail: Option.getOrNull(profile.email),
  });
});

export const resolveSlackActor = Effect.fn("connect.slack.resolveActor")(function* (
  options: ResolveSlackActorOptions,
) {
  const db = yield* PrismaService;

  const { sourcePeerId, slackUserId } = options;
  const existing = yield* db.actor.findUnique({
    where: actorKey(options),
    select: { id: true },
  });

  if (existing !== null) return { id: existing.id };

  const unresolved = (error: Parameters<typeof classifyDeliveryFailure>[0]) =>
    Match.value(classifyDeliveryFailure(error)).pipe(
      Match.discriminatorsExhaustive("kind")({
        rateLimited: ({ retryAfterMs }) =>
          Effect.fail(new ConnectApplyRateLimitedError({ retryAfterMs })),
        rowTerminal: ({ code }) =>
          Effect.logWarning("Mirroring a Slack author without a profile", {
            sourcePeerId,
            code,
          }).pipe(
            Effect.zipRight(
              saveProfile(options, {
                displayName: slackUserId,
                avatarUrl: null,
                externalEmail: null,
              }),
            ),
          ),
        peerTerminal: ({ code }) => Effect.fail(new ConnectApplyRetryableError({ code })),
        retryable: ({ code }) => Effect.fail(new ConnectApplyRetryableError({ code })),
      }),
    );

  return yield* fetchProfile(options).pipe(
    Effect.catchTags({
      SlackApiError: unresolved,
      SlackTokenInvalidError: unresolved,
      SlackRateLimitedError: unresolved,
    }),
  );
});

export const refreshSlackActor = Effect.fn("connect.slack.refreshActor")(function* (
  options: ResolveSlackActorOptions,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const known = yield* db.actor.findUnique({
    where: actorKey(options),
    select: { profileRefreshedAt: true },
  });
  const stale = Option.exists(
    Option.fromNullable(known),
    ({ profileRefreshedAt }) =>
      profileRefreshedAt === null ||
      now - profileRefreshedAt.getTime() >= Duration.toMillis(SLACK_PROFILE_REFRESH),
  );
  const keepStale = () =>
    Effect.logWarning("Keeping a stale Slack profile", { sourcePeerId: options.sourcePeerId });

  yield* Effect.annotateCurrentSpan({ "connect.slack.profileStale": stale });
  yield* Effect.when(
    fetchProfile(options).pipe(
      Effect.catchTags({
        SlackApiError: keepStale,
        SlackTokenInvalidError: keepStale,
        SlackRateLimitedError: keepStale,
      }),
    ),
    () => stale,
  );
});
