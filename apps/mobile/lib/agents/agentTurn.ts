import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { LiveAnchor } from "./liveParts";
import type { TurnEntry } from "./transcriptEntries";
import type { AgentEvent } from "./types";
import { Array, Option, pipe } from "effect";
import { transcriptEntries } from "./transcriptEntries";
import { buildTurnSegments } from "./turnSegments";
import { pendingClientPartOf, turnFailure } from "./turnState";

export const turnMessageOf = ({ head, segments }: TurnEntry<AgentEvent>) =>
  head?.assistantMessage ??
  pipe(
    Array.findFirst(segments, ({ assistantSegment }) => assistantSegment?.assistantMessage != null),
    Option.flatMapNullable(({ assistantSegment }) => assistantSegment?.assistantMessage),
    Option.getOrUndefined,
  );

interface TurnSegmentsOfOptions {
  entry: TurnEntry<AgentEvent>;
  live: AgentUIMessage | undefined;
  anchors: readonly LiveAnchor[];
}

export const turnSegmentsOf = ({ entry, live, anchors }: TurnSegmentsOfOptions) =>
  buildTurnSegments({
    messageId: entry.messageId,
    message: turnMessageOf(entry),
    persisted: Array.filterMap(entry.segments, ({ assistantSegment }) =>
      Option.fromNullable(assistantSegment),
    ),
    live,
    anchors,
  });

interface LastTurnStateOptions {
  events: readonly AgentEvent[];
  liveMessages: readonly AgentUIMessage[];
  anchorsFor: (messageId: string) => readonly LiveAnchor[];
}

export const lastTurnState = ({ events, liveMessages, anchorsFor }: LastTurnStateOptions) =>
  pipe(
    Array.last(transcriptEntries({ events, liveMessages })),
    Option.filter((entry): entry is TurnEntry<AgentEvent> => entry.kind === "turn"),
    Option.map((entry) => {
      const segments = turnSegmentsOf({
        entry,
        live: Array.findLast(liveMessages, ({ id }) => id === entry.messageId).pipe(
          Option.getOrUndefined,
        ),
        anchors: anchorsFor(entry.messageId),
      });

      return {
        messageId: entry.messageId,
        pendingClientPart: pendingClientPartOf({ message: turnMessageOf(entry), segments }),
        failed: Option.isSome(turnFailure(segments)),
      };
    }),
    Option.getOrUndefined,
  );
