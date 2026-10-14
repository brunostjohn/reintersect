import type { LinkInput, People, StatusSet } from "@reintersect/chat-structuring/contract";
import type { PlacementRequest } from "@reintersect/chat-structuring/simulate";
import {
  LINK_TARGETS_MAX,
  sortByCreatedAt,
  TARGET_CONTEXT_MAX,
} from "@reintersect/chat-structuring/contract";
import { messagesBefore } from "@reintersect/chat-structuring/scorer";
import { Array, Option } from "effect";
import { pickPeople, referencedPeople } from "#circleChat/load/people";

export interface LinkRequestSource extends Pick<PlacementRequest, "targets" | "stream" | "cards"> {
  readonly people: People;
  readonly statuses: Option.Option<StatusSet>;
}

export const buildLinkBatches = ({
  targets,
  stream,
  cards,
  people,
  statuses,
}: LinkRequestSource) => {
  const ordered = sortByCreatedAt(stream);
  const statusSet = Option.match(statuses, {
    onNone: () => ({}),
    onSome: (set) => ({ statuses: set }),
  });

  return Array.map(
    Array.chunksOf(sortByCreatedAt(targets), LINK_TARGETS_MAX),
    (chunk): LinkInput => {
      const batch = Array.map(chunk, (message) => ({
        message,
        context: Array.takeRight(messagesBefore(ordered, message), TARGET_CONTEXT_MAX),
      }));

      return {
        targets: batch,
        cards,
        people: pickPeople(
          people,
          referencedPeople({
            messages: Array.flatMap(batch, ({ message, context }) => [message, ...context]),
            cards,
          }),
        ),
        ...statusSet,
      };
    },
  );
};
