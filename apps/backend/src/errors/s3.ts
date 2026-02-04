import { Schema } from "effect";

// Internal cause types for S3Error
export class BufferConvertCause extends Schema.TaggedError<BufferConvertCause>(
  "BufferConvertCause",
)("BufferConvertCause", {
  originalError: Schema.Option(Schema.Any),
}) {}

export class CommandCreateCause extends Schema.TaggedError<CommandCreateCause>(
  "CommandCreateCause",
)("CommandCreateCause", {
  originalError: Schema.Option(Schema.Any),
}) {}

export class S3UploadCause extends Schema.TaggedError<S3UploadCause>("S3UploadCause")(
  "S3UploadCause",
  {
    originalError: Schema.Option(Schema.Any),
  },
) {}

export class Base64DecodeCause extends Schema.TaggedError<Base64DecodeCause>("Base64DecodeCause")(
  "Base64DecodeCause",
  {
    originalError: Schema.Option(Schema.Any),
  },
) {}

export class SignedUrlCause extends Schema.TaggedError<SignedUrlCause>("SignedUrlCause")(
  "SignedUrlCause",
  {
    originalError: Schema.Option(Schema.Any),
  },
) {}

export class GetFileCause extends Schema.TaggedError<GetFileCause>("GetFileCause")("GetFileCause", {
  message: Schema.String,
}) {}

export const S3ErrorCause = Schema.Union(
  BufferConvertCause,
  CommandCreateCause,
  S3UploadCause,
  Base64DecodeCause,
  SignedUrlCause,
  GetFileCause,
);

export type S3ErrorCause = Schema.Schema.Type<typeof S3ErrorCause>;

export class S3Error extends Schema.TaggedError<S3Error>("S3Error")("S3Error", {
  cause: S3ErrorCause,
}) {}
