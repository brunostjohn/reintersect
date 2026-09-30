import { Schema } from "effect";
import { CallDebriefAnnotationKindSchema } from "#schema/debrief";

const CITE_DESCRIPTION =
  'A memory id shown in <memory>, such as "mem_3", or a transcript segment id shown in <transcript>, such as "s12".';

const debriefCites = (description: string) =>
  Schema.propertySignature(
    Schema.Array(Schema.String.annotations({ description: CITE_DESCRIPTION })),
  ).annotations({ description });

const CallDebriefLedeGenerationSchema = Schema.Struct({
  text: Schema.propertySignature(Schema.String).annotations({
    description:
      "At most three short sentences and 400 characters on what memory changes about this call, without ids.",
  }),
  cites: debriefCites(
    "1 to 8 ids that support the lede, with at least one memory id from <memory>.",
  ),
}).annotations({ description: "The opening lines members read above the recap." });

const CallDebriefAnnotationGenerationSchema = Schema.Struct({
  ref: Schema.propertySignature(Schema.String).annotations({
    description:
      'The label of the recap entry this line adds to, as shown in <recap>: "t0.i2" for topic 0 item 2, or "n1" for next step 1.',
  }),
  kind: Schema.propertySignature(CallDebriefAnnotationKindSchema).annotations({
    description:
      'What memory adds: "changed", "contradicts", "history", or "consistency" only when the rules allow it.',
  }),
  text: Schema.propertySignature(Schema.String).annotations({
    description: "One observation of at most 200 characters, without ids.",
  }),
  cites: debriefCites(
    "1 to 4 ids that support the line, with at least one memory id from <memory>.",
  ),
}).annotations({ description: "One line of memory under a recap entry." });

export const CallDebriefWireGenerationSchema = Schema.Struct({
  lede: Schema.propertySignature(Schema.NullOr(CallDebriefLedeGenerationSchema)).annotations({
    description: "The opening lines, or null when nothing from memory matters enough.",
  }),
  annotations: Schema.propertySignature(
    Schema.Array(CallDebriefAnnotationGenerationSchema),
  ).annotations({
    description:
      "Lines under recap entries that memory knows more about. Empty when memory adds nothing.",
  }),
});

export type CallDebriefWireGeneration = typeof CallDebriefWireGenerationSchema.Type;

export type CallDebriefAnnotationWireGeneration = CallDebriefWireGeneration["annotations"][number];
