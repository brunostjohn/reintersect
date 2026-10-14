import { isStructuringFollower } from "@reintersect/database/circleChat";
import { TransactionService } from "@reintersect/effect/clientServices";
import { ConnectPeerStateError } from "@reintersect/effect/errors";
import { builder } from "@reintersect/zero";
import { Effect } from "effect";

export interface RefuseGuestConversationDeleteOptions {
  readonly teamId: string;
  readonly postId: string;
}

export const refuseGuestConversationDelete = Effect.fn("circleChat.refuseGuestConversationDelete")(
  function* ({ teamId, postId }: RefuseGuestConversationDeleteOptions) {
    const tx = yield* TransactionService;

    const replica = yield* tx.run(builder.connectReplica.where("postId", "=", postId).one());

    if (replica === undefined) return;

    const ownPeer = yield* tx.run(
      builder.teamConnectionPeer
        .where("teamId", "=", teamId)
        .related("connection", (connection) => connection.related("peers").one())
        .one(),
    );

    if (ownPeer !== undefined && isStructuringFollower({ connectPeer: ownPeer })) {
      return yield* new ConnectPeerStateError({ expected: "host" });
    }
  },
);
