import { clientTool } from "@reintersect/effect/ai/clientTool";
import { Schema } from "effect";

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

export const multiChoice = clientTool({
  description:
    'Ask the human user up to four questions in one interactive prompt rendered in the app. Use this whenever you are uncertain about requirements, preferences, or direction before acting — asking a quick question is better than guessing wrong. Each question shows its title (and optional subtitle) with its replies displayed as a numbered list in the given order; the user answers each question by picking a reply or typing their own answer, and may decline any question. Generation pauses until the user responds. Each answer echoes its question title and is either an offered reply (selected: "reply"), free text (selected: "userTyped"), or a declined question (selected: "skipped").',
  inputSchema: Schema.Struct({
    questions: Schema.Array(
      Schema.Struct({
        title: Schema.String.pipe(
          Schema.annotations({
            description:
              "The question to ask the user, shown as the prompt's headline. Clear, specific, and answerable by one of the replies.",
          }),
        ),
        subtitle: Schema.String.pipe(
          Schema.annotations({
            description:
              "Optional supporting line shown beneath the title — context or stakes of the question.",
          }),
          Schema.optional,
        ),
        replies: Schema.Array(
          Schema.Struct({
            reply: Schema.String.pipe(
              Schema.annotations({
                description:
                  "Short label for this possible answer; echoed back verbatim if chosen.",
              }),
            ),
            replySubtitle: Schema.String.pipe(
              Schema.annotations({
                description:
                  "One sentence of extra detail shown beneath the reply — what choosing it means or implies.",
              }),
            ),
            recommended: Schema.Boolean.pipe(
              Schema.annotations({
                description:
                  'Set true when this reply is your genuinely recommended answer; it is shown to the user with a "Recommended" tag. At most one per question, and most questions should have none — reserve it for a clear best option.',
              }),
              Schema.optional,
            ),
          }),
        ).pipe(
          Schema.minItems(2),
          Schema.annotations({
            description:
              "The possible answers for this question, displayed to the user numbered 1, 2, 3… in the order given. At least two.",
          }),
        ),
      }),
    ).pipe(
      Schema.minItems(1),
      Schema.maxItems(4),
      Schema.annotations({
        description: "The questions to ask in this prompt, shown in order. One to four.",
      }),
    ),
  }),
  outputSchema: MultiChoiceOutput,
});
