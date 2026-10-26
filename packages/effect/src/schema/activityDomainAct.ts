import { Schema } from "effect";
import { ActivitySubjectRefSchema } from "./activity";
import { ActivityStreamPositionSchema } from "./activitySignal";

export const ActivityRepliedActSchema = Schema.TaggedStruct("replied", {
  memberId: Schema.String,
  subject: ActivitySubjectRefSchema,
  position: Schema.NullOr(ActivityStreamPositionSchema),
  at: Schema.Number,
});

export const ActivityReadThroughActSchema = Schema.TaggedStruct("readThrough", {
  memberId: Schema.String,
  subject: ActivitySubjectRefSchema,
  position: Schema.NullOr(ActivityStreamPositionSchema),
  at: Schema.Number,
});

export const ActivityRequestResolvedActSchema = Schema.TaggedStruct("requestResolved", {
  memberId: Schema.String,
  subject: ActivitySubjectRefSchema,
  requestIdentity: Schema.NonEmptyString,
  at: Schema.Number,
});

export const ActivityRequestCancelledActSchema = Schema.TaggedStruct("requestCancelled", {
  memberId: Schema.String,
  subject: ActivitySubjectRefSchema,
  requestIdentity: Schema.NonEmptyString,
  at: Schema.Number,
});

export const ActivitySubjectRemovedActSchema = Schema.TaggedStruct("subjectRemoved", {
  memberId: Schema.String,
  subject: ActivitySubjectRefSchema,
  at: Schema.Number,
});

export const ActivityAccessLostActSchema = Schema.TaggedStruct("accessLost", {
  memberId: Schema.String,
  subject: ActivitySubjectRefSchema,
  at: Schema.Number,
});

export const ActivityDomainActSchema = Schema.Union(
  ActivityRepliedActSchema,
  ActivityReadThroughActSchema,
  ActivityRequestResolvedActSchema,
  ActivityRequestCancelledActSchema,
  ActivitySubjectRemovedActSchema,
  ActivityAccessLostActSchema,
);

export type ActivityDomainAct = typeof ActivityDomainActSchema.Type;
