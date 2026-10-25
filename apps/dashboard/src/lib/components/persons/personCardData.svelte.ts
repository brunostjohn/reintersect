import type { PersonCardPhase } from "./types";
import { PERSON_MERGE_HOPS_MAX } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroQuery } from "$lib/components/zero";
import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";
import {
  personCardPerson,
  personMergeViews,
  personPromiseViews,
  personWaitViews,
} from "./personCardView";
import { personEncounters } from "./personEncounters";

const OPTIONS = { ttl: INTENT_PREFETCH_TTL } as const;

const usePersonRow = (personId: () => string | null | undefined) =>
  useZeroQuery(() => {
    const id = personId();

    return id === null || id === undefined
      ? undefined
      : queries.people.personById({ personId: id });
  }, OPTIONS);

type PersonRowQuery = ReturnType<typeof usePersonRow>;

const endsChain = ({ error, current }: PersonRowQuery) =>
  error !== undefined || current === undefined || current.mergedIntoId === null;

export const usePersonCardData = (personId: () => string | undefined) => {
  const auth = useAuthContext();

  const hops = Array.reduce(
    Array.range(1, PERSON_MERGE_HOPS_MAX),
    Array.of(usePersonRow(personId)),
    (chain) =>
      Array.append(
        chain,
        usePersonRow(() => Array.lastNonEmpty(chain).current?.mergedIntoId),
      ),
  );
  const rootId = $derived(
    Array.reduce(hops, personId(), (id, { current }) => current?.mergedIntoId ?? id),
  );
  const merges = useZeroQuery(
    () =>
      rootId === undefined ? undefined : queries.people.mergeSuggestions({ personId: rootId }),
    OPTIONS,
  );
  const promises = useZeroQuery(
    () => (rootId === undefined ? undefined : queries.people.promises({ personId: rootId })),
    OPTIONS,
  );
  const waits = useZeroQuery(
    () =>
      rootId === undefined
        ? undefined
        : queries.conversation.externalWaitsForPerson({ personId: rootId }),
    OPTIONS,
  );
  const metIn = useZeroQuery(
    () => (rootId === undefined ? undefined : queries.people.personMetIn({ personId: rootId })),
    OPTIONS,
  );

  const lists = [merges, promises, waits, metIn];

  const end = $derived(Array.findFirst(hops, endsChain));
  const row = $derived(
    Option.getOrUndefined(
      Option.flatMapNullable(end, ({ current }) =>
        current?.mergedIntoId === null ? current : undefined,
      ),
    ),
  );
  const person = $derived(row === undefined ? undefined : personCardPerson(row));
  const failed = $derived(
    Option.match(end, { onNone: () => true, onSome: ({ error }) => error !== undefined }) ||
      lists.some((query) => query.error !== undefined),
  );
  const missing = $derived(Option.exists(end, ({ notFound }) => notFound));
  const listsKnown = $derived(lists.every((query) => !query.loading || query.error !== undefined));
  const phase = $derived.by((): PersonCardPhase => {
    if (failed) return "failed";
    if (missing) return "missing";
    if (person !== undefined && listsKnown) return "ready";

    return "loading";
  });
  const mergeViews = $derived(
    person === undefined ? [] : personMergeViews(merges.current ?? [], person.personId),
  );
  const promiseViews = $derived(
    person === undefined
      ? []
      : personPromiseViews({ rows: promises.current ?? [], ownerName: person.name }),
  );
  const waitViews = $derived(personWaitViews(waits.current ?? []));
  const encounters = $derived(personEncounters({ row: metIn.current, viewerId: auth.memberId }));

  const retry = () =>
    Array.forEach(
      Array.filter([...hops, ...lists], ({ error }) => error !== undefined),
      (query) => query.refetch(),
    );

  return {
    get person() {
      return person;
    },
    get merges() {
      return mergeViews;
    },
    get promises() {
      return promiseViews;
    },
    get waits() {
      return waitViews;
    },
    get encounters() {
      return encounters;
    },
    get phase() {
      return phase;
    },
    retry,
  };
};
