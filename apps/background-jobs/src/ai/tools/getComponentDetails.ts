import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Effect, Schema } from "effect";
import { describeComponents } from "#ai/markdown/componentDetails";

const ComponentAttributeSchema = Schema.Struct({
  name: Schema.String,
  description: Schema.String,
});

const ComponentSummarySchema = Schema.Struct({
  name: Schema.String,
  placement: Schema.Literal("inline", "block"),
  selfClosing: Schema.Boolean,
  parent: Schema.optional(Schema.String),
  description: Schema.String,
  example: Schema.String,
  whenToUse: Schema.String,
  attributes: Schema.Array(ComponentAttributeSchema),
});

const ComponentDetailSchema = Schema.Struct({
  ...ComponentSummarySchema.fields,
  children: Schema.Array(ComponentSummarySchema),
});

export const GetComponentDetails = Tool.make("GetComponentDetails", {
  description:
    "Fetch the exact contract for one or more rich-response components from the Component index: placement, whether the tag is self-closing, every attribute with its meaning, a complete example, when to use it, and the child tags it composes. Call it with every component you intend to use in a reply whose contract is not already in your context. Unknown names come back in unknown alongside the available names; the call never fails.",
  parameters: {
    names: Schema.Array(
      Schema.String.pipe(
        Schema.minLength(1),
        Schema.maxLength(64),
        Schema.annotations({
          description:
            'One component name exactly as the Component index spells it, for example "Steps".',
        }),
      ),
    ).pipe(
      Schema.minItems(1),
      Schema.maxItems(12),
      Schema.annotations({
        description:
          'Component names from the index, such as ["Steps", "Callout"]. Asking for a child such as Step returns its parent family.',
      }),
    ),
  },
  success: Schema.Struct({
    components: Schema.Array(ComponentDetailSchema),
    compositionNotes: Schema.optional(Schema.String),
    unknown: Schema.Array(Schema.String),
    available: Schema.Array(Schema.String),
  }),
  failure: Schema.Any,
})
  .annotate(Tool.Title, "Get Component Details")
  .annotate(InvocationStatus, {
    invoking: "Loading component details",
    invoked: "Loaded component details",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const GetComponentDetailsLive = ({ names }: Tool.Parameters<typeof GetComponentDetails>) =>
  Effect.succeed(describeComponents(names));
