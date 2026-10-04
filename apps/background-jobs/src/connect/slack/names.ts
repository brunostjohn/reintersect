import type { ActorIdentityRow } from "@reintersect/database";
import type { TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { ApplyConnection } from "#connect/reintersect/types";
import type { ReintersectWorkspaces } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import {
  actorIdentity,
  backendUrl,
  connectAvatarUrl,
  deriveAvatarKey,
} from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe } from "effect";

const withWorkspace = (name: string, workspace: Option.Option<string>) =>
  Option.match(workspace, { onNone: () => name, onSome: (named) => `${name} · ${named}` });

export const loadReintersectWorkspaces = Effect.fn("connect.slack.loadReintersectWorkspaces")(
  function* (connectionId: string) {
    const db = yield* PrismaService;

    const peers = yield* db.teamConnectionPeer.findMany({
      where: { connectionId, kind: "reintersect" },
      select: {
        id: true,
        status: true,
        displayName: true,
        organization: { select: { name: true } },
      },
    });

    return {
      shared:
        Array.filter(peers, ({ status }) =>
          Array.contains<string>(CONNECT_RECEIVING_PEER_STATUSES, status),
        ).length >= 2,
      names: new Map(
        Array.map(peers, (peer) => [peer.id, peer.organization?.name ?? peer.displayName] as const),
      ),
    } satisfies ReintersectWorkspaces;
  },
);

export interface LocalPersonNameOptions {
  readonly name: string;
  readonly workspaces: ReintersectWorkspaces;
  readonly sourcePeer: Pick<TeamConnectionPeer, "id" | "displayName">;
}

export const localPersonName = ({ name, workspaces, sourcePeer }: LocalPersonNameOptions) =>
  withWorkspace(
    name,
    Option.liftPredicate(
      workspaces.names.get(sourcePeer.id) ?? sourcePeer.displayName,
      () => workspaces.shared,
    ),
  );

export interface ExternalPersonNameOptions {
  readonly name: string;
  readonly sourcePeerId: string | null;
  readonly externalWorkspaceName: string | null;
  readonly workspaces: ReintersectWorkspaces;
}

export const externalPersonName = ({
  name,
  sourcePeerId,
  externalWorkspaceName,
  workspaces,
}: ExternalPersonNameOptions) =>
  withWorkspace(
    name,
    pipe(
      Option.fromNullable(sourcePeerId),
      Option.flatMap((peerId) => Option.fromNullable(workspaces.names.get(peerId))),
      Option.map((peerWorkspace) => externalWorkspaceName ?? peerWorkspace),
    ),
  );

export interface SlackAuthorOptions {
  readonly actor: ActorIdentityRow;
  readonly connection: ApplyConnection;
  readonly sourcePeer: TeamConnectionPeer;
}

export const slackAuthor = Effect.fn("connect.slack.author")(function* ({
  actor,
  connection,
  sourcePeer,
}: SlackAuthorOptions) {
  const workspaces = yield* loadReintersectWorkspaces(connection.id);

  const identity = actorIdentity(actor);

  return {
    username: localPersonName({ name: identity.name, workspaces, sourcePeer }),
    iconUrl: pipe(
      identity.avatar,
      Option.map(() =>
        connectAvatarUrl({
          backendUrl,
          actorId: actor.id,
          key: deriveAvatarKey({ nonce: connection.linkNonce, actorId: actor.id }),
        }),
      ),
      Option.getOrUndefined,
    ),
  };
});
