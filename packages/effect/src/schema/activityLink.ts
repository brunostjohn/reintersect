import { Option, Schema } from "effect";
import { ActivitySubjectRefSchema } from "./activity";
import { ActivityStreamPositionSchema } from "./activitySignal";

export const ActivityLinkFocusSchema = Schema.Union(
  Schema.TaggedStruct("occurrence", { occurrenceKey: Schema.NonEmptyString }),
  Schema.TaggedStruct("stream", { position: ActivityStreamPositionSchema }),
);

export type ActivityLinkFocus = typeof ActivityLinkFocusSchema.Type;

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
