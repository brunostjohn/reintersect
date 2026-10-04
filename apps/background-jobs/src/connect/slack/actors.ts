import type { SlackBotUser } from "@reintersect/effect/services";
import type { SlackOrigin } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { classifyDeliveryFailure, Slack } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Match, Option, String } from "effect";
import { SLACK_PROFILE_REFRESH } from "#connect/slack/types";
import { ConnectApplyRateLimitedError, ConnectApplyRetryableError } from "#connect/types";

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

export const resolveSlackActor = Effect.fn("connect.slack.resolveActor")(function* ({
  sourcePeerId,
  slack,
  slackUserId,
}: ResolveSlackActorOptions) {
  const db = yield* PrismaService;
  const client = yield* Slack;

  const now = yield* Clock.currentTimeMillis;
  const key = { sourcePeerId_externalUserId: { sourcePeerId, externalUserId: slackUserId } };
  const existing = yield* db.actor
    .findUnique({ where: key, select: { id: true, profileRefreshedAt: true } })
    .pipe(Effect.map(Option.fromNullable));
  const fresh = Option.filter(
    existing,
    ({ profileRefreshedAt }) =>
      profileRefreshedAt !== null &&
      now - profileRefreshedAt.getTime() < Duration.toMillis(SLACK_PROFILE_REFRESH),
  );

  if (Option.isSome(fresh)) return { id: fresh.value.id };

  const saveProfile = ({ externalEmail, ...shown }: SlackActorProfile) => {
    const profile = {
      ...shown,
      externalWorkspaceName: slack.installation.slackTeamName,
      profileRefreshedAt: new Date(now),
    };

    return db.actor.upsert({
      where: key,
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
  };

  const unresolved = (error: Parameters<typeof classifyDeliveryFailure>[0]) =>
    Option.match(existing, {
      onSome: ({ id }) =>
        Effect.logWarning("Keeping a stale Slack profile", { sourcePeerId }).pipe(
          Effect.as({ id }),
        ),
      onNone: () =>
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
                  saveProfile({ displayName: slackUserId, avatarUrl: null, externalEmail: null }),
                ),
              ),
            peerTerminal: ({ code }) => Effect.fail(new ConnectApplyRetryableError({ code })),
            retryable: ({ code }) => Effect.fail(new ConnectApplyRetryableError({ code })),
          }),
        ),
    });

  return yield* client.userInfo({ token: slack.token, userId: slackUserId }).pipe(
    Effect.flatMap((profile) =>
      saveProfile({
        displayName: profileName(profile),
        avatarUrl: Option.getOrNull(profile.avatarUrl),
        externalEmail: Option.getOrNull(profile.email),
      }),
    ),
    Effect.catchTags({
      SlackApiError: unresolved,
      SlackTokenInvalidError: unresolved,
      SlackRateLimitedError: unresolved,
    }),
  );
});

export const mentionedPeople = Effect.fn("connect.slack.mentionedPeople")(function* (
  sourcePeerId: string,
  slackUserIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const actors = yield* db.actor.findMany({
    where: { sourcePeerId, externalUserId: { in: Array.fromIterable(slackUserIds) } },
    select: { externalUserId: true, displayName: true },
  });

  return new Map(
    Array.filterMap(actors, ({ externalUserId, displayName }) =>
      Option.all([Option.fromNullable(externalUserId), Option.fromNullable(displayName)]).pipe(
        Option.map(([id, name]) => [id, { displayName: name }] as const),
      ),
    ),
  );
});
