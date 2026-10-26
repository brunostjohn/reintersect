import type { RasterImageMimeType } from "@reintersect/effect/imageVariants";
import type { CustomEmojiNameIssue, CustomEmojiUploadIssue } from "./types";
import { m } from "@reintersect/copy/messages";
import { CUSTOM_EMOJI_MAX_BYTES } from "@reintersect/effect/imageVariants";
import { Match, Option, Predicate } from "effect";
import { sanitizeFileName } from "$lib/sanitizeFileName";
import { appendFormFile } from "$lib/uploadBody";
import { CUSTOM_EMOJI_NAME_ISSUE_COPY } from "./customEmojiName";

type CustomEmojiUploadRpcFailure =
  | {
      readonly _tag: "CustomEmojiNameInvalidError";
      readonly reason: Exclude<CustomEmojiNameIssue, "taken">;
    }
  | { readonly _tag: "CustomEmojiNameTakenError" }
  | { readonly _tag: "RateLimitError" }
  | { readonly _tag: string };

interface CustomEmojiUploadFailureEnvelope {
  readonly _tag: "EffectQueryFailure";
  readonly failure: CustomEmojiUploadRpcFailure;
}

export const ACCEPTED_CUSTOM_EMOJI_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
] as const satisfies ReadonlyArray<RasterImageMimeType>;

export const CUSTOM_EMOJI_UPLOAD_ISSUE_COPY: Record<CustomEmojiUploadIssue, string> = {
  tooLarge: m.settings_workspace_emoji_upload_issue_too_large(),
  unsupportedType: m.settings_workspace_emoji_upload_issue_unsupported_type(),
};

export const CUSTOM_EMOJI_UPLOAD_FAILED_LINE = m.settings_workspace_emoji_upload_failed();

export const CUSTOM_EMOJI_RATE_LIMITED_LINE = m.settings_workspace_emoji_upload_rate_limited();

const isAcceptedType = (type: string) =>
  ACCEPTED_CUSTOM_EMOJI_TYPES.some((accepted) => accepted === type);

const isFailureEnvelope = (error: unknown): error is CustomEmojiUploadFailureEnvelope =>
  Predicate.isRecord(error) &&
  error._tag === "EffectQueryFailure" &&
  Predicate.isRecord(error.failure) &&
  Predicate.isString(error.failure._tag);

export const validateCustomEmojiFile = (file: Pick<File, "size" | "type">) => {
  if (!isAcceptedType(file.type)) return Option.some<CustomEmojiUploadIssue>("unsupportedType");
  if (file.size > CUSTOM_EMOJI_MAX_BYTES) return Option.some<CustomEmojiUploadIssue>("tooLarge");

  return Option.none<CustomEmojiUploadIssue>();
};

interface CustomEmojiUploadPayloadOptions {
  readonly file: File;
  readonly name: string;
  readonly meaning: string;
  readonly teamId: string | null;
}

export const customEmojiUploadPayload = (options: CustomEmojiUploadPayloadOptions) => {
  const payload = new FormData();
  const meaning = options.meaning.trim();

  payload.append("name", options.name);
  if (options.teamId !== null) payload.append("teamId", options.teamId);
  if (meaning.length > 0) payload.append("meaning", meaning);
  appendFormFile(payload, {
    field: "file",
    file: options.file,
    fileName: sanitizeFileName(options.file.name),
  });

  return payload;
};

export const customEmojiUploadFailureLine = (error: unknown) => {
  if (!isFailureEnvelope(error)) return CUSTOM_EMOJI_UPLOAD_FAILED_LINE;

  return Match.value(error.failure).pipe(
    Match.tag("CustomEmojiNameTakenError", () => CUSTOM_EMOJI_NAME_ISSUE_COPY.taken),
    Match.tag("CustomEmojiNameInvalidError", ({ reason }) => CUSTOM_EMOJI_NAME_ISSUE_COPY[reason]),
    Match.tag("RateLimitError", () => CUSTOM_EMOJI_RATE_LIMITED_LINE),
    Match.orElse(() => CUSTOM_EMOJI_UPLOAD_FAILED_LINE),
  );
};
