import { getCircleMembersPageQuery, queries } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import { Debounced } from "runed";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroQuery } from "$lib/components/zero";
import { useCircle } from "$lib/hooks";
import {
  CONVERSATIONS_PERSON_FILTER_LIMIT,
  conversationsPeople,
  pickConversationsPeople,
} from "./conversationPeople";

const SEARCH_DEBOUNCE_MS = 150;

interface ConversationPeopleSearchOptions {
  readonly circleSlug: string;
  readonly query: string;
  readonly selectedId: string | null;
}

export const useConversationPeopleSearch = (options: () => ConversationPeopleSearchOptions) => {
  const auth = useAuthContext();
  const circle = useCircle(() => options().circleSlug);
  const term = new Debounced(() => options().query.trim(), SEARCH_DEBOUNCE_MS);
  const searchQuery = useZeroQuery(() =>
    term.current
      ? getCircleMembersPageQuery({
          circleSlug: options().circleSlug,
          search: term.current,
          excludeSelf: true,
          dir: "backward",
          limit: CONVERSATIONS_PERSON_FILTER_LIMIT,
          start: null,
        })
      : undefined,
  );
  const selectedQuery = useZeroQuery(() => {
    const { circleSlug, selectedId } = options();

    return selectedId === null
      ? undefined
      : queries.circles.memberRow({ circleSlug, memberId: selectedId });
  });

  const query = $derived(options().query);
  const searching = $derived(query.trim().length > 0);
  const top = $derived(
    conversationsPeople({
      members: circle.thisCircle?.teamMembers ?? [],
      viewerId: auth.memberId,
    }),
  );
  const found = $derived(
    conversationsPeople({ members: searchQuery.current ?? [], viewerId: auth.memberId }),
  );
  const selected = $derived.by(() => {
    const { selectedId } = options();
    const row = selectedQuery.current;

    if (selectedId === null) return undefined;

    return pipe(
      [
        ...top,
        ...found,
        ...conversationsPeople({ members: row ? [row] : [], viewerId: auth.memberId }),
      ],
      Array.findFirst(({ memberId }) => memberId === selectedId),
      Option.getOrUndefined,
    );
  });
  const shown = $derived(pickConversationsPeople({ top, found, query, selected }));
  const settled = $derived(
    !searchQuery.stale && searchQuery.complete && term.current === query.trim(),
  );

  return {
    get shown() {
      return shown;
    },
    get selected() {
      return selected;
    },
    get searching() {
      return searching;
    },
    get noMatches() {
      return searching && settled && shown.length === 0;
    },
  };
};
