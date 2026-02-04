import { Schema } from "effect";
import { HttpApiSchema } from "@effect/platform";

export class MemberHasNoAccessToAssetError extends Schema.TaggedError<MemberHasNoAccessToAssetError>(
  "MemberHasNoAccessToAssetError",
)(
  "MemberHasNoAccessToAssetError",
  { message: Schema.String },
  HttpApiSchema.annotations({ status: 403 }),
) {}
