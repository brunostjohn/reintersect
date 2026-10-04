import type { OriginActor } from "#connect/actors";
import type { ApplyContext, MirrorFollowUp, MirrorResult } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Effect, Match, Option } from "effect";
import { resolveExternalActor } from "#connect/actors";
import { ApplyOutcome, ConnectApplyPeerTerminalError } from "#connect/types";

export const skipped = (reason: string): MirrorResult => ({
  outcome: ApplyOutcome.skipped({ reason }),
  followUp: Option.none(),
});

export const delivered = (followUp: MirrorFollowUp): MirrorResult => ({
  outcome: ApplyOutcome.delivered(),
  followUp: Option.some(followUp),
});

export const deliveredWithoutFollowUp: MirrorResult = {
  outcome: ApplyOutcome.delivered(),
  followUp: Option.none(),
};

export const mirrorEventId = ({ delivery }: ApplyContext, createdAt: Date) =>
  deterministicUlid(createdAt.getTime(), `connect:${delivery.id}`);

export const targetCircle = Effect.fn("connect.targetCircle")(function* ({
  targetPeer,
}: ApplyContext) {
  const db = yield* PrismaService;

  const gone = new ConnectApplyPeerTerminalError({ code: "circle_gone" });
  const teamId = yield* Option.match(Option.fromNullable(targetPeer.teamId), {
    onNone: () => Effect.fail(gone),
    onSome: Effect.succeed,
  });
  const team = yield* db.team.findUnique({ where: { id: teamId }, select: { orgId: true } });

  return yield* Option.match(Option.fromNullable(team), {
    onNone: () => Effect.fail(gone),
    onSome: ({ orgId }) => Effect.succeed({ teamId, orgId }),
  });
});

export const mirrorAuthor = (context: ApplyContext, originActor: OriginActor) =>
  Match.value(originActor).pipe(
    Match.when(
      ({ kind, sourcePeer }) => kind === "external" && sourcePeer !== null,
      ({ id }) => Effect.succeed({ id }),
    ),
    Match.orElse(() =>
      resolveExternalActor({
        tx: context.tx,
        sourcePeer: context.sourcePeer,
        originActor,
        originOrgName: context.originOrgName,
        linkNonce: context.connection.linkNonce,
      }),
    ),
  );
