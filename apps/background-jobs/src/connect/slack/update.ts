import type { SlackOutgoingRendering } from "#connect/slack/outgoingRendering";
import type { Outgoing } from "#connect/slack/render";
import type { SlackDeliveryContext } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import { Effect, Option, pipe } from "effect";
import { chatReplica } from "#connect/replicas";
import { isMessageGone } from "#connect/slack/botMessage";
import {
  isContentRefusal,
  isInvalidBlocks,
  isRenderedHash,
  renderOutgoing,
} from "#connect/slack/outgoingRendering";
import { ApplyOutcome } from "#connect/types";

const skipped = (reason: string) => ApplyOutcome.skipped({ reason });

export const updateOnSlack = Effect.fn("connect.slack.update")(function* (
  context: SlackDeliveryContext,
  outgoing: Outgoing,
) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const replica = yield* chatReplica({
    sourcePeerId: context.sourcePeer.id,
    targetPeerId: context.targetPeer.id,
    originRowId: outgoing.originRowId,
  });
  const live = pipe(
    replica,
    Option.filter(({ state }) => state === "live"),
    Option.flatMap(({ chatMessageId, ...row }) =>
      Option.map(Option.fromNullable(chatMessageId), (ts) => ({ ...row, ts })),
    ),
  );

  if (Option.isNone(live)) return skipped("not_mirrored");

  const renderings = yield* renderOutgoing({ context, outgoing });

  if (isRenderedHash(renderings, live.value.contentHash)) return skipped("unchanged");

  const edit = (rendering: SlackOutgoingRendering) =>
    slack
      .updateMessage({
        token: context.token,
        channelId: context.channelId,
        ts: live.value.ts,
        text: rendering.text,
        blocks: rendering.blocks,
      })
      .pipe(Effect.as(Option.some(rendering.hash)));
  const updated = yield* edit(renderings.full).pipe(
    Effect.catchIf(
      (error) => isInvalidBlocks(error) && renderings.full.hash !== renderings.safe.hash,
      () =>
        Effect.logWarning("Slack refused the card blocks, editing with the plain rendering").pipe(
          Effect.zipRight(edit(renderings.safe)),
        ),
    ),
    Effect.catchIf(isContentRefusal, () =>
      Effect.logWarning("Slack refused the message, editing with its stand-in").pipe(
        Effect.zipRight(edit(renderings.standIn)),
      ),
    ),
    Effect.catchIf(isMessageGone, () => Effect.succeedNone),
  );

  if (Option.isNone(updated)) return skipped("remote_missing");

  yield* db.connectReplica.update({
    where: { id: live.value.id },
    data: { contentHash: updated.value },
  });

  return ApplyOutcome.delivered();
});
