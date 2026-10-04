import type { Prisma } from "@reintersect/database/generatedClient";
import type { ConnectViewResources } from "@reintersect/effect/schema";
import { Option, pipe } from "effect";

type ViewSlackContext = ConnectViewResources["slack"][string];

export const VIEW_REPLICA_SELECT = {
  object: { select: { originPeer: { select: { kind: true, slackChannelName: true } } } },
} satisfies Prisma.ConnectReplicaSelect;

export type ViewReplicaRow = Prisma.ConnectReplicaGetPayload<{
  select: typeof VIEW_REPLICA_SELECT;
}>;

export const viewSlackContext = (replica: ViewReplicaRow | null) =>
  pipe(
    Option.fromNullable(replica),
    Option.map(({ object }) => object.originPeer),
    Option.filter(({ kind }) => kind === "slack"),
    Option.flatMap(({ slackChannelName }) => Option.fromNullable(slackChannelName)),
    Option.map((originChannelName): ViewSlackContext => ({ originChannelName })),
  );
