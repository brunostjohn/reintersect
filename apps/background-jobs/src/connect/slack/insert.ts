import type { ApplyConnection } from "#connect/reintersect/types";
import type { SlackOutgoingRendering } from "#connect/slack/outgoingRendering";
import type { Outgoing } from "#connect/slack/render";
import type { SlackDeliveryContext } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, Slack } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { slackAuthor } from "#connect/slack/names";
import { isInvalidBlocks, renderOutgoing } from "#connect/slack/outgoingRendering";
import { adoptEcho, prepareMirror, withMirrorMarker } from "#connect/slack/reconcile";
import { slackReplica, slackThread } from "#connect/slack/threads";
import { ApplyOutcome, CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

const captureMirrored = Effect.fn("connect.slack.captureMirrored")(function* (
  connection: ApplyConnection,
) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const creator = yield* Effect.transposeMapOption(
    Option.fromNullable(connection.createdByMemberId),
    (id) =>
      db.member.findUnique({
        where: { id },
        select: { id: true, userId: true, organizationId: true },
      }),
  );

  yield* Effect.transposeMapOption(Option.flatMap(creator, Option.fromNullable), (member) =>
    analytics
      .forSubject({ memberId: member.id, userId: member.userId, orgId: member.organizationId })
      .capture("connect_conversation_mirrored", {
        target_connection_id: connection.id,
        direction: "outbound",
        peer_kind: "slack",
      }),
  );
});

const mirrored = ({ connection }: SlackDeliveryContext, outgoing: Outgoing) =>
  captureMirrored(connection).pipe(
    Effect.when(() => outgoing.kind === "post"),
    Effect.as(ApplyOutcome.delivered()),
  );

export const insertToSlack = Effect.fn("connect.slack.insert")(function* (
  context: SlackDeliveryContext,
  outgoing: Outgoing,
) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const { delivery, sourcePeer, targetPeer, connection } = context;
  const existing = yield* slackReplica({
    sourcePeerId: sourcePeer.id,
    targetPeerId: targetPeer.id,
    originRowId: outgoing.originRowId,
  });

  if (Option.exists(existing, ({ slackTs }) => slackTs !== null)) {
    return ApplyOutcome.skipped({ reason: "already_applied" });
  }

  const adopted = yield* Effect.transposeMapOption(existing, ({ id }) =>
    adoptEcho({
      delivery,
      installationId: context.installationId,
      channelId: context.channelId,
      replicaId: id,
    }),
  );

  if (Option.getOrElse(adopted, () => false)) return yield* mirrored(context, outgoing);

  const replyThread = yield* Effect.transposeMapOption(
    Option.liftPredicate(outgoing, ({ kind }) => kind === "reply"),
    ({ rootPostId, repliesToId }) =>
      slackThread({ targetPeerId: targetPeer.id, rootPostId, repliesToId }),
  );

  if (Option.exists(replyThread, Option.isNone)) {
    return ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE });
  }

  const thread = Option.flatten(replyThread);
  const threadTs = Option.map(thread, ({ anchorTs }) => anchorTs);
  const renderings = yield* renderOutgoing({ context, outgoing });
  const pending = yield* prepareMirror({
    delivery,
    sourcePeerId: sourcePeer.id,
    targetPeerId: targetPeer.id,
    outgoing,
    rootObjectId: Option.getOrNull(Option.map(thread, ({ rootObjectId }) => rootObjectId)),
    parentObjectId: Option.getOrNull(Option.map(thread, ({ parentObjectId }) => parentObjectId)),
  });
  const author = yield* slackAuthor({ actor: outgoing.author, connection, sourcePeer });
  const post = (rendering: SlackOutgoingRendering) =>
    slack
      .postBotMessage({
        token: context.token,
        channelId: context.channelId,
        text: rendering.text,
        blocks: withMirrorMarker(rendering.blocks, delivery.id),
        threadTs: Option.getOrUndefined(threadTs),
        replyBroadcast: Option.getOrUndefined(Option.map(thread, ({ broadcast }) => broadcast)),
        username: author.username,
        iconUrl: author.iconUrl,
        unfurl: false,
      })
      .pipe(Effect.map((message) => ({ ts: message.ts, hash: rendering.hash })));
  const posted = yield* post(renderings.full).pipe(
    Effect.catchIf(
      (error) => isInvalidBlocks(error) && renderings.full.hash !== renderings.safe.hash,
      () =>
        Effect.logWarning("Slack refused the card blocks, posting the plain rendering").pipe(
          Effect.zipRight(post(renderings.safe)),
        ),
    ),
  );

  yield* db.connectReplica.update({
    where: { id: pending.id },
    data: {
      slackTs: posted.ts,
      slackAnchorTs: Option.getOrElse(threadTs, () => posted.ts),
      contentHash: posted.hash,
      state: "live",
    },
    select: { id: true },
  });

  return yield* mirrored(context, outgoing);
});
