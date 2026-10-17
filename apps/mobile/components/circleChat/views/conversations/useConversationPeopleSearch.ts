import { useQuery } from "@reintersect/database/zero/react";
import { getCircleMembersPageQuery, queries } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import { useCircle } from "@/components/circles/circleContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useMyMemberId } from "@/lib/member";
import {
  CONVERSATIONS_PERSON_FILTER_LIMIT,
  conversationsPeople,
  pickConversationsPeople,
} from "./conversationPeople";

const SEARCH_DEBOUNCE_MS = 150;

interface ConversationPeopleSearchOptions {
  readonly query: string;
  readonly selectedId: string | null;
}

export const useConversationPeopleSearch = ({
  query,
  selectedId,
}: ConversationPeopleSearchOptions) => {
  const { slug: circleSlug, circle } = useCircle();
  const viewerId = useMyMemberId();
  const trimmed = query.trim();
  const term = useDebouncedValue(trimmed, SEARCH_DEBOUNCE_MS);
  const [foundRows, foundDetails] = useQuery(
    term !== "" &&
      getCircleMembersPageQuery({
        circleSlug,
        search: term,
        excludeSelf: true,
        dir: "backward",
        limit: CONVERSATIONS_PERSON_FILTER_LIMIT,
        start: null,
      }),
  );
  const [selectedRow] = useQuery(
    selectedId !== null && queries.circles.memberRow({ circleSlug, memberId: selectedId }),
  );
  const searching = trimmed.length > 0;
  const top = conversationsPeople({ members: circle?.teamMembers ?? [], viewerId });
  const found = conversationsPeople({ members: foundRows ?? [], viewerId });
  const selected =
    selectedId === null
      ? undefined
      : pipe(
          [
            ...top,
            ...found,
            ...conversationsPeople({ members: Array.fromNullable(selectedRow), viewerId }),
          ],
          Array.findFirst(({ memberId }) => memberId === selectedId),
          Option.getOrUndefined,
        );
  const shown = pickConversationsPeople({ top, found, query, selected });
  const settled = foundDetails.type === "complete" && term === trimmed;

  return {
    shown,
    selected,
    searching,
    noMatches: searching && settled && shown.length === 0,
  };
};
