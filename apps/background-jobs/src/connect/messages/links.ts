import type { ApplyConnection } from "#connect/reintersect/types";
import type { Outgoing } from "#connect/slack/render";
import { connectMessageUrl } from "@reintersect/effect/schema";
import { deriveConnectKey, shareUrl } from "@reintersect/effect/utils";
import { Effect, Option, pipe } from "effect";
import { findObject, findReplica } from "#connect/replicas";
import { conversationViewUrl } from "#connect/slack/render";

export interface MessageViewUrlOptions {
  readonly connection: Pick<ApplyConnection, "id" | "linkNonce">;
  readonly messageId: string;
}

export const messageViewUrl = ({ connection, messageId }: MessageViewUrlOptions) =>
  connectMessageUrl({
    shareUrl,
    connectionId: connection.id,
    key: deriveConnectKey({ nonce: connection.linkNonce, connectionId: connection.id }),
    messageId,
  });

export const withUrlSearch = (url: string, search: string) => {
  const target = new URL(url);

  target.search = new URLSearchParams([
    ...new URLSearchParams(search),
    ...target.searchParams,
  ]).toString();

  return target.toString();
};

interface HostMessageIdOptions {
  readonly connection: Pick<ApplyConnection, "hostPeerId">;
  readonly sourcePeerId: string;
  readonly messageId: string;
}

const hostMessageId = Effect.fn("connect.messages.hostMessageId")(function* ({
  connection,
  sourcePeerId,
  messageId,
}: HostMessageIdOptions) {
  if (sourcePeerId === connection.hostPeerId) return Option.some(messageId);

  const object = yield* findObject({ originPeerId: sourcePeerId, originRowId: messageId });
  const copy = yield* Effect.transposeMapOption(
    Option.all({
      objectId: Option.map(object, ({ id }) => id),
      peerId: Option.fromNullable(connection.hostPeerId),
    }),
    findReplica,
  );

  return pipe(
    copy,
    Option.flatten,
    Option.filter(({ state }) => state === "live"),
    Option.flatMap(({ commentId }) => Option.fromNullable(commentId)),
  );
});

export interface OutgoingViewUrlOptions {
  readonly connection: ApplyConnection;
  readonly sourcePeerId: string;
  readonly outgoing: Pick<Outgoing, "kind" | "originRowId" | "rootPostId">;
}

export const outgoingViewUrl = Effect.fn("connect.messages.outgoingViewUrl")(function* ({
  connection,
  sourcePeerId,
  outgoing,
}: OutgoingViewUrlOptions) {
  const messageId = yield* Effect.if(outgoing.kind === "message", {
    onTrue: () => hostMessageId({ connection, sourcePeerId, messageId: outgoing.originRowId }),
    onFalse: () => Effect.succeedNone,
  });

  return yield* Option.match(messageId, {
    onNone: () =>
      conversationViewUrl({ connection, sourcePeerId, rootPostId: outgoing.rootPostId }),
    onSome: (id) => Effect.succeed(messageViewUrl({ connection, messageId: id })),
  });
});
