import type { CitedMessage } from "$lib/components/circleChat/types";
import type { PromiseCitedRef } from "./promiseMachine";
import { queries } from "@reintersect/zero";
import { Option, pipe } from "effect";
import { useAuthContext } from "$lib/components/authGuard/context";
import { contentText } from "$lib/components/circleChat/rowContent";
import { citedMessage, memberAuthor } from "$lib/components/circleChat/rowLabels";
import { useZeroQuery } from "$lib/components/zero";

type CitedRef = PromiseCitedRef | null | undefined;

const directRefOf = (cited: CitedRef) => (cited?.source === "dm" ? cited : undefined);

const circleRefOf = (cited: CitedRef) => (cited?.source === "circleChat" ? cited : undefined);

export const usePromiseCited = (ref: () => CitedRef) => {
  const auth = useAuthContext();

  const direct = $derived(directRefOf(ref()));
  const circle = $derived(circleRefOf(ref()));

  const directQuery = useZeroQuery(() =>
    direct
      ? queries.people.oneSingularMessage({ id: direct.messageId, personId: direct.personId })
      : undefined,
  );
  const circleQuery = useZeroQuery(() =>
    circle ? queries.citations.citedMessage({ ref: circle.messageId }) : undefined,
  );

  const directLine = $derived(
    pipe(
      Option.fromNullable(directQuery.current),
      Option.filter(({ id }) => id === direct?.messageId),
      Option.map(
        (message): CitedMessage => ({
          messageId: message.id,
          author: memberAuthor(message.fromMember, {
            memberId: message.fromMemberId,
            viewerId: auth.memberId,
          }),
          snippet: contentText(message.content),
          at: message.createdAt,
        }),
      ),
    ),
  );
  const circleLine = $derived(
    pipe(
      Option.fromNullable(circleQuery.current),
      Option.filter(({ id }) => id === circle?.messageId),
      Option.map((message) => citedMessage(message, auth.memberId)),
    ),
  );

  return {
    get current() {
      return Option.getOrNull(Option.orElse(directLine, () => circleLine));
    },
  };
};
