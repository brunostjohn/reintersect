import { Array, Match, Order, pipe, Schema } from "effect";
import { ActivitySubjectKindSchema } from "./activity";
import {
  HOME_BRIEF_AGENT_NAMES,
  HomeBriefAgentKindSchema,
  HomeBriefSourceFields,
  homeBriefSourcesOf,
} from "./activityBriefSources";
import { ActivityLinkFocusSchema } from "./activityLink";
import { type ConversationPhase, ConversationPhaseSchema } from "./circleChat";

export const HomeBriefSectionSchema = Schema.Literal("agents", "decided", "agreed", "moved");

export type HomeBriefSection = typeof HomeBriefSectionSchema.Type;

export const HOME_BRIEF_SECTIONS: ReadonlyArray<HomeBriefSection> = [
  "agents",
  "decided",
  "agreed",
  "moved",
];

export const HOME_BRIEF_MIN_SENTENCES = 5;

export const HOME_BRIEF_MAX_SENTENCES = 12;

export const HOME_SINCE_MAX_LINES = 3;

export const HomeBriefCitationSchema = Schema.Struct({
  kind: ActivitySubjectKindSchema,
  id: Schema.String,
  messageId: Schema.NullOr(Schema.String),
  circleId: Schema.NullOr(Schema.String),
  focus: Schema.optional(Schema.NullOr(ActivityLinkFocusSchema)),
});

export type HomeBriefCitation = typeof HomeBriefCitationSchema.Type;

export const HomeBriefSentenceSchema = Schema.Struct({
  id: Schema.String,
  section: HomeBriefSectionSchema,
  text: Schema.String,
  sure: Schema.Boolean,
  citations: Schema.Array(HomeBriefCitationSchema),
  ...HomeBriefSourceFields,
});

export type HomeBriefSentence = typeof HomeBriefSentenceSchema.Type;

export const HomeBriefSentencesSchema = Schema.Array(HomeBriefSentenceSchema);

const EventBase = {
  id: Schema.String,
  title: Schema.NullOr(Schema.String),
  circleId: Schema.NullOr(Schema.String),
  circleName: Schema.NullOr(Schema.String),
  at: Schema.Number,
  ...HomeBriefSourceFields,
};

export const HomeBriefEventSchema = Schema.Union(
  Schema.TaggedStruct("agentRun", {
    ...EventBase,
    conversationId: Schema.String,
    agentKind: HomeBriefAgentKindSchema,
    outcome: Schema.Literal("finished", "failed", "changes"),
    outcomeLine: Schema.NullOr(Schema.String),
  }),
  Schema.TaggedStruct("decided", {
    ...EventBase,
    postId: Schema.String,
    actorName: Schema.NullOr(Schema.String),
    messageId: Schema.NullOr(Schema.String),
  }),
  Schema.TaggedStruct("agreed", {
    ...EventBase,
    postId: Schema.String,
    messageId: Schema.NullOr(Schema.String),
  }),
  Schema.TaggedStruct("moved", {
    ...EventBase,
    postId: Schema.String,
    phase: ConversationPhaseSchema,
    messageId: Schema.NullOr(Schema.String),
  }),
  Schema.TaggedStruct("recap", {
    ...EventBase,
    callId: Schema.String,
  }),
);

export type HomeBriefEvent = typeof HomeBriefEventSchema.Type;

export const homeBriefSectionOf = (event: HomeBriefEvent): HomeBriefSection =>
  Match.value(event).pipe(
    Match.tag("agentRun", () => "agents" as const),
    Match.tag("decided", () => "decided" as const),
    Match.tag("agreed", () => "agreed" as const),
    Match.tag("moved", "recap", () => "moved" as const),
    Match.exhaustive,
  );

export const homeBriefCitationOf = (event: HomeBriefEvent): HomeBriefCitation =>
  Match.value(event).pipe(
    Match.tag("agentRun", ({ conversationId, circleId }) => ({
      kind: "agentChat" as const,
      id: conversationId,
      messageId: null,
      circleId,
      focus: null,
    })),
    Match.tag("decided", "moved", ({ id, postId, messageId, circleId }) => ({
      kind: "conversation" as const,
      id: postId,
      messageId,
      circleId,
      focus: { _tag: "occurrence" as const, occurrenceKey: `status:${id}` },
    })),
    Match.tag("agreed", ({ id, postId, messageId, circleId }) => ({
      kind: "conversation" as const,
      id: postId,
      messageId,
      circleId,
      focus: { _tag: "occurrence" as const, occurrenceKey: `status:${id}:agreed` },
    })),
    Match.tag("recap", ({ callId, circleId }) => ({
      kind: "call" as const,
      id: callId,
      messageId: null,
      circleId,
      focus: null,
    })),
    Match.exhaustive,
  );

const sectionRank = (section: HomeBriefSection) => HOME_BRIEF_SECTIONS.indexOf(section);

const bySectionThenNewest = Order.combine(
  Order.mapInput(Order.number, (event: HomeBriefEvent) => sectionRank(homeBriefSectionOf(event))),
  Order.reverse(Order.mapInput(Order.number, (event: HomeBriefEvent) => event.at)),
);

const byNewest = Order.reverse(Order.mapInput(Order.number, (event: HomeBriefEvent) => event.at));

export const selectHomeBriefEvents = (events: ReadonlyArray<HomeBriefEvent>) =>
  pipe(Array.sort(events, bySectionThenNewest), Array.take(HOME_BRIEF_MAX_SENTENCES));

export const selectHomeSinceEvents = (events: ReadonlyArray<HomeBriefEvent>) =>
  pipe(Array.sort(events, byNewest), Array.take(HOME_SINCE_MAX_LINES));

interface AgentLineInputs {
  readonly agent: string;
  readonly title: string;
}

interface TitleInputs {
  readonly title: string;
}

interface DecidedInputs extends TitleInputs {
  readonly name: string;
}

interface AgreedInputs extends TitleInputs {
  readonly circle: string;
}

interface MovedInputs extends AgreedInputs {
  readonly status: string;
}

interface StatusInputs {
  readonly phase: ConversationPhase;
}

export interface HomeBriefPhrases {
  readonly agentFinished: (inputs: AgentLineInputs) => string;
  readonly agentChanges: (inputs: AgentLineInputs) => string;
  readonly agentFailed: (inputs: TitleInputs) => string;
  readonly decided: (inputs: DecidedInputs) => string;
  readonly decidedUnattributed: (inputs: TitleInputs) => string;
  readonly agreed: (inputs: AgreedInputs) => string;
  readonly moved: (inputs: MovedInputs) => string;
  readonly recap: (inputs: TitleInputs) => string;
  readonly untitled: () => string;
  readonly status: (inputs: StatusInputs) => string;
}

export const renderHomeBriefLine = (event: HomeBriefEvent, phrases: HomeBriefPhrases) => {
  const title = event.title ?? phrases.untitled();
  const circle = event.circleName ?? "";

  return Match.value(event).pipe(
    Match.tag("agentRun", ({ agentKind, outcome, outcomeLine }) => {
      const agent = HOME_BRIEF_AGENT_NAMES[agentKind];
      const line = Match.value(outcome).pipe(
        Match.when("finished", () => phrases.agentFinished({ agent, title })),
        Match.when("changes", () => phrases.agentChanges({ agent, title })),
        Match.when("failed", () => phrases.agentFailed({ title })),
        Match.exhaustive,
      );

      return outcomeLine === null ? line : `${line} ${outcomeLine}`;
    }),
    Match.tag("decided", ({ actorName }) =>
      actorName === null
        ? phrases.decidedUnattributed({ title })
        : phrases.decided({ name: actorName, title }),
    ),
    Match.tag("agreed", () => phrases.agreed({ title, circle })),
    Match.tag("moved", ({ phase }) =>
      phrases.moved({ title, status: phrases.status({ phase }), circle }),
    ),
    Match.tag("recap", () => phrases.recap({ title })),
    Match.exhaustive,
  );
};

export const templateHomeBriefSentences = (
  events: ReadonlyArray<HomeBriefEvent>,
  phrases: HomeBriefPhrases,
) =>
  Array.map(
    selectHomeBriefEvents(events),
    (event): HomeBriefSentence => ({
      id: event.id,
      section: homeBriefSectionOf(event),
      text: renderHomeBriefLine(event, phrases),
      sure: true,
      citations: [homeBriefCitationOf(event)],
      ...homeBriefSourcesOf([event]),
    }),
  );
