import { Option, Schema } from "effect";

export const POLL_MAX_QUESTION_LENGTH = 300;
export const POLL_MAX_OPTION_LENGTH = 200;
export const POLL_MAX_OPTIONS = 20;

export const PollDeadlineSchema = Schema.NullOr(
  Schema.Int.pipe(Schema.between(0, 8_640_000_000_000_000)),
);

const PollIdSchema = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_-]{1,64}$/));

export const PollAttrsSchema = Schema.Struct({
  id: PollIdSchema,
  question: Schema.String.pipe(Schema.maxLength(POLL_MAX_QUESTION_LENGTH)),
  options: Schema.Array(
    Schema.Struct({
      id: PollIdSchema,
      label: Schema.String.pipe(Schema.maxLength(POLL_MAX_OPTION_LENGTH)),
    }),
  ).pipe(Schema.maxItems(POLL_MAX_OPTIONS)),
  allowMultiple: Schema.Boolean,
  closesAt: PollDeadlineSchema,
  published: Schema.Boolean,
});

export type PollAttrs = typeof PollAttrsSchema.Type;

export const PublishedPollAttrsSchema = PollAttrsSchema.pipe(
  Schema.filter((attrs) => {
    if (attrs.question.trim() === "") return "Poll question is required";
    if (attrs.options.length < 2) return "Poll needs at least two options";
    if (attrs.options.some(({ label }) => label.trim() === "")) return "Poll options are required";
    if (new Set(attrs.options.map(({ id }) => id)).size !== attrs.options.length) {
      return "Poll option IDs must be unique";
    }
    if (
      new Set(attrs.options.map(({ label }) => label.trim().toLowerCase())).size !==
      attrs.options.length
    ) {
      return "Poll options must be distinct";
    }

    return true;
  }),
);

export const isPollComplete = Schema.is(PublishedPollAttrsSchema);

export const pollDefinitionEqual = (left: PollAttrs, right: PollAttrs) =>
  left.question === right.question &&
  left.allowMultiple === right.allowMultiple &&
  left.options.length === right.options.length &&
  left.options.every(
    (option, index) =>
      option.id === right.options[index]?.id && option.label === right.options[index]?.label,
  );

export const pollText = (attrs: unknown) =>
  Option.match(Schema.decodeUnknownOption(PollAttrsSchema)(attrs), {
    onNone: () => "",
    onSome: ({ question, options }) =>
      [question, ...options.map(({ label }) => `- ${label}`)].join("\n"),
  });

export const clonePoll = (attrs: PollAttrs, createId: () => string): PollAttrs => ({
  ...attrs,
  id: createId(),
  options: attrs.options.map(({ label }) => ({ id: createId(), label })),
  closesAt: null,
  published: false,
});
