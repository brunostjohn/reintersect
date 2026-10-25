import { Schema } from "effect";

export const VOICE_MEMO_SUMMARY_VERSION = 1;

export const MEMO_SUMMARY_LIMITS = {
  headline: 80,
  gist: 320,
  topics: 4,
  topicTitle: 80,
  topicSummary: 320,
  items: 16,
  itemText: 300,
} as const;

const text = (maxLength: number, description: string) =>
  Schema.propertySignature(
    Schema.String.pipe(Schema.minLength(1), Schema.maxLength(maxLength)),
  ).annotations({ description });

const SegmentSeqSchema = Schema.Int.annotations({
  description:
    "The seq of a line shown in <transcript>, such as 4 for the line that starts with [s4].",
});

const speakerIndex = (description: string) =>
  Schema.propertySignature(Schema.NullOr(Schema.Int)).annotations({
    description: `${description} A speaker index from <speakers>, or null.`,
  });

export const VoiceMemoItemKindSchema = Schema.Literal("note", "action", "ask", "agreement");

export const VoiceMemoTopicSchema = Schema.Struct({
  title: text(MEMO_SUMMARY_LIMITS.topicTitle, "Two to six words naming the subject."),
  summary: text(
    MEMO_SUMMARY_LIMITS.topicSummary,
    "One or two sentences on what the memo says about the subject.",
  ),
  segmentSeqs: Schema.propertySignature(Schema.Array(SegmentSeqSchema)).annotations({
    description: "The seqs of the lines about this topic.",
  }),
});

export const VoiceMemoItemSchema = Schema.Struct({
  kind: Schema.propertySignature(VoiceMemoItemKindSchema).annotations({
    description: "note, action, ask or agreement.",
  }),
  text: text(MEMO_SUMMARY_LIMITS.itemText, "The item in plain words."),
  speaker: speakerIndex("Who said the cited line."),
  owner: speakerIndex("Who will do it. Only an action has an owner."),
  addressee: speakerIndex("Who it is meant for. Only a note or an ask has an addressee."),
  segmentSeq: Schema.propertySignature(SegmentSeqSchema).annotations({
    description: "The seq of the one line that states the item.",
  }),
});

export const VoiceMemoSummarySchema = Schema.Struct({
  version: Schema.Literal(VOICE_MEMO_SUMMARY_VERSION),
  headline: text(
    MEMO_SUMMARY_LIMITS.headline,
    "What the memo is about, as one short phrase in sentence case.",
  ),
  gist: text(
    MEMO_SUMMARY_LIMITS.gist,
    "One or two sentences on what the memo says and where it lands.",
  ),
  topics: Schema.propertySignature(
    Schema.Array(VoiceMemoTopicSchema).pipe(Schema.maxItems(MEMO_SUMMARY_LIMITS.topics)),
  ).annotations({ description: "Up to four topics, in the order the memo covered them." }),
  items: Schema.propertySignature(
    Schema.Array(VoiceMemoItemSchema).pipe(Schema.maxItems(MEMO_SUMMARY_LIMITS.items)),
  ).annotations({ description: "What the memo says that the team must not lose." }),
});

export const MEMO_SUMMARY_RESOLVED_MAX = 16;

export const VoiceMemoResolvedSchema = Schema.Struct({
  item: Schema.propertySignature(Schema.String).annotations({
    description: "The handle of an item from <open>, such as o1.",
  }),
  segmentSeq: Schema.propertySignature(SegmentSeqSchema).annotations({
    description: "The seq of the line that answers the ask or says the promise is done.",
  }),
});

export const VoiceMemoSummaryAnswerSchema = Schema.Struct({
  ...VoiceMemoSummarySchema.fields,
  resolved: Schema.propertySignature(
    Schema.Array(VoiceMemoResolvedSchema).pipe(Schema.maxItems(MEMO_SUMMARY_RESOLVED_MAX)),
  ).annotations({
    description: "The items from <open> that a line answers or reports done, or an empty list.",
  }),
});

export type VoiceMemoResolved = typeof VoiceMemoResolvedSchema.Type;

export type VoiceMemoSummaryAnswer = typeof VoiceMemoSummaryAnswerSchema.Type;

export type VoiceMemoItemKind = typeof VoiceMemoItemKindSchema.Type;

export type VoiceMemoTopic = typeof VoiceMemoTopicSchema.Type;

export type VoiceMemoItem = typeof VoiceMemoItemSchema.Type;

export type VoiceMemoSummary = typeof VoiceMemoSummarySchema.Type;
