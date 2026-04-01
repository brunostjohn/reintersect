import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class MemberHasNoAccessToAssetError extends Schema.TaggedError<MemberHasNoAccessToAssetError>(
  "MemberHasNoAccessToAssetError",
)(
  "MemberHasNoAccessToAssetError",
  { message: Schema.String },
  HttpApiSchema.annotations({ status: 403 }),
) {}
