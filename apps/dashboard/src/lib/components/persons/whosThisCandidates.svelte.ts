import type { WhosThisCandidate, WhosThisScope } from "./types";
import { MEMBER_PERSONS_MAX, queries } from "@reintersect/zero";
import { Array, Order, String } from "effect";
import { useZeroQuery } from "$lib/components/zero";

const byName = Order.mapInput(Order.string, ({ name }: WhosThisCandidate) => name.toLowerCase());

interface QueryState {
  readonly complete: boolean;
  readonly incompleteWithData: boolean;
  readonly error: unknown;
}

const settled = ({ complete, incompleteWithData, error }: QueryState) =>
  complete || incompleteWithData || error !== undefined;

export const matchesCandidate = (candidate: WhosThisCandidate, query: string) => {
  const needle = query.trim().toLowerCase();

  return (
    String.isEmpty(needle) ||
    candidate.name.toLowerCase().includes(needle) ||
    (candidate.detail?.toLowerCase().includes(needle) ?? false)
  );
};

export const useWhosThisCandidates = (scope: () => WhosThisScope | undefined) => {
  const circleMembers = useZeroQuery(() => {
    const current = scope();
    if (current?.kind !== "circle") return undefined;

    return queries.circles.members({ circleSlug: current.teamSlug, searchValue: undefined });
  });
  const memberIds = $derived.by(() => {
    const current = scope();
    if (current === undefined) return [];
    if (current.kind === "direct") return Array.dedupe(current.memberIds);

    return Array.take(
      Array.dedupe(Array.map(circleMembers.current ?? [], ({ memberId }) => memberId)),
      MEMBER_PERSONS_MAX,
    );
  });
  const memberPersons = useZeroQuery(() =>
    memberIds.length === 0 ? undefined : queries.people.memberPersons({ memberIds }),
  );
  const externalPersons = useZeroQuery(() => {
    const current = scope();
    if (current?.kind !== "circle") return undefined;

    return queries.people.circleExternals({ teamId: current.teamId });
  });

  const members = $derived(
    Array.sort(
      Array.map(
        memberPersons.current ?? [],
        (person): WhosThisCandidate => ({
          personId: person.id,
          name: person.name,
          memberId: person.memberId,
          detail: null,
          user: person.member?.user ?? null,
        }),
      ),
      byName,
    ),
  );
  const externals = $derived(
    Array.map(
      externalPersons.current ?? [],
      (person): WhosThisCandidate => ({
        personId: person.id,
        name: person.name,
        memberId: null,
        detail: person.domain ?? person.email,
        user: null,
      }),
    ),
  );
  const membersKnown = $derived.by(() => {
    const current = scope();
    if (current === undefined) return false;
    if (current.kind === "circle" && !settled(circleMembers)) return false;

    return memberIds.length === 0 || settled(memberPersons);
  });
  const externalsKnown = $derived(scope()?.kind !== "circle" || settled(externalPersons));
  const ready = $derived(membersKnown && externalsKnown);

  return {
    get members() {
      return members;
    },
    get externals() {
      return externals;
    },
    get loading() {
      return !ready;
    },
  };
};
