import { Array, Either, Match, Option, pipe, Schema } from "effect";
import { captures, type FakeAnswer } from "./modelText";

const EVENTS_BLOCK = /<events>\n(?<json>[\s\S]*)\n<\/events>/;

const UNTITLED = "A conversation";

const UNNAMED = "Someone";

const eventFields = {
  id: Schema.String,
  title: Schema.NullOr(Schema.String),
  circle: Schema.NullOr(Schema.String),
};

const BriefEvent = Schema.Union(
  Schema.Struct({
    ...eventFields,
    kind: Schema.Literal("agent run"),
    agentName: Schema.String,
    outcome: Schema.Literal("finished", "failed", "changes"),
  }),
  Schema.Struct({
    ...eventFields,
    kind: Schema.Literal("made a decision"),
    by: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({ ...eventFields, kind: Schema.Literal("sounds agreed") }),
  Schema.Struct({ ...eventFields, kind: Schema.Literal("status changed"), to: Schema.String }),
  Schema.Struct({ ...eventFields, kind: Schema.Literal("call recap ready") }),
  Schema.Struct({
    ...eventFields,
    kind: Schema.Literal("story status changed"),
    to: Schema.String,
  }),
);

type BriefEvent = typeof BriefEvent.Type;

const RUN_PHRASES = {
  finished: "finished",
  failed: "failed on",
  changes: "left changes to review for",
} as const;

const told = (event: BriefEvent) => {
  const subject = event.title ?? UNTITLED;

  return Match.value(event).pipe(
    Match.discriminatorsExhaustive("kind")({
      "agent run": ({ agentName, outcome }) => ({
        section: "agents",
        text: `${agentName} ${RUN_PHRASES[outcome]} ${subject}`,
      }),
      "made a decision": ({ by }) => ({
        section: "decided",
        text: `${by ?? UNNAMED} decided ${subject}`,
      }),
      "sounds agreed": () => ({ section: "agreed", text: `${subject} sounds Agreed` }),
      "status changed": ({ to }) => ({ section: "moved", text: `${subject} moved to ${to}` }),
      "call recap ready": () => ({
        section: "moved",
        text: `The recap for ${subject} is ready`,
      }),
      "story status changed": ({ to }) => ({
        section: "moved",
        text: `The story ${subject} moved to ${to}`,
      }),
    }),
  );
};

const sentenceFor = (event: BriefEvent) => {
  const { section, text } = told(event);
  const place = event.circle === null ? "" : ` in ${event.circle}`;

  return { section, text: `${text}${place}.`, eventIds: [event.id], sure: true };
};

export const homeBriefAnswer = (prompt: string): FakeAnswer =>
  pipe(
    captures(EVENTS_BLOCK, Schema.Struct({ json: Schema.String }))(prompt),
    Option.flatMap(({ json }) =>
      Schema.decodeUnknownOption(Schema.parseJson(Schema.Array(BriefEvent)))(json),
    ),
    Either.fromOption(() => "no readable <events> list"),
    Either.map((events) => ({ sentences: Array.map(events, sentenceFor) })),
  );
