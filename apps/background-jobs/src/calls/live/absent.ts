import type { CircleMember, OnLiveMinuteOptions } from "./types";
import { parseCallIdentity } from "@reintersect/effect/calls";
import { Array, HashSet, Option, pipe } from "effect";

export const ABSENT_MEMBER_LIMIT = 50;

export type CircleSeat = Pick<CircleMember, "memberId" | "firstName">;

export interface AbsentMember extends CircleSeat {
  readonly away: boolean;
}

type RoomPresence = Pick<OnLiveMinuteOptions, "away" | "present">;

const memberIdOf = (identity: string) =>
  pipe(
    parseCallIdentity(identity),
    Option.filter(({ kind }) => kind === "member"),
    Option.map(({ id }) => id),
  );

export const awayMemberIds = ({ away }: Pick<RoomPresence, "away">) =>
  HashSet.fromIterable(Array.filterMap(away, ({ identity }) => memberIdOf(identity)));

export const seatedMemberIds = ({ away, present }: RoomPresence) => {
  const stepped = awayMemberIds({ away });

  return pipe(
    present,
    Array.filterMap(({ identity }) => memberIdOf(identity)),
    Array.filter((memberId) => !HashSet.has(stepped, memberId)),
    Array.dedupe,
  );
};

export interface AbsentMembersOptions extends RoomPresence {
  readonly circle: ReadonlyArray<CircleSeat>;
}

export const absentMembers = ({ away, circle, present }: AbsentMembersOptions) => {
  const seated = HashSet.fromIterable(seatedMemberIds({ away, present }));
  const stepped = awayMemberIds({ away });

  return pipe(
    circle,
    Array.dedupeWith((left, right) => left.memberId === right.memberId),
    Array.filter(({ memberId }) => !HashSet.has(seated, memberId)),
    Array.map(
      (member): AbsentMember => ({ ...member, away: HashSet.has(stepped, member.memberId) }),
    ),
    Array.take(ABSENT_MEMBER_LIMIT),
  );
};
