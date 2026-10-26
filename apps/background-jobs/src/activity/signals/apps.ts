import type {
  ActivitySubjectContext,
  AppStreamProgressSignalSchema,
  IntegrationBlockSignalSchema,
} from "@reintersect/effect/schema";
import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import type { NotifyingBlock } from "#notifications/integrationBlockNotifyContent";
import { PrismaService } from "@reintersect/database";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { Array, Clock, Effect, Match, Option } from "effect";
import { loadActivityFacts } from "#lib/notifications/activityFacts";
import { EMPTY_ACTIVITY_FACTS } from "#lib/notifications/activityFields";
import { dmPartnerOf, loadNotifyingBlock } from "#notifications/integrationBlockNotifyContent";
import { contextOfFacts } from "./conversation";

type IntegrationBlockSignal = typeof IntegrationBlockSignalSchema.Type;

type AppStreamProgressSignal = typeof AppStreamProgressSignalSchema.Type;

interface BlockHost {
  readonly subject: IntegrationBlockSignal["subject"];
  readonly target: string | null;
  readonly context: Effect.Effect<ActivitySubjectContext, unknown, PrismaService>;
}

const conversationContext = (postId: string) =>
  Effect.map(loadActivityFacts("conversation", { postId }), contextOfFacts);

interface HostOfOptions {
  readonly block: NotifyingBlock;
  readonly memberId: string;
  readonly contextOf: (
    postId: string,
  ) => Effect.Effect<ActivitySubjectContext, unknown, PrismaService>;
}

const hostOf = ({ block, memberId, contextOf }: HostOfOptions) =>
  Match.value(block).pipe(
    Match.when(
      { message: Match.defined, messageId: Match.string },
      ({ message, messageId }): Option.Option<BlockHost> =>
        Option.some({
          subject: { kind: "dm", id: dmPartnerOf(message, memberId) },
          target: messageId,
          context: Effect.succeed(contextOfFacts(EMPTY_ACTIVITY_FACTS)),
        }),
    ),
    Match.when(
      { postId: Match.string, teamId: Match.string },
      ({ postId, commentId }): Option.Option<BlockHost> =>
        Option.some({
          subject: { kind: "conversation", id: postId },
          target: commentId,
          context: contextOf(postId),
        }),
    ),
    Match.when(
      { teamId: Match.string, commentId: Match.string },
      ({ teamId, commentId }): Option.Option<BlockHost> =>
        Option.some({
          subject: { kind: "chatMessage", id: commentId },
          target: commentId,
          context: Effect.succeed(
            contextOfFacts({ ...EMPTY_ACTIVITY_FACTS, circleId: Option.some(teamId) }),
          ),
        }),
    ),
    Match.orElse(() => Option.none<BlockHost>()),
  );

interface BlockNotifyPayload {
  readonly blockId?: string | undefined;
  readonly notifyId: string;
}

export const integrationBlockSignals = Effect.fn("activity.signals.integrationBlock")(function* ({
  payload: { blockId, notifyId },
  memberIds,
}: ActivitySignalBuilderInput<BlockNotifyPayload>) {
  const db = yield* PrismaService;

  if (blockId === undefined) return [];

  const block = yield* loadNotifyingBlock(blockId);
  const install = yield* db.integrationBlock.findUnique({
    where: { id: blockId },
    select: { install: { select: { organizationId: true } } },
  });

  if (Option.isNone(block) || install === null) return [];

  const occurredAt = yield* Clock.currentTimeMillis;
  const contextOf = yield* Effect.cachedFunction(conversationContext);

  return yield* Effect.forEach(
    Array.getSomes(
      Array.map(memberIds, (memberId) =>
        Option.map(hostOf({ block: block.value, memberId, contextOf }), (host) => ({
          memberId,
          host,
        })),
      ),
    ),
    ({ memberId, host }) =>
      Effect.map(
        host.context,
        (context): IntegrationBlockSignal => ({
          kind: "integration-block-notify",
          organizationId: install.install.organizationId,
          context,
          subject: host.subject,
          occurrenceKey: `block:${blockId}:${notifyId}`,
          actorId: null,
          occurredAt,
          watchingMemberIds: [],
          audience: [
            {
              memberId,
              reason: "appActivity",
              tier: "worthKnowing",
              verb: null,
              target: host.target,
              readAt: null,
            },
          ],
        }),
      ),
  );
});

interface AppStreamPayload {
  readonly appStreamId: string;
  readonly eventId: string;
}

export const appStreamSignals = Effect.fn("activity.signals.appStream")(function* ({
  payload: { appStreamId, eventId },
  memberIds,
}: ActivitySignalBuilderInput<AppStreamPayload>) {
  const db = yield* PrismaService;

  const stream = yield* db.appStream.findUnique({
    where: { id: appStreamId },
    select: { team: { select: { orgId: true } } },
  });

  if (stream === null) return [];

  const facts = yield* loadActivityFacts("appStream", { appStreamId });

  return [
    {
      kind: "app-stream-activity",
      organizationId: stream.team.orgId,
      context: contextOfFacts(facts),
      subject: { kind: "appStream", id: appStreamId },
      position: { streamKind: "appStream", streamId: appStreamId, key: eventId },
      occurrenceKey: eventId,
      actorId: null,
      occurredAt: decodeUlidTime(eventId),
      watchingMemberIds: [],
      audience: Array.map(memberIds, (memberId) => ({
        memberId,
        reason: "appActivity" as const,
        tier: "worthKnowing" as const,
        verb: "openApp" as const,
        target: null,
        readThroughKey: null,
        repliedThroughKey: null,
      })),
    } satisfies AppStreamProgressSignal,
  ];
});
