import type { CallStatus } from "@reintersect/database/generatedClient";
import type { SlackToken } from "@reintersect/effect/services";
import type { ApplyConnection } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe } from "effect";
import { callDisplayTitle } from "#calls/display";
import { loadApplyConnection } from "#connect/apply";
import { callViewUrl } from "#connect/calls/links";
import { renderCallSlackCard } from "#connect/calls/slackCard";
import { loadCallSource } from "#connect/calls/source";
import { updateBotMessage } from "#connect/slack/botMessage";
import { slackBotToken } from "#connect/slack/token";

const OPEN_CALL_STATUSES: ReadonlyArray<CallStatus> = ["scheduled", "live"];

export interface RetireOpenCallCardsOptions {
  readonly slackPeerId: string;
  readonly originPeerId?: string;
}

const loadSlackPeer = Effect.fn("connect.calls.retireCards.loadPeer")(function* (
  slackPeerId: string,
) {
  const db = yield* PrismaService;

  const peer = yield* db.teamConnectionPeer.findUnique({
    where: { id: slackPeerId },
    select: { kind: true, connectionId: true, slackChannelId: true, slackInstallationId: true },
  });

  return pipe(
    Option.fromNullable(peer),
    Option.filter(({ kind }) => kind === "slack"),
    Option.flatMap(({ connectionId, slackChannelId, slackInstallationId }) =>
      Option.all({
        connectionId: Option.some(connectionId),
        channelId: Option.fromNullable(slackChannelId),
        installationId: Option.fromNullable(slackInstallationId),
      }),
    ),
  );
});

interface RetireCardOptions {
  readonly connection: ApplyConnection;
  readonly token: SlackToken;
  readonly channelId: string;
  readonly card: {
    readonly id: string;
    readonly slackTs: string;
    readonly contentHash: string | null;
    readonly originPeerId: string;
    readonly originCallId: string;
  };
}

const retireCard = Effect.fn("connect.calls.retireCard")(function* ({
  connection,
  token,
  channelId,
  card,
}: RetireCardOptions) {
  const source = yield* loadCallSource(card.originCallId);
  const open = Option.filter(source, ({ status }) => Array.contains(OPEN_CALL_STATUSES, status));

  if (Option.isNone(open)) return;

  const call = open.value;
  const viewUrl = yield* callViewUrl({ connection, sourcePeerId: card.originPeerId, call });
  const title = yield* callDisplayTitle(call);

  yield* updateBotMessage({
    context: { token, channelId },
    replicaId: card.id,
    ts: card.slackTs,
    contentHash: card.contentHash,
    rendering: renderCallSlackCard({ call, title, viewUrl, joinable: false }),
  });
});

export const retireOpenCallCards = Effect.fn("connect.calls.retireOpenCallCards")(
  function* ({ slackPeerId, originPeerId }: RetireOpenCallCardsOptions) {
    const db = yield* PrismaService;

    const peer = yield* loadSlackPeer(slackPeerId);

    if (Option.isNone(peer)) return;

    const replicas = yield* db.connectReplica.findMany({
      where: {
        peerId: slackPeerId,
        state: "live",
        slackTs: { not: null },
        object: { kind: "call", originPeerId },
      },
      select: {
        id: true,
        slackTs: true,
        contentHash: true,
        object: { select: { originPeerId: true, originRowId: true } },
      },
    });
    const cards = Array.filterMap(replicas, ({ id, slackTs, contentHash, object }) =>
      Option.map(Option.fromNullable(slackTs), (ts) => ({
        id,
        slackTs: ts,
        contentHash,
        originPeerId: object.originPeerId,
        originCallId: object.originRowId,
      })),
    );

    yield* Effect.annotateCurrentSpan({ "connect.openCallCards": cards.length });

    if (!Array.isNonEmptyReadonlyArray(cards)) return;

    const { connectionId, channelId, installationId } = peer.value;
    const token = yield* slackBotToken(installationId);
    const connection = yield* loadApplyConnection(connectionId);

    yield* Effect.forEach(
      cards,
      (card) =>
        retireCard({ connection, token, channelId, card }).pipe(
          logAndIgnoreFailure({
            label: "Could not retire a Slack call card",
            context: { slackPeerId, replicaId: card.id },
          }),
        ),
      { discard: true },
    );
  },
  (effect, options) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Could not retire the open Slack call cards",
        context: { ...options },
      }),
    ),
);

export interface RetireOriginCallCardsOptions {
  readonly connectionId: string;
  readonly originPeerId: string;
}

export const retireOriginCallCards = Effect.fn("connect.calls.retireOriginCallCards")(
  function* ({ connectionId, originPeerId }: RetireOriginCallCardsOptions) {
    const db = yield* PrismaService;

    const slackPeers = yield* db.teamConnectionPeer.findMany({
      where: { connectionId, kind: "slack", status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] } },
      select: { id: true },
    });

    yield* Effect.forEach(
      slackPeers,
      ({ id }) => retireOpenCallCards({ slackPeerId: id, originPeerId }),
      { discard: true },
    );
  },
  (effect, options) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Could not retire the Slack call cards of a disconnected peer",
        context: { ...options },
      }),
    ),
);
