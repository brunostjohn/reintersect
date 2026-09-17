export type ReasoningShape =
  | "plainNoDetail"
  | "provisionalHeading"
  | "closedHeadingOnly"
  | "descriptiveWithDetail"
  | "plainWithDetail"
  | "empty";

const DETAIL = [
  "The worker retries on 429 but not on 402, so a billing failure has to surface immediately instead of burning the ladder.",
  "Each attempt doubles the backoff and jitters it, which keeps a provider outage from synchronising every open conversation.",
  "That leaves the parked reader as the only case worth compensating, and the anchor already handles it.",
].join(" ");

export const REASONING_TEXT: Record<ReasoningShape, string> = {
  plainNoDetail: "Weighing the options.",
  provisionalHeading: "**Planning the retry ladder",
  closedHeadingOnly: "**Planning the retry ladder**",
  descriptiveWithDetail: `**The retry ladder**\n\n${DETAIL}`,
  plainWithDetail: `First pass over the failure modes.\n${DETAIL}`,
  empty: "",
};

interface ReasoningPartOptions {
  shape: ReasoningShape;
  state: "streaming" | "done";
}

export const reasoningPart = ({ shape, state }: ReasoningPartOptions) => ({
  type: "reasoning" as const,
  state,
  text: REASONING_TEXT[shape],
});

export const longReasoningPart = (index: number) => ({
  type: "reasoning" as const,
  state: "done" as const,
  text: `**Tracing turn ${index}**\n${DETAIL.repeat(3 + (index % 4))}`,
});
