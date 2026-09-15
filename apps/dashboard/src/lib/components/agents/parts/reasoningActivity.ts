import type { PartByType } from "$lib/components/agents/parts/types";
import type { PartActivity } from "./activity";
import { Option } from "effect";
import { lowerFirst, ongoingLabel, settledLabel } from "./sentence";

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

const getSummaryDetail = (text: string) =>
  Option.match(Option.fromNullable(getProvisionalReasoningHeading(text)), {
    onNone: () => text.trim(),
    onSome: () => "",
  });

export const getReasoningDetail = (part: PartByType<"reasoning">) => {
  const firstLineEnd = part.text.indexOf("\n");

  if (firstLineEnd === -1) return getSummaryDetail(part.text);

  const detail = part.text.slice(firstLineEnd + 1);
  return detail.trim().length > 0 ? detail : "";
};

const getHeadingLabel = (heading: string | undefined, streaming: boolean) => {
  if (!heading) return ongoingLabel("Thinking");

  return streaming ? ongoingLabel(heading) : settledLabel(heading);
};

export const getReasoningActivity = (part: PartByType<"reasoning">): PartActivity => {
  const streaming = part.state === "streaming";

  if (getReasoningDetail(part).length === 0) {
    return {
      icon: { type: "dot" },
      label: getHeadingLabel(getProvisionalReasoningHeading(part.text), streaming),
    };
  }

  const firstLineEnd = part.text.indexOf("\n");
  const firstLine = (firstLineEnd === -1 ? part.text : part.text.slice(0, firstLineEnd)).trim();
  const isDescriptive = firstLine.startsWith("**") && firstLine.endsWith("**");
  const description = isDescriptive ? lowerFirst(firstLine.slice(2, -2).trim()) : "";

  if (streaming) {
    return {
      icon: { type: "brain" },
      label: description ? ongoingLabel(`Thinking about ${description}`) : ongoingLabel("Thinking"),
    };
  }

  return {
    icon: { type: "brain" },
    label: description ? settledLabel(`Thought about ${description}`) : "Reasoned.",
  };
};
