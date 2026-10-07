import type { ConnectDelivery } from "@reintersect/database/generatedClient";
import type { Outgoing } from "#connect/slack/render";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Option, pipe, Schema } from "effect";
import { ensureObject, ensureReplica } from "#connect/replicas";

const SLACK_ECHO_CLOCK_SKEW = Duration.minutes(1);

const MirrorEchoPayload = Schema.Struct({
  event: Schema.Struct({ ts: Schema.String, thread_ts: Schema.optional(Schema.String) }),
});

const mirrorBlockId = (deliveryId: bigint) => `rei_mirror_${deliveryId}`;

export const withMirrorMarker = <B extends object>(blocks: ReadonlyArray<B>, deliveryId: bigint) =>
  Array.modify(blocks, 0, (block) => ({ ...block, block_id: mirrorBlockId(deliveryId) }));

export interface PrepareMirrorOptions {
  readonly delivery: ConnectDelivery;
  readonly sourcePeerId: string;
  readonly targetPeerId: string;
  readonly outgoing: Outgoing;
  readonly rootObjectId: string | null;
  readonly parentObjectId: string | null;
}

export const prepareMirror = Effect.fn("connect.slack.prepareMirror")(function* ({
  delivery,
  sourcePeerId,
  targetPeerId,
  outgoing,
  rootObjectId,
  parentObjectId,
}: PrepareMirrorOptions) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const object = yield* ensureObject({
        connectionId: delivery.connectionId,
        originPeerId: sourcePeerId,
        originRowId: outgoing.originRowId,
        kind: outgoing.kind,
        rootObjectId,
        parentObjectId,
      });

      yield* ensureReplica({
        objectId: object.id,
        peerId: sourcePeerId,
        ...(outgoing.kind === "post"
          ? { postId: outgoing.originRowId }
          : { commentId: outgoing.originRowId }),
      });

      return yield* ensureReplica({ objectId: object.id, peerId: targetPeerId });
    }),
  );
});

interface FindMirrorEchoOptions {
  readonly delivery: ConnectDelivery;
  readonly installationId: string;
  readonly channelId: string;
}

const findMirrorEcho = Effect.fn("connect.slack.findMirrorEcho")(function* ({
  delivery,
  installationId,
  channelId,
}: FindMirrorEchoOptions) {
  const db = yield* PrismaService;

  const installation = yield* db.connectChatInstallation.findUnique({
    where: { id: installationId },
    select: { externalWorkspaceId: true, appId: true },
  });
  const receivedSince = new Date(
    delivery.createdAt.getTime() - Duration.toMillis(SLACK_ECHO_CLOCK_SKEW),
  );
  const echo = yield* Effect.transposeMapOption(
    Option.fromNullable(installation),
    ({ externalWorkspaceId, appId }) =>
      db.connectChatEvent.findFirst({
        where: {
          provider: "slack",
          installation: { provider: "slack", externalWorkspaceId, appId },
          receivedAt: { gte: receivedSince },
          AND: [
            { payload: { path: ["event", "channel"], equals: channelId } },
            { payload: { path: ["event", "app_id"], equals: appId } },
            {
              payload: {
                path: ["event", "blocks"],
                array_contains: [{ block_id: mirrorBlockId(delivery.id) }],
              },
            },
          ],
        },
        orderBy: { receivedAt: "asc" },
        select: { payload: true },
      }),
  );

  return pipe(
    echo,
    Option.flatMap(Option.fromNullable),
    Option.flatMap(({ payload }) => Schema.decodeUnknownOption(MirrorEchoPayload)(payload)),
    Option.map(({ event }) => ({
      chatMessageId: event.ts,
      chatAnchorId: event.thread_ts ?? event.ts,
    })),
  );
});

export interface AdoptEchoOptions extends FindMirrorEchoOptions {
  readonly replicaId: string;
}

export const adoptEcho = Effect.fn("connect.slack.adoptEcho")(function* ({
  replicaId,
  ...options
}: AdoptEchoOptions) {
  const db = yield* PrismaService;

  const echo = yield* findMirrorEcho(options);

  yield* Effect.annotateCurrentSpan({ "connect.slack.echoFound": Option.isSome(echo) });
  yield* Effect.transposeMapOption(echo, (mirrored) =>
    db.connectReplica.update({
      where: { id: replicaId },
      data: { ...mirrored, state: "live" },
      select: { id: true },
    }),
  );

  return Option.isSome(echo);
});
