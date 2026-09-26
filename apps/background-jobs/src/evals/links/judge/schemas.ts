import { Schema } from "effect";

export const LinkContextGroundingSchema = Schema.Literal("grounded", "partly", "ungrounded");

export const LinkContextRelevanceSchema = Schema.Literal("relevant", "descriptive", "off");

export const LinkContextPlainnessSchema = Schema.Literal("plain", "jargon");

export const LinkContextJudgeVerdictSchema = Schema.Struct({
  grounding: LinkContextGroundingSchema.annotations({
    description:
      "grounded when every claim in the line is supported by the item, the thread or the memory; partly when one detail is not; ungrounded when the main claim is not",
  }),
  relevance: LinkContextRelevanceSchema.annotations({
    description:
      "relevant when the line ties the item to something said in the thread; descriptive when it only describes the item; off when it misreads the thread or the item",
  }),
  plainness: LinkContextPlainnessSchema.annotations({
    description: "plain when someone who does not build software can read it; jargon otherwise",
  }),
  reason: Schema.String.annotations({ description: "One sentence explaining the verdicts" }),
});

export type LinkContextJudgeVerdict = typeof LinkContextJudgeVerdictSchema.Type;

export class LinkContextJudgeError extends Schema.TaggedError<LinkContextJudgeError>()(
  "LinkContextJudgeError",
  { message: Schema.String },
) {}
