import type { PartByType } from "./types";
import { projectItemPreview } from "@reintersect/database/agentTranscript";

export interface ReasoningFixtureOptions {
  text: string;
  state?: "streaming" | "done";
  startedAt?: number;
  finishedAt?: number;
}

export const reasoningFixture = ({
  state = "done",
  ...fields
}: ReasoningFixtureOptions): PartByType<"reasoning"> => ({ type: "reasoning", state, ...fields });

export const reasoningPreviewFixture = (part: PartByType<"reasoning">) => {
  const preview = projectItemPreview({
    partIndex: 0,
    stepIndex: 0,
    segmentAnchor: 0,
    hidden: false,
    part,
  });

  if (!("headed" in preview)) throw new Error("expected a reasoning preview");

  return preview;
};
