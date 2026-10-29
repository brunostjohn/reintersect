import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import type { StoryAudienceArg } from "@reintersect/zero/mutations";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { Array, pipe } from "effect";

interface StartStoryCircle {
  readonly id: string;
  readonly visibility: string;
  readonly external: boolean;
}

interface StartStoryAudienceOptions {
  readonly team: StartStoryCircle;
  readonly peerStatus: ConnectPeerStatus | undefined;
}

const WORKSPACE_AUDIENCE = { _tag: "workspace" } satisfies StoryAudienceArg;

const receives = (peerStatus: ConnectPeerStatus | undefined) =>
  peerStatus !== undefined && pipe(CONNECT_RECEIVING_PEER_STATUSES, Array.contains(peerStatus));

export const startStoryAudience = ({ team, peerStatus }: StartStoryAudienceOptions) =>
  team.visibility === "public" && !team.external && !receives(peerStatus)
    ? WORKSPACE_AUDIENCE
    : ({ _tag: "circle", teamId: team.id } satisfies StoryAudienceArg);
