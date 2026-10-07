import type { Prisma } from "@reintersect/database/generatedClient";
import { isConnectChatProvider } from "@reintersect/effect/schema";
import { Option, pipe } from "effect";

export const VIEW_REPLICA_SELECT = {
  object: { select: { originPeer: { select: { kind: true, chatChannelName: true } } } },
} satisfies Prisma.ConnectReplicaSelect;

export type ViewReplicaRow = Prisma.ConnectReplicaGetPayload<{
  select: typeof VIEW_REPLICA_SELECT;
}>;

export const viewChatContext = (replica: ViewReplicaRow | null) =>
  pipe(
    Option.fromNullable(replica),
    Option.flatMap(({ object: { originPeer } }) =>
      Option.all({
        provider: Option.liftPredicate(originPeer.kind, isConnectChatProvider),
        originChannelName: Option.fromNullable(originPeer.chatChannelName),
      }),
    ),
  );
