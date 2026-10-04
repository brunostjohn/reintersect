import type { CallParticipantKind } from "@reintersect/database/generatedClient";
import type { ExternalParticipantName, LiveExternalActor } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, pipe } from "effect";
import { CONNECT_ENDED_PEER_STATUSES, CONNECT_RECEIVING_PEER_STATUSES } from "#schema/connect";

export const CALL_CIRCLE_SIDE_KINDS = [
  "member",
  "external",
] as const satisfies ReadonlyArray<CallParticipantKind>;

export const isCircleSideKind = (kind: CallParticipantKind) =>
  kind === "member" || kind === "external";

export const externalDisplayName = ({ name, workspaceName }: ExternalParticipantName) =>
  workspaceName === null ? name : `${name} · ${workspaceName}`;

export const externalSpeakerName = ({ name, workspaceName }: ExternalParticipantName) =>
  workspaceName === null ? name : `${name} (${workspaceName})`;

export interface LiveExternalOptions {
  readonly callId: string;
  readonly actorId: string;
}

export const loadLiveExternal = Effect.fn("calls.loadLiveExternal")(function* ({
  callId,
  actorId,
}: LiveExternalOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "actor.id": actorId });

  const receiving = { in: [...CONNECT_RECEIVING_PEER_STATUSES] };
  const actor = yield* db.actor
    .findFirst({
      where: {
        id: actorId,
        kind: "external",
        sourcePeer: {
          kind: "reintersect",
          status: receiving,
          connection: {
            peers: {
              some: {
                kind: "reintersect",
                status: receiving,
                team: { calls: { some: { id: callId } } },
              },
              none: { role: "host", status: { in: [...CONNECT_ENDED_PEER_STATUSES] } },
            },
          },
        },
      },
      select: {
        id: true,
        displayName: true,
        externalWorkspaceName: true,
        externalUserId: true,
        sourcePeer: { select: { teamId: true } },
      },
    })
    .pipe(Effect.map(Option.fromNullable));
  const seat = Option.flatMap(actor, ({ externalUserId, sourcePeer }) =>
    Option.all({
      memberId: Option.fromNullable(externalUserId),
      teamId: Option.fromNullable(sourcePeer?.teamId),
    }),
  );
  const seated = yield* Option.match(seat, {
    onNone: () => Effect.succeed(false),
    onSome: ({ memberId, teamId }) =>
      db.teamMember
        .count({ where: { teamId, memberId, disabled: false, member: { deactivated: false } } })
        .pipe(Effect.map((count) => count > 0)),
  });

  yield* Effect.annotateCurrentSpan("call.external_live", seated);

  return pipe(
    actor,
    Option.filter(() => seated),
    Option.map(
      ({ id, displayName, externalWorkspaceName }): LiveExternalActor => ({
        id,
        displayName,
        externalWorkspaceName,
      }),
    ),
  );
});

export const isLiveExternalForCall = (options: LiveExternalOptions) =>
  Effect.map(loadLiveExternal(options), Option.isSome);
