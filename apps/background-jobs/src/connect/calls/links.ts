import type { CallSource } from "#connect/calls/source";
import type { ApplyConnection } from "#connect/reintersect/types";
import {
  connectCallAnchorId,
  connectCallRecapUrl,
  connectViewUrl,
} from "@reintersect/effect/schema";
import { deriveConnectKey, shareUrl } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { conversationViewUrl, hostMirrorPostId } from "#connect/slack/render";

export interface CallLinkOptions {
  readonly connection: ApplyConnection;
  readonly sourcePeerId: string;
  readonly call: Pick<CallSource, "id" | "postId">;
}

export const callViewUrl = ({ connection, sourcePeerId, call }: CallLinkOptions) =>
  conversationViewUrl({ connection, sourcePeerId, rootPostId: call.postId }).pipe(
    Effect.map((url) => `${url}#${connectCallAnchorId(call.id)}`),
  );

export const callRecapUrl = Effect.fn("connect.calls.recapUrl")(function* ({
  connection,
  sourcePeerId,
  call,
}: CallLinkOptions) {
  const key = deriveConnectKey({ nonce: connection.linkNonce, connectionId: connection.id });
  const hostPostId = yield* Effect.if(sourcePeerId === connection.hostPeerId, {
    onTrue: () => Effect.succeedSome(call.postId),
    onFalse: () => hostMirrorPostId({ connection, rootPostId: call.postId }),
  });

  return Option.match(hostPostId, {
    onNone: () => connectViewUrl({ shareUrl, connectionId: connection.id, key }),
    onSome: (postId) =>
      connectCallRecapUrl({ shareUrl, connectionId: connection.id, key, postId, callId: call.id }),
  });
});
