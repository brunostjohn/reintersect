import type { TranscriptReasoningItemPreview } from "@reintersect/database/agentTranscript";
import type { PartByType } from "$lib/components/agents/parts/types";
import type { PartActivity } from "./activity";
import { m } from "@reintersect/copy/messages";
import {
  getReasoningHeading,
  startsWithReasoningHeading,
} from "@reintersect/database/agentTranscript";
import { Array } from "effect";
import { lowerFirst, ongoingLabel, settledLabel } from "./sentence";

export { getReasoningHeading, startsWithReasoningHeading };

export type ReasoningPart = PartByType<"reasoning"> | TranscriptReasoningItemPreview;

const SENTENCE_SEGMENTER = new Intl.Segmenter(undefined, { granularity: "sentence" });

const NON_WHITESPACE = /\S/;

const firstMeaningfulLine = (text: string) => {
  const started = text.trimStart();
  const end = started.indexOf("\n");

  return end === -1 ? started : started.slice(0, end);
};

export const getClosedReasoningHeading = (text: string) => {
  const line = firstMeaningfulLine(text).trim();

  if (line.length <= 4 || !line.endsWith("**")) return;

  return getReasoningHeading(line);
};

export const getReasoningFlags = (part: ReasoningPart) => {
  if ("headed" in part) {
    const { headed, empty, hasDetail } = part;

    return { headed, empty, hasDetail };
  }

  const started = part.text.trimStart();
  const headed = startsWithReasoningHeading(started);
  const empty = started.length === 0;

  if (!headed) return { headed, empty, hasDetail: !empty };

  const headingEnd = started.indexOf("\n");

  return {
    headed,
    empty,
    hasDetail: headingEnd !== -1 && NON_WHITESPACE.test(started.slice(headingEnd + 1)),
  };
};

export const getReasoningDetail = ({ text }: Pick<ReasoningPart, "text">) => {
  const started = text.trimStart();

  if (!startsWithReasoningHeading(started)) return started.trim();

  const headingEnd = started.indexOf("\n");

  return headingEnd === -1 ? "" : started.slice(headingEnd + 1).trim();
};

export const splitReasoningSentences = (text: string) =>
  text
    .split("\n")
    .flatMap((line) =>
      line.trim().length === 0
        ? []
        : [...SENTENCE_SEGMENTER.segment(line)].map(({ segment }) => segment.trim()),
    )
    .filter((sentence) => sentence.length > 0);

const getHeadingLabel = (heading: string, streaming: boolean) =>
  streaming ? ongoingLabel(heading) : settledLabel(heading);

interface ReasoningLabelOptions {
  description?: string;
  streaming: boolean;
  duration?: string;
}

const getReasoningLabel = ({ description, streaming, duration }: ReasoningLabelOptions) => {
  if (description) {
    return streaming
      ? ongoingLabel(m.agents_activity_reasoning_thinking_about({ description }))
      : settledLabel(m.agents_activity_reasoning_thought_about({ description }));
  }

  if (streaming) {
    const thinking = ongoingLabel(m.common_status_thinking());

    return duration ? m.common_labels_label_with_duration({ label: thinking, duration }) : thinking;
  }

  return duration
    ? m.agents_activity_reasoning_thought_for({ duration })
    : m.agents_activity_reasoning_reasoned();
};

export const getReasoningRunActivity = (
  parts: Array.NonEmptyReadonlyArray<ReasoningPart>,
  duration?: string,
): PartActivity => {
  const icon = { type: "brain" } as const;
  const streaming = Array.lastNonEmpty(parts).state === "streaming";
  const heading = getReasoningHeading(Array.headNonEmpty(parts).text);

  if (!parts.some((part) => getReasoningFlags(part).hasDetail)) {
    return {
      icon,
      label:
        heading === undefined
          ? getReasoningLabel({ streaming, duration })
          : getHeadingLabel(heading, streaming),
    };
  }

  return {
    icon,
    label: getReasoningLabel({ description: heading && lowerFirst(heading), streaming, duration }),
  };
};

export const getReasoningActivity = (part: ReasoningPart, duration?: string) =>
  getReasoningRunActivity([part], duration);
