import type { ActorKind } from "@reintersect/database/generatedClient";
import type { ReplyConnectionReachOptions } from "#circleAgent/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { builder } from "@reintersect/zero";
import { Array, Effect, Option } from "effect";

const LOCAL_AUTHOR_KINDS: ReadonlyArray<ActorKind> = ["app", "imported", "agent"];

const staysInWorkspace = ({
  internal,
  rootAuthorKind,
  parentAuthorKind,
}: ReplyConnectionReachOptions) =>
  internal ||
  Option.exists(rootAuthorKind, (kind) => Array.contains(LOCAL_AUTHOR_KINDS, kind)) ||
  Option.exists(parentAuthorKind, (kind) => Array.contains(LOCAL_AUTHOR_KINDS, kind));

export const isConnectedCircle = Effect.fn("circleAgent.isConnectedCircle")(function* (
  teamId: string,
) {
  const tx = yield* TransactionService;

  const peer = yield* tx.run(
    builder.teamConnectionPeer
      .where("teamId", "=", teamId)
      .where("status", "IN", CONNECT_RECEIVING_PEER_STATUSES)
      .related("connection", (connection) =>
        connection
          .related("peers", (peers) => peers.where("status", "IN", CONNECT_RECEIVING_PEER_STATUSES))
          .one(),
      )
      .one(),
  );

  return Option.fromNullable(peer).pipe(
    Option.exists(({ id, connection }) =>
      Array.some(connection?.peers ?? [], (other) => other.id !== id),
    ),
  );
});

export const replySharedAcrossConnection = (options: ReplyConnectionReachOptions) =>
  Effect.if(staysInWorkspace(options), {
    onTrue: () => Effect.succeed(false),
    onFalse: () => isConnectedCircle(options.teamId),
  });
