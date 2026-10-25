import type {
  ProbableParticipant,
  SummaryItemProbableOptions,
  SummaryProbableRefsOptions,
} from "./types";
import { isProbableResolution } from "@reintersect/voice";
import { Array, Option } from "effect";
import { segmentCiteSeqs } from "#debrief/cites";
import { callDebriefRef } from "#debrief/refs";
import { callSummaryItemCredit } from "#summary/items";

const isProbableVoice = ({ kind, voiceResolution }: ProbableParticipant) =>
  kind === "voice" && isProbableResolution(voiceResolution);

export const summaryItemProbable = ({
  handle,
  segmentSeqs,
  handles,
  participants,
  segments,
}: SummaryItemProbableOptions) => {
  const cited = new Set(segmentSeqs);
  const speakers = new Set(
    Array.filterMap(segments, ({ seq, participantId }) =>
      Option.liftPredicate(participantId, () => cited.has(seq)),
    ),
  );
  const own = Array.filter(participants, ({ id }) => handle !== null && handles.get(id) === handle);
  const heard = Array.filter(own, ({ id }) => speakers.has(id));
  const judged = Array.isNonEmptyReadonlyArray(heard) ? heard : own;

  return Array.isNonEmptyReadonlyArray(judged) && Array.every(judged, isProbableVoice);
};

export const summaryProbableRefs = ({ summary, ...context }: SummaryProbableRefsOptions) => {
  const probable = (handle: string | null, cites: ReadonlyArray<string>) =>
    summaryItemProbable({ ...context, handle, segmentSeqs: segmentCiteSeqs(cites) });

  return [
    ...Array.filterMap(summary.nextSteps, ({ owner, cites }, index) =>
      Option.liftPredicate(callDebriefRef({ _tag: "nextStep", index }), () =>
        probable(owner, cites),
      ),
    ),
    ...Array.flatMap(summary.topics, ({ items }, topic) =>
      Array.filterMap(items, (item, index) =>
        Option.liftPredicate(callDebriefRef({ _tag: "item", topic, item: index }), () =>
          probable(callSummaryItemCredit(item), item.cites),
        ),
      ),
    ),
  ];
};
