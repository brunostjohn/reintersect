import { Schema } from "effect";
import {
  ReintersectCircleIdSchema,
  ReintersectMemberIdSchema,
  ReintersectNonBlankStringSchema,
} from "#schemas/primitives";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import { ReintersectAppHttpsUrlSchema } from "./primitives";

export const REINTERSECT_APP_MEMORY_TEXT_MAX_LENGTH = 600;
export const REINTERSECT_APP_MEMORY_SOURCE_TITLE_MAX_LENGTH = 200;

export const ReintersectAppMemorySubjectSchema = Schema.Struct({
  memberId: Schema.optional(ReintersectMemberIdSchema),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppMemorySourceSchema = Schema.Struct({
  url: ReintersectAppHttpsUrlSchema,
  title: ReintersectNonBlankStringSchema.pipe(
    Schema.maxLength(REINTERSECT_APP_MEMORY_SOURCE_TITLE_MAX_LENGTH),
  ),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppCreateMemoryPayloadSchema = Schema.Struct({
  text: ReintersectNonBlankStringSchema.pipe(
    Schema.maxLength(REINTERSECT_APP_MEMORY_TEXT_MAX_LENGTH),
  ),
  circleId: Schema.optional(ReintersectCircleIdSchema),
  about: Schema.optional(ReintersectAppMemorySubjectSchema),
  source: Schema.optional(ReintersectAppMemorySourceSchema),
}).annotations(reintersectApiStrictAnnotations);
