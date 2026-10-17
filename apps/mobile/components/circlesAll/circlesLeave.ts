import type { CircleJoinPolicy } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { isEveryoneCircle } from "@reintersect/effect/schema";
import { Array, Option } from "effect";

export interface LeaveCandidate {
  readonly membership: { readonly role: "owner" | "admin" | "member" };
  readonly team: {
    readonly id: string;
    readonly name: string;
    readonly visibility: "public" | "private";
    readonly joinPolicy?: CircleJoinPolicy;
  };
}

const ownsPrivate = ({ membership, team }: LeaveCandidate) =>
  membership.role === "owner" && team.visibility === "private";

export const circlesLeavePlan = <C extends LeaveCandidate>(candidates: ReadonlyArray<C>) => {
  const leavable = Array.filter(
    candidates,
    (candidate) => !(ownsPrivate(candidate) || isEveryoneCircle(candidate.team)),
  );
  const owned = Array.filter(candidates, ownsPrivate).length;
  const everyoneName = Option.map(
    Array.findFirst(candidates, ({ team }) => isEveryoneCircle(team)),
    ({ team }) => team.name,
  );
  const hasPrivate = Array.some(leavable, ({ team }) => team.visibility === "private");

  return {
    leavable,
    title:
      leavable.length === 0
        ? m.mobile_circles_leave_none_title()
        : m.circles_all_leave_title({ count: leavable.length }),
    notes: Array.getSomes([
      hasPrivate ? Option.some(m.circles_all_leave_private_note()) : Option.none(),
      owned > 0 ? Option.some(m.circles_all_leave_owner_note({ count: owned })) : Option.none(),
      Option.map(everyoneName, (name) => m.circles_all_leave_everyone_note({ name })),
    ]),
  };
};
