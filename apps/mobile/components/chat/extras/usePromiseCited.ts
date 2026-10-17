import type { PromiseCitedRef } from "@/components/chat/model/promises";
import type { CitedMessage } from "@/components/chat/model/types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Option, pipe } from "effect";
import { contentText } from "@/components/chat/model/rowContent";
import { citedMessage, memberAuthor } from "@/components/chat/model/rowLabels";
import { useMyMemberId } from "@/lib/member";

export const usePromiseCited = (cited: PromiseCitedRef | null) => {
  const viewerId = useMyMemberId();
  const direct = cited?.source === "dm" ? cited : null;
  const circle = cited?.source === "circleChat" ? cited : null;
  const [directMessage] = useQuery(
    direct !== null &&
      queries.people.oneSingularMessage({ id: direct.messageId, personId: direct.personId }),
  );
  const [circleMessage] = useQuery(
    circle !== null && queries.citations.citedMessage({ ref: circle.messageId }),
  );

  const directLine = pipe(
    Option.fromNullable(directMessage),
    Option.filter(({ id }) => id === direct?.messageId),
    Option.map(
      (message): CitedMessage => ({
        messageId: message.id,
        author: memberAuthor(message.fromMember, { memberId: message.fromMemberId, viewerId }),
        snippet: contentText(message.content),
        at: message.createdAt,
      }),
    ),
  );
  const circleLine = pipe(
    Option.fromNullable(circleMessage),
    Option.filter(({ id }) => id === circle?.messageId),
    Option.map((message) => citedMessage(message, viewerId)),
  );

  return Option.getOrNull(Option.orElse(directLine, () => circleLine));
};
