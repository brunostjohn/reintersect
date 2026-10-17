import type { DmPair, DmPairStateSnapshot, DmStructureSkipReason } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_CHAT_FLAG } from "@reintersect/effect/schema/circleChat";
import { dmPairKey, dmPairOf } from "@reintersect/zero/mutations";
import { Array, Effect, Either, Option } from "effect";
import { evaluateOrganizationFlag } from "#memory/flag";

export const pairFromMembers = (left: string, right: string, organizationId: string): DmPair => ({
  ...dmPairOf(left, right),
  organizationId,
  pairKey: dmPairKey(left, right),
});

export const parsePairKey = (pairKey: string) =>
  Option.flatMap(
    Option.liftPredicate(pairKey.split(":"), (parts) => parts.length === 2),
    ([memberAId, memberBId]) =>
      Option.liftPredicate(
        { memberAId: memberAId ?? "", memberBId: memberBId ?? "" },
        (pair) => pair.memberAId !== "" && pair.memberAId < pair.memberBId,
      ),
  );

export const openPair = Effect.fn("dmExtras.pair.open")(function* (pairKey: string) {
  const db = yield* PrismaService;

  const parsed = parsePairKey(pairKey);

  if (Option.isNone(parsed)) return Either.left<DmStructureSkipReason>("missing_members");

  const { memberAId, memberBId } = parsed.value;
  const members = yield* db.member.findMany({
    where: { id: { in: [memberAId, memberBId] }, deactivated: false },
    select: { organizationId: true },
  });
  const organizations = Array.dedupe(Array.map(members, (member) => member.organizationId));

  if (members.length !== 2 || organizations.length !== 1) {
    return Either.left<DmStructureSkipReason>("missing_members");
  }

  const [organizationId] = organizations;

  if (organizationId === undefined) return Either.left<DmStructureSkipReason>("missing_members");

  const enabled = yield* evaluateOrganizationFlag({ flag: CIRCLE_CHAT_FLAG, organizationId });

  if (!enabled) return Either.left<DmStructureSkipReason>("flag_off");

  return Either.right(pairFromMembers(memberAId, memberBId, organizationId));
});

const timeOf = (date: Date | null) => Option.map(Option.fromNullable(date), (at) => at.getTime());

export const loadPairState = Effect.fn("dmExtras.pair.loadState")(function* (pair: DmPair) {
  const db = yield* PrismaService;

  const row = yield* db.dmPairState.findUnique({
    where: { memberAId_memberBId: { memberAId: pair.memberAId, memberBId: pair.memberBId } },
  });

  return Option.match(Option.fromNullable(row), {
    onNone: (): DmPairStateSnapshot => ({
      id: "",
      waitingOnMemberIds: [],
      waitingEvidenceMessageIds: [],
      waitingSince: Option.none(),
      agreedMessageId: null,
      agreedAtMs: null,
      agreedClearedAtMs: Option.none(),
      settledAskAtMs: Option.none(),
      settledHeardThroughMs: Option.none(),
      promisesThroughAt: Option.none(),
      promisesThroughId: Option.none(),
      revision: 0,
    }),
    onSome: (state): DmPairStateSnapshot => ({
      id: state.id,
      waitingOnMemberIds: state.waitingOnMemberIds,
      waitingEvidenceMessageIds: state.waitingEvidenceMessageIds,
      waitingSince: timeOf(state.waitingSince),
      agreedMessageId: state.agreedMessageId,
      agreedAtMs: Option.getOrNull(timeOf(state.agreedAt)),
      agreedClearedAtMs: Option.filter(
        timeOf(state.agreedClearedAt),
        (clearedMs) => state.agreedAt === null || clearedMs >= state.agreedAt.getTime(),
      ),
      settledAskAtMs: timeOf(state.settledAskAt),
      settledHeardThroughMs: timeOf(state.settledHeardThroughAt),
      promisesThroughAt: Option.fromNullable(state.promisesThroughAt),
      promisesThroughId: Option.fromNullable(state.promisesThroughId),
      revision: state.revision,
    }),
  });
});
