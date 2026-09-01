import type { AiCaptureError, AiOutcome } from "#services/aiObservability/types";
import { AiError } from "@effect/ai";
import { Cause, Exit, Option, Predicate } from "effect";

export const MAX_ERROR_MESSAGE_CHARS = 500;

const clip = (message: string) => message.slice(0, MAX_ERROR_MESSAGE_CHARS);

const stringProperty = (value: object, key: "reason" | "description" | "message" | "_tag") => {
  if (!Predicate.hasProperty(value, key)) return undefined;
  const candidate = value[key];
  return typeof candidate === "string" ? candidate : undefined;
};

const numberProperty = (value: object, key: "status" | "statusCode") => {
  if (!Predicate.hasProperty(value, key)) return undefined;
  const candidate = value[key];
  return typeof candidate === "number" ? candidate : undefined;
};

const responseStatus = (error: object) => {
  if (!Predicate.hasProperty(error, "response")) return undefined;
  const { response } = error;
  return Predicate.isObject(response) ? numberProperty(response, "status") : undefined;
};

const aiErrorToCapture = (error: AiError.AiError): AiCaptureError => {
  const detail = [stringProperty(error, "reason"), stringProperty(error, "description")]
    .filter(Predicate.isString)
    .join(" ");

  return {
    tag: error._tag,
    message: clip(detail.length === 0 ? error._tag : `${error._tag}: ${detail}`),
    status: responseStatus(error),
  };
};

export const captureErrorFromUnknown = (error: unknown): AiCaptureError => {
  if (AiError.isAiError(error)) return aiErrorToCapture(error);
  if (error instanceof Error) {
    return {
      tag: error.name,
      message: clip(error.message),
      status: numberProperty(error, "statusCode"),
    };
  }
  if (Predicate.isObject(error)) {
    const tag = stringProperty(error, "_tag");
    return { tag, message: clip(stringProperty(error, "message") ?? tag ?? String(error)) };
  }

  return { message: clip(String(error)) };
};

export const outcomeFromCause = (cause: Cause.Cause<unknown>): AiOutcome => {
  if (Cause.isInterruptedOnly(cause)) return { cancelled: true };

  const failure = Cause.failureOption(cause);
  if (Option.isSome(failure)) return { error: captureErrorFromUnknown(failure.value) };

  const defect = Cause.dieOption(cause);
  if (Option.isSome(defect))
    return { error: { tag: "Defect", message: clip(String(defect.value)) } };

  return { error: { tag: "Unknown", message: clip(Cause.pretty(cause)) } };
};

export const outcomeFromExit = (exit: Exit.Exit<unknown, unknown>): AiOutcome =>
  Exit.match(exit, { onSuccess: () => ({}), onFailure: outcomeFromCause });
