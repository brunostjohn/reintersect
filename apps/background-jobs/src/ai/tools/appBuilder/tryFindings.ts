import type { TryAppPreviewFinding } from "@reintersect/database/agentTranscript";
import type { TryRefusal } from "./types";
import {
  AppDeliveryResponseInvalidError,
  AppDeliveryStatusError,
  AppDeliveryTimeoutError,
  AppInteractiveDeliveryError,
  type AppJsonSchemaIssue,
  appDeliveryFailureCode,
} from "@reintersect/effect/services";
import {
  blockUiPathText,
  checkBlockUiDocument,
} from "@reintersect/tiptap/isomorphic/blockUi/portable";
import { Array, Either, Match, Option, Record, Schema } from "effect";

const STORED_FAILURE_REASONS: Record.ReadonlyRecord<string, string> = {
  timeout: "timeout",
  "app-error": "app_error",
  "invalid-answer": "invalid_answer",
};

const STORED_TO_TRY: Record.ReadonlyRecord<string, TryRefusal["reason"]> = {
  timeout: "timeout",
  app_error: "app-error",
  invalid_answer: "invalid-answer",
};

export const storedFailureOf = (reason: TryRefusal["reason"]) =>
  Option.getOrElse(Record.get(STORED_FAILURE_REASONS, reason), () => "unreachable");

export const tryReasonOf = (stored: string | null) =>
  Option.getOrElse(
    Option.flatMap(Option.fromNullable(stored), (reason) => Record.get(STORED_TO_TRY, reason)),
    (): TryRefusal["reason"] => "unreachable",
  );

const failure = (reason: TryRefusal["reason"], message: string): TryRefusal => ({
  reason,
  message: Option.some(message),
  findings: [],
});

export const deliveryRefusal = (error: unknown): TryRefusal =>
  Match.value(error).pipe(
    Match.when(Schema.is(AppDeliveryTimeoutError), () =>
      failure("timeout", "The app didn't answer before the deadline."),
    ),
    Match.when(Schema.is(AppDeliveryStatusError), ({ status }) =>
      failure("app-error", `The app answered with HTTP status ${status}.`),
    ),
    Match.when(Schema.is(AppDeliveryResponseInvalidError), ({ reason }) =>
      failure("invalid-answer", `The app's answer was rejected: ${reason}.`),
    ),
    Match.when(Schema.is(AppInteractiveDeliveryError), (delivery) =>
      failure(
        "unreachable",
        `Reintersect couldn't reach the app: ${appDeliveryFailureCode(delivery)}.`,
      ),
    ),
    Match.orElse(() => failure("unreachable", "Reintersect couldn't reach the app.")),
  );

const pathText = (path: ReadonlyArray<string | number>) =>
  Array.match(path, { onEmpty: () => "block", onNonEmpty: blockUiPathText });

export const issueFindings = (issues: ReadonlyArray<AppJsonSchemaIssue>) =>
  Array.map(
    issues,
    ({ path, message }): TryAppPreviewFinding => ({ path: pathText(path), message }),
  );

export const renderFinding = (path: ReadonlyArray<string | number>, message: string) =>
  Array.of<TryAppPreviewFinding>({ path: pathText(path), message });

export const portableFindings = (tree: unknown) =>
  Either.match(checkBlockUiDocument(tree, { stored: true }), {
    onLeft: ({ issues }) =>
      Array.map(
        issues,
        ({ path, message }): TryAppPreviewFinding => ({
          path: pathText(path),
          message,
        }),
      ),
    onRight: () => Array.empty<TryAppPreviewFinding>(),
  });
