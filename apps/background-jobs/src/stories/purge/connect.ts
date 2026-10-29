import type { StoryEvidenceRef } from "#stories/jobs/types";
import type { ConnectPeerOrganization, RetractedEvidenceOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { scheduleEvidencePurge } from "./requests.ts";

const peerOrganizationId = Effect.fn("stories.purge.peerOrganization")(function* (
  peer: ConnectPeerOrganization,
) {
  const db = yield* PrismaService;

  const own = Option.fromNullable(peer.organizationId);

  if (Option.isSome(own)) return own;

  const team = yield* Effect.transposeMapOption(Option.fromNullable(peer.teamId), (id) =>
    db.team.findUnique({ where: { id }, select: { orgId: true } }),
  );

  return Option.map(Option.flatMap(team, Option.fromNullable), ({ orgId }) => orgId);
});

export const purgeRetractedEvidence = Effect.fn("stories.purge.connectRetraction")(
  function* ({ targetPeer, conversationIds, messageIds }: RetractedEvidenceOptions) {
    const organizationId = yield* peerOrganizationId(targetPeer);
    const refs = [
      ...Array.map(conversationIds, (id): StoryEvidenceRef => ({ kind: "conversation", id })),
      ...Array.map(messageIds, (id): StoryEvidenceRef => ({ kind: "chatMessage", id })),
    ];

    yield* Effect.annotateCurrentSpan("stories.purge.refs", refs.length);
    yield* Effect.transposeMapOption(organizationId, (id) =>
      scheduleEvidencePurge({ organizationId: id, refs }),
    );
  },
  logAndIgnoreFailure({
    label: "Couldn't queue the story evidence purge after a Connect retraction",
  }),
);
