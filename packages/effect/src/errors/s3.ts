import { Schema } from "effect";

export class GenericS3ErrorCause extends Schema.TaggedError<GenericS3ErrorCause>()(
  "GenericS3ErrorCause",
  {
    originalError: Schema.Option(Schema.Any),
    message: Schema.String,
    method: Schema.String,
  },
) {}

export class BufferConvertCause extends Schema.TaggedError<BufferConvertCause>()(
  "BufferConvertCause",
  {
    originalError: Schema.Option(Schema.Any),
  },
) {}

export class CommandCreateCause extends Schema.TaggedError<CommandCreateCause>()(
  "CommandCreateCause",
  {
    originalError: Schema.Option(Schema.Any),
  },
) {}

export class S3UploadCause extends Schema.TaggedError<S3UploadCause>()("S3UploadCause", {
  originalError: Schema.Option(Schema.Any),
}) {}

export class Base64DecodeCause extends Schema.TaggedError<Base64DecodeCause>()(
  "Base64DecodeCause",
  {
    originalError: Schema.Option(Schema.Any),
  },
) {}

export class SignedUrlCause extends Schema.TaggedError<SignedUrlCause>()("SignedUrlCause", {
  originalError: Schema.Option(Schema.Any),
}) {}

export class GetFileCause extends Schema.TaggedError<GetFileCause>()("GetFileCause", {
  message: Schema.String,
}) {}

export class MissingObjectCause extends Schema.TaggedError<MissingObjectCause>()(
  "MissingObjectCause",
  { message: Schema.String },
) {}

export class S3DeleteCause extends Schema.TaggedError<S3DeleteCause>()("S3DeleteCause", {
  originalError: Schema.Option(Schema.Any),
}) {}

export class S3ListCause extends Schema.TaggedError<S3ListCause>()("S3ListCause", {
  originalError: Schema.Option(Schema.Any),
}) {}

export const S3ErrorCause = Schema.Union(
  GenericS3ErrorCause,
  BufferConvertCause,
  CommandCreateCause,
  S3UploadCause,
  Base64DecodeCause,
  SignedUrlCause,
  GetFileCause,
  MissingObjectCause,
  S3DeleteCause,
  S3ListCause,
);

export type S3ErrorCause = Schema.Schema.Type<typeof S3ErrorCause>;

export class S3Error extends Schema.TaggedError<S3Error>()("S3Error", {
  cause: S3ErrorCause,
}) {}
