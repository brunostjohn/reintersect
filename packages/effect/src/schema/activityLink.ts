import type { ActivityMemberSignal } from "./activitySignal";
import { Option, ParseResult, Schema } from "effect";
import { ActivityStreamKindSchema, ActivitySubjectRefSchema } from "./activity";
import { ActivityStreamPositionSchema } from "./activitySignal";

const focusTargetFields = { target: Schema.optional(Schema.NonEmptyString) };

export const ActivityLinkFocusSchema = Schema.Union(
  Schema.TaggedStruct("occurrence", { occurrenceKey: Schema.NonEmptyString, ...focusTargetFields }),
  Schema.TaggedStruct("stream", { position: ActivityStreamPositionSchema, ...focusTargetFields }),
);

export type ActivityLinkFocus = typeof ActivityLinkFocusSchema.Type;

const OCCURRENCE_FOCUS = /^o:([^:]*):(.+)$/u;

const STREAM_FOCUS = /^s:([^:]+):([^:]+):([^:]*):(.+)$/u;

const TARGET_ESCAPES: Readonly<Record<string, string>> = { "%": "%25", ":": "%3A" };

const TARGET_UNESCAPES: Readonly<Record<string, string>> = { "%25": "%", "%3A": ":" };

const escapeTarget = (target: string | undefined) =>
  (target ?? "").replace(/[%:]/gu, (char) => TARGET_ESCAPES[char] ?? char);

const targetOf = (segment: string) =>
  segment === ""
    ? {}
    : {
        target: segment.replace(/%(?:25|3A)/gu, (escaped) => TARGET_UNESCAPES[escaped] ?? escaped),
      };

export const ActivityLinkFocusParamSchema = Schema.transformOrFail(
  Schema.String,
  ActivityLinkFocusSchema,
  {
    strict: true,
    decode: (param, _, ast) => {
      const notFocus = () => new ParseResult.Type(ast, param, "Not an Activity focus");
      const occurrence = OCCURRENCE_FOCUS.exec(param);

      if (occurrence !== null) {
        const [, target = "", occurrenceKey = ""] = occurrence;

        return ParseResult.succeed({
          _tag: "occurrence" as const,
          occurrenceKey,
          ...targetOf(target),
        });
      }

      const [, streamKind = "", streamId = "", target = "", key = ""] =
        STREAM_FOCUS.exec(param) ?? [];

      return ParseResult.map(
        ParseResult.decodeUnknown(ActivityStreamKindSchema)(streamKind),
        (kind) => ({
          _tag: "stream" as const,
          position: { streamKind: kind, streamId, key },
          ...targetOf(target),
        }),
      ).pipe(ParseResult.mapError(notFocus));
    },
    encode: (focus) =>
      ParseResult.succeed(
        focus._tag === "occurrence"
          ? `o:${escapeTarget(focus.target)}:${focus.occurrenceKey}`
          : `s:${focus.position.streamKind}:${focus.position.streamId}:${escapeTarget(focus.target)}:${focus.position.key}`,
      ),
  },
);

const signalTargetOf = (target: string | null) =>
  target === null || target === "" ? {} : { target };

export const activityLinkFocusOf = ({
  position,
  occurrenceKey,
  target,
}: Pick<ActivityMemberSignal, "position" | "occurrenceKey" | "target">): ActivityLinkFocus =>
  position === null
    ? { _tag: "occurrence", occurrenceKey, ...signalTargetOf(target) }
    : { _tag: "stream", position, ...signalTargetOf(target) };

export const encodeActivityLinkFocus = Schema.encodeSync(ActivityLinkFocusParamSchema);

export const decodeActivityLinkFocus = Schema.decodeUnknownOption(ActivityLinkFocusParamSchema);

export const ActivityLinkTargetSchema = Schema.Struct({
  memberId: Schema.String,
  subject: ActivitySubjectRefSchema,
  focus: Schema.NullOr(ActivityLinkFocusSchema),
});

export type ActivityLinkTarget = typeof ActivityLinkTargetSchema.Type;

export const ActivityLinkResolutionSchema = Schema.Union(
  Schema.TaggedStruct("row", {
    rowId: Schema.String,
    subject: ActivitySubjectRefSchema,
    focus: Schema.NullOr(ActivityLinkFocusSchema),
  }),
  Schema.TaggedStruct("source", {
    subject: ActivitySubjectRefSchema,
    focus: Schema.NullOr(ActivityLinkFocusSchema),
    removedFromActivity: Schema.Boolean,
  }),
  Schema.TaggedStruct("unavailable", {
    rowId: Schema.String,
    subject: ActivitySubjectRefSchema,
  }),
);

export type ActivityLinkResolution = typeof ActivityLinkResolutionSchema.Type;

export interface ActivityLinkRow {
  readonly id: string;
  readonly deletedAt: number | null;
  readonly unavailableAt: number | null;
}

export interface ResolveActivityLinkOptions {
  readonly target: ActivityLinkTarget;
  readonly row: Option.Option<ActivityLinkRow>;
}

export const resolveActivityLink = ({
  target: { subject, focus },
  row,
}: ResolveActivityLinkOptions): ActivityLinkResolution =>
  Option.match(row, {
    onNone: () => ({ _tag: "source", subject, focus, removedFromActivity: false }),
    onSome: ({ id, deletedAt, unavailableAt }): ActivityLinkResolution => {
      if (unavailableAt !== null) return { _tag: "unavailable", rowId: id, subject };

      if (deletedAt !== null) return { _tag: "source", subject, focus, removedFromActivity: true };

      return { _tag: "row", rowId: id, subject, focus };
    },
  });
