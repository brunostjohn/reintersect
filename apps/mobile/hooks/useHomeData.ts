import type { QueryResultType } from "@reintersect/database/zero";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useUnreadCounts } from "@/hooks/useUnreadCounts";
import { useZeroConnection } from "@/hooks/useZeroConnection";
import { useMyMemberId } from "@/lib/member";
import { memberDisplayName } from "@/lib/people";

type Person = QueryResultType<typeof queries.people.myPeople>[number];

const compareByLatestMessageThenName = (a: Person, b: Person) => {
  const aMessageTime = a.fromChatMessages?.createdAt ?? 0;
  const bMessageTime = b.fromChatMessages?.createdAt ?? 0;
  if (aMessageTime !== bMessageTime) return bMessageTime - aMessageTime;
  return memberDisplayName(a.user).localeCompare(memberDisplayName(b.user), undefined, {
    numeric: true,
    sensitivity: "base",
  });
};

export const useHomeData = () => {
  const myMemberId = useMyMemberId();
  const { offline: zeroOffline } = useZeroConnection();
  const { circleCounts } = useUnreadCounts();

  const [circles, circlesDetails] = useQuery(queries.circles.myCircles());
  const [people, peopleDetails] = useQuery(queries.people.myPeople());

  const sortedPeople = [...people].sort(compareByLatestMessageThenName);

  const personUnreadCounts = people.reduce<Record<string, number>>((counts, person) => {
    const unreadCount = person.fromConversations.reduce(
      (total, conversation) =>
        conversation.toMemberId === myMemberId ? total + conversation.unreadCount : total,
      0,
    );

    if (unreadCount > 0) counts[person.id] = unreadCount;
    return counts;
  }, {});

  const circlesError = circlesDetails?.type === "error";
  const peopleError = peopleDetails?.type === "error";

  const cold =
    (circlesDetails?.type === "unknown" || peopleDetails?.type === "unknown") &&
    circles.length === 0 &&
    people.length === 0;
  const offline = zeroOffline && cold;
  const isLoading = cold && !offline && !circlesError && !peopleError;
  const circlesEmpty = circlesDetails?.type === "complete" && circles.length === 0;
  const peopleEmpty = peopleDetails?.type === "complete" && people.length === 0;

  return {
    circles,
    people: sortedPeople,
    teamUnreadCounts: circleCounts,
    personUnreadCounts,
    isLoading,
    circlesEmpty,
    peopleEmpty,
    offline,
    circlesError,
    peopleError,
  };
};
