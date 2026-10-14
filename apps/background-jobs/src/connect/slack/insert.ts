import type { ApplyConnection } from "#connect/reintersect/types";
import type { SlackOutgoingRendering } from "#connect/slack/outgoingRendering";
import type { Outgoing } from "#connect/slack/render";
import type { SlackDeliveryContext, SlackPlacement } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, Slack } from "@reintersect/effect/services";
import { Effect, Either, Option } from "effect";
import { chatReplica } from "#connect/replicas";
import { slackAuthor } from "#connect/slack/names";
import {
  isContentRefusal,
  isInvalidBlocks,
  renderOutgoing,
} from "#connect/slack/outgoingRendering";
import {
  adoptEcho,
  adoptLandedEcho,
  prepareMirror,
  withMirrorMarker,
} from "#connect/slack/reconcile";
import { slackPlacement } from "#connect/slack/threads";
import { ApplyOutcome } from "#connect/types";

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

export const settleExistingSlackMirror = Effect.fn("connect.slack.settleExisting")(function* (
  context: SlackDeliveryContext,
  outgoing: Outgoing,
) {
  const { delivery, sourcePeer, targetPeer } = context;
  const existing = yield* chatReplica({
    sourcePeerId: sourcePeer.id,
    targetPeerId: targetPeer.id,
    originRowId: outgoing.originRowId,
  });

  if (Option.exists(existing, ({ chatMessageId }) => chatMessageId !== null)) {
    return Option.some(ApplyOutcome.skipped({ reason: "already_applied" }));
  }

  const adopted = yield* Effect.transposeMapOption(existing, ({ id }) =>
    adoptEcho({
      delivery,
      installationId: context.installationId,
      channelId: context.channelId,
      replicaId: id,
    }),
  );

  if (!Option.getOrElse(adopted, () => false)) return Option.none<ApplyOutcome>();

  return Option.some(yield* mirrored(context, outgoing));
});

export const postToSlack = Effect.fn("connect.slack.post")(function* (
  context: SlackDeliveryContext,
  outgoing: Outgoing,
  placement: SlackPlacement,
) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const { delivery, sourcePeer, targetPeer, connection } = context;
  const { threadTs, rootObjectId, parentObjectId } = placement;
  const renderings = yield* renderOutgoing({ context, outgoing });
  const pending = yield* prepareMirror({
    delivery,
    sourcePeerId: sourcePeer.id,
    targetPeerId: targetPeer.id,
    outgoing,
    rootObjectId,
    parentObjectId,
  });
  const landed = yield* adoptLandedEcho({ context, replicaId: pending.id, threadTs });

  if (landed) return yield* mirrored(context, outgoing);

  const author = yield* slackAuthor({ actor: outgoing.author, connection, sourcePeer });
  const post = (rendering: SlackOutgoingRendering) =>
    slack
      .postBotMessage({
        token: context.token,
        channelId: context.channelId,
        text: rendering.text,
        blocks: withMirrorMarker(rendering.blocks, delivery.id),
        threadTs: Option.getOrUndefined(threadTs),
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
    Effect.catchIf(isContentRefusal, () =>
      Effect.logWarning("Slack refused the message, posting its stand-in").pipe(
        Effect.zipRight(post(renderings.standIn)),
      ),
    ),
  );

  yield* db.connectReplica.update({
    where: { id: pending.id },
    data: {
      chatMessageId: posted.ts,
      chatAnchorId: Option.getOrElse(threadTs, () => posted.ts),
      contentHash: posted.hash,
      state: "live",
    },
    select: { id: true },
  });

  return yield* mirrored(context, outgoing);
});

export const insertToSlack = Effect.fn("connect.slack.insert")(function* (
  context: SlackDeliveryContext,
  outgoing: Outgoing,
) {
  const settled = yield* settleExistingSlackMirror(context, outgoing);

  if (Option.isSome(settled)) return settled.value;

  const placement = yield* slackPlacement({ targetPeerId: context.targetPeer.id, outgoing });

  return yield* Either.match(placement, {
    onLeft: (reason) => Effect.succeed(ApplyOutcome.skipped({ reason })),
    onRight: (resolved) => postToSlack(context, outgoing, resolved),
  });
});
