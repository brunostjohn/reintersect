import type { PartByType } from "$lib/components/agents/parts/types";
import type { PartActivity } from "./activity";
import { m } from "@reintersect/copy/messages";
import { lowerFirst, ongoingLabel, settledLabel } from "./sentence";

const SENTENCE_SEGMENTER = new Intl.Segmenter(undefined, { granularity: "sentence" });

const firstMeaningfulLine = (text: string) => {
  const started = text.trimStart();
  const end = started.indexOf("\n");

  return end === -1 ? started : started.slice(0, end);
};

const getProvisionalReasoningHeading = (text: string) => {
  const normalized = text.trim();

  if (!normalized.startsWith("**")) return;

  const closingIndex = normalized.indexOf("**", 2);

  if (closingIndex === -1) {
    const heading = normalized.slice(2);

    if (heading.includes("\n")) return;

    return heading.trim();
  }

  if (normalized.slice(closingIndex + 2).trim().length > 0) return;

  return normalized.slice(2, closingIndex).trim();
};

export const getReasoningHeading = (text: string) =>
  getProvisionalReasoningHeading(firstMeaningfulLine(text));

export const startsWithReasoningHeading = (text: string) => getReasoningHeading(text) !== undefined;

export const getClosedReasoningHeading = (text: string) => {
  const line = firstMeaningfulLine(text).trim();

  if (line.length <= 4 || !line.endsWith("**")) return;

  return getProvisionalReasoningHeading(line);
};

export const getReasoningDetail = (part: PartByType<"reasoning">) => {
  const text = part.text.trimStart();

  if (!startsWithReasoningHeading(text)) return text.trim();

  const headingEnd = text.indexOf("\n");

  return headingEnd === -1 ? "" : text.slice(headingEnd + 1).trim();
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

export const getReasoningActivity = (
  part: PartByType<"reasoning">,
  duration?: string,
): PartActivity => {
  const icon = { type: "brain" } as const;
  const streaming = part.state === "streaming";
  const heading = getReasoningHeading(part.text);

  if (getReasoningDetail(part).length === 0) {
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
