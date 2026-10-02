import { Schema } from "effect";

export const AgentClientToolNameSchema = Schema.Literal("createConnection", "multiChoice");

export type AgentClientToolName = typeof AgentClientToolNameSchema.Type;

export const ConnectionToolkitSlug = Schema.String.pipe(
  Schema.annotations({
    description:
      'Slug of the app to connect, exactly as it appears in the toolkit metadata returned by CheckConnections or tool search — for example "gmail", "linear", "notion". Never invent a slug.',
  }),
);

export const CreateConnectionOutput = Schema.Union(
  Schema.Struct({
    toolkitSlug: ConnectionToolkitSlug,
    outcome: Schema.Literal("connected"),
  }).pipe(
    Schema.annotations({
      description: "The user signed in and the app is now connected and ready to use.",
    }),
  ),
  Schema.Struct({
    toolkitSlug: ConnectionToolkitSlug,
    outcome: Schema.Literal("alreadyConnected"),
  }).pipe(
    Schema.annotations({
      description:
        "The app was already connected, so the user was not asked. Proceed as if it had just been connected.",
    }),
  ),
  Schema.Struct({
    toolkitSlug: ConnectionToolkitSlug,
    outcome: Schema.Literal("cancelled"),
  }).pipe(
    Schema.annotations({
      description:
        "The user declined to connect the app. Do not ask again in this turn; continue without it and tell the user what you cannot do.",
    }),
  ),
  Schema.Struct({
    toolkitSlug: ConnectionToolkitSlug,
    outcome: Schema.Literal("failed"),
    reason: Schema.String.pipe(
      Schema.annotations({
        description: "Short user-facing explanation of why connecting did not complete.",
      }),
    ),
  }).pipe(
    Schema.annotations({
      description:
        "Connecting started but did not complete. Report the reason to the user and offer to try again.",
    }),
  ),
);

export const MultiChoiceOutput = Schema.Struct({
  answers: Schema.Array(
    Schema.Union(
      Schema.Struct({
        question: Schema.String.pipe(
          Schema.annotations({
            description: "Title of the question this answers, exactly as asked.",
          }),
        ),
        selected: Schema.Literal("reply"),
        reply: Schema.String.pipe(
          Schema.annotations({
            description: "The chosen reply, exactly as offered.",
          }),
        ),
      }).pipe(
        Schema.annotations({
          description: "The user picked one of the offered replies.",
        }),
      ),
      Schema.Struct({
        question: Schema.String,
        selected: Schema.Literal("replies"),
        replies: Schema.Array(Schema.String).pipe(
          Schema.minItems(1),
          Schema.annotations({
            description: "Every chosen reply, exactly as offered, in the order they were offered.",
          }),
        ),
      }).pipe(
        Schema.annotations({
          description: "The user picked several of the offered replies on a multi-select question.",
        }),
      ),
      Schema.Struct({
        question: Schema.String,
        selected: Schema.Literal("userTyped"),
        answer: Schema.String,
      }).pipe(
        Schema.annotations({
          description: "The user typed their own answer instead of picking an offered reply.",
        }),
      ),
      Schema.Struct({
        question: Schema.String,
        selected: Schema.Literal("skipped"),
      }).pipe(
        Schema.annotations({
          description: "The user chose not to answer this question.",
        }),
      ),
    ),
  ).pipe(
    Schema.annotations({
      description: "One answer per question, in the same order as asked.",
    }),
  ),
});

interface CancelledCreateConnectionInput {
  readonly toolkitSlug: string;
}

interface CancelledMultiChoiceInput {
  readonly questions: ReadonlyArray<{ readonly title: string }>;
}

export const agentClientToolCancellations = {
  createConnection: ({ toolkitSlug }: CancelledCreateConnectionInput) => ({
    toolkitSlug,
    outcome: "cancelled" as const,
  }),
  multiChoice: ({ questions }: CancelledMultiChoiceInput) => ({
    answers: questions.map(({ title }) => ({ question: title, selected: "skipped" as const })),
  }),
} as const;
