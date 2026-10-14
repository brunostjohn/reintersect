import type { JSONContent } from "@tiptap/core";
import type { ApplyContext } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { getMentionedPersonIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect, HashMap, Option } from "effect";
import { ORIGIN_ACTOR_SELECT, resolveExternalActor } from "#connect/actors";

export const loadMirrorMentionIds = Effect.fn("connect.loadMirrorMentionIds")(function* (
  context: ApplyContext,
  documents: ReadonlyArray<JSONContent>,
) {
  const db = yield* PrismaService;

  const ids = getMentionedPersonIds(...documents);

  if (ids.length === 0) return HashMap.empty<string, string>();

  const actors = yield* db.actor.findMany({
    where: {
      id: { in: ids },
      OR: [
        {
          kind: "member",
          member: {
            deactivated: false,
            teamMember: { some: { teamId: context.sourcePeer.teamId ?? "", disabled: false } },
          },
        },
        {
          kind: "external",
          sourcePeer: {
            connectionId: context.connection.id,
            status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
          },
          OR: [
            { sourcePeer: { kind: "reintersect" } },
            { rosterMembers: { some: { state: "present", forgottenAt: null, isBot: false } } },
          ],
        },
      ],
    },
    select: {
      ...ORIGIN_ACTOR_SELECT,
      sourcePeerId: true,
      sourcePeer: { select: { ...ORIGIN_ACTOR_SELECT.sourcePeer.select, teamId: true } },
      externalUserId: true,
    },
  });
  const nativeIds = Array.filterMap(actors, (actor) =>
    actor.sourcePeer?.kind === "reintersect"
      ? Option.fromNullable(actor.externalUserId)
      : Option.none(),
  );
  const nativeMembers = yield* db.actor.findMany({
    where: {
      id: { in: nativeIds },
      kind: "member",
      member: {
        deactivated: false,
        teamMember: {
          some: {
            teamId: {
              in: Array.filterMap(actors, (actor) => Option.fromNullable(actor.sourcePeer?.teamId)),
            },
            disabled: false,
          },
        },
      },
    },
    select: {
      id: true,
      memberId: true,
      member: { select: { teamMember: { where: { disabled: false }, select: { teamId: true } } } },
    },
  });
  const membersByActor = HashMap.fromIterable(
    Array.filterMap(nativeMembers, (actor) =>
      Option.map(
        Option.fromNullable(actor.memberId),
        (memberId) => [actor.id, { ...actor, memberId }] as const,
      ),
    ),
  );
  const mapped = yield* Effect.forEach(actors, (actor) =>
    Effect.gen(function* () {
      if (actor.kind === "member") {
        const external = yield* resolveExternalActor({
          tx: context.tx,
          sourcePeer: context.sourcePeer,
          originActor: actor,
          originOrgName: context.originOrgName,
          linkNonce: context.connection.linkNonce,
        });

        return Option.some([actor.id, external.id] as const);
      }

      if (actor.sourcePeer?.kind === "reintersect") {
        return Option.flatMap(Option.fromNullable(actor.externalUserId), (id) =>
          HashMap.get(membersByActor, id).pipe(
            Option.filter(
              (native) =>
                native.member?.teamMember.some(
                  ({ teamId }) => teamId === actor.sourcePeer?.teamId,
                ) ?? false,
            ),
            Option.map(
              (native) =>
                [
                  actor.id,
                  actor.sourcePeerId === context.targetPeer.id ? native.memberId : actor.id,
                ] as const,
            ),
          ),
        );
      }

      return Option.some([actor.id, actor.id] as const);
    }),
  );

  return HashMap.fromIterable(Array.getSomes(mapped));
});

export const mirrorMentionRecipients = Effect.fn("connect.mirrorMentionRecipients")(function* (
  teamId: string,
  documents: ReadonlyArray<JSONContent>,
) {
  const db = yield* PrismaService;

  const ids = getMentionedPersonIds(...documents);

  if (ids.length === 0) return [];

  const members = yield* db.teamMember.findMany({
    where: { teamId, disabled: false, memberId: { in: ids }, member: { deactivated: false } },
    select: { memberId: true },
  });

  return Array.map(members, ({ memberId }) => memberId);
});
