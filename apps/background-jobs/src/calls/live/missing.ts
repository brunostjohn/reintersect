import type { CallEchoWire } from "@reintersect/effect/schema/callLive";
import type { MemberOwnership } from "./absentReads";
import type { EchoGateReads } from "./echoReads";
import type { AbsentMemberTopics } from "./nudgeGate";
import { nudgeSpent } from "@reintersect/effect/calls";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { echoIdFor, missingCopy } from "./echoCopy";

interface MissingCandidate {
  readonly member: AbsentMemberTopics;
  readonly ownership: MemberOwnership;
}

export interface MissingCandidatesOptions {
  readonly absent: ReadonlyArray<AbsentMemberTopics>;
  readonly alreadyEchoed: HashSet.HashSet<string>;
  readonly callId: string;
  readonly confirmed: ReadonlyArray<string>;
  readonly nudged: HashSet.HashSet<string>;
}

const missingEchoId = (callId: string, memberId: string) =>
  echoIdFor({ callId, kind: "missing", sourceId: memberId });

const missingCandidates = ({
  absent,
  alreadyEchoed,
  callId,
  confirmed,
  nudged,
}: MissingCandidatesOptions) => {
  const heard = HashSet.fromIterable(confirmed);

  return pipe(
    absent,
    Array.filter(
      ({ away, memberId }) =>
        !(
          away ||
          HashSet.has(nudged, memberId) ||
          HashSet.has(alreadyEchoed, missingEchoId(callId, memberId))
        ),
    ),
    Array.filterMap((member) =>
      Option.map(
        Array.findFirst(member.ownerships, ({ entity }) => HashSet.has(heard, entity)),
        (ownership): MissingCandidate => ({ member, ownership }),
      ),
    ),
  );
};

export interface MissingEchoOptions extends MissingCandidatesOptions {
  readonly reads: Pick<EchoGateReads, "newestProvenance">;
  readonly teamId: string;
}

export const missingEcho = Effect.fn("calls.live.missing.echo")(
  function* (options: MissingEchoOptions) {
    const { callId, reads, teamId } = options;
    const candidate = yield* Effect.findFirst(missingCandidates(options), ({ member }) =>
      nudgeSpent({ callId, memberId: member.memberId }).pipe(Effect.map((spent) => !spent)),
    );

    if (Option.isNone(candidate)) return Option.none<CallEchoWire>();

    const { member, ownership } = candidate.value;
    const citation = yield* reads.newestProvenance({ memoryId: ownership.memoryId, teamId });

    return Option.map(
      citation,
      (cited): CallEchoWire => ({
        id: missingEchoId(callId, member.memberId),
        kind: "missing",
        text: missingCopy({
          name: member.firstName,
          object: ownership.object,
          relation: ownership.relation,
        }),
        quote: cited.quote,
        permalink: cited.permalink,
        observedAt: cited.observedAt,
        sourceLabel: cited.sourceLabel,
        memberId: member.memberId,
        action: "askToJoin",
        atMs: null,
      }),
    );
  },
  (effect, { callId }) =>
    effect.pipe(
      Effect.catchTag("RedisError", (error) =>
        Effect.logWarning("Could not read the nudge budget for a missing member", {
          callId,
          error,
        }).pipe(Effect.as(Option.none<CallEchoWire>())),
      ),
    ),
);
