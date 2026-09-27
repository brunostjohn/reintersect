import { Effect, Schema } from "effect";
import { declaredZipEntrySizes, fitsUnzippedBudget } from "#assets/zipGuard";

export class OfficeTextError extends Schema.TaggedError<OfficeTextError>()("OfficeTextError", {
  message: Schema.String,
  reason: Schema.Literal("unsupported_format", "too_large", "unreadable"),
}) {}

export const unreadable = () =>
  new OfficeTextError({ message: "Could not read the file text", reason: "unreadable" });

export const unsupportedFormat = Effect.fail(
  new OfficeTextError({ message: "This file type cannot be read", reason: "unsupported_format" }),
);

export const guardZip = (bytes: Uint8Array) =>
  Effect.try({ try: () => declaredZipEntrySizes(bytes), catch: unreadable }).pipe(
    Effect.filterOrFail(
      fitsUnzippedBudget,
      () => new OfficeTextError({ message: "The file is too large to read", reason: "too_large" }),
    ),
  );
