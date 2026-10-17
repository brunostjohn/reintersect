import type { CodeStorageSendOptions } from "./types";
import { Headers, HttpClientResponse } from "@effect/platform";
import { Clock, Effect, Option, type Schema } from "effect";
import {
  CodeStorageError,
  CodeStorageMalformedResponseCause,
  type CodeStorageOperation,
  CodeStorageUnavailableError,
  type CodeStorageUnavailableReason,
} from "./errors";
import { codeStorageProblemError, retryAfterSecondsOf } from "./problems";
import { WireProblemSchema } from "./wire";

export const isSuccessStatus = (status: number) => status >= 200 && status < 300;

interface UnavailableOptions {
  readonly operation: CodeStorageOperation;
  readonly repository?: string;
  readonly reason: Extract<CodeStorageUnavailableReason, "network" | "timeout">;
}

export const codeStorageUnavailable = ({ operation, repository, reason }: UnavailableOptions) =>
  new CodeStorageUnavailableError({
    operation,
    repository,
    reason,
    message:
      reason === "timeout"
        ? `code.storage ${operation} timed out`
        : `code.storage ${operation} did not complete`,
  });

interface DecodeOptions<A, I> {
  readonly operation: CodeStorageOperation;
  readonly repository?: string;
  readonly schema: Schema.Schema<A, I>;
}

export const decodeBody =
  <A, I>({ operation, repository, schema }: DecodeOptions<A, I>) =>
  (response: HttpClientResponse.HttpClientResponse) =>
    HttpClientResponse.schemaBodyJson(schema)(response).pipe(
      Effect.mapError(
        () =>
          new CodeStorageError({
            operation,
            repository,
            message: `code.storage ${operation} returned a response that could not be read`,
            cause: new CodeStorageMalformedResponseCause({ status: response.status }),
          }),
      ),
    );

export const rejectResponse = (
  options: CodeStorageSendOptions,
  response: HttpClientResponse.HttpClientResponse,
) =>
  Effect.all({
    problem: HttpClientResponse.schemaBodyJson(WireProblemSchema)(response).pipe(Effect.option),
    now: Clock.currentTimeMillis,
  }).pipe(
    Effect.flatMap(({ problem, now }) =>
      Effect.fail(
        codeStorageProblemError({
          operation: options.operation,
          repository: options.repository,
          status: response.status,
          code: Option.flatMap(problem, ({ code }) => Option.fromNullable(code)),
          retryAfterSeconds: retryAfterSecondsOf({
            header: Headers.get(response.headers, "retry-after"),
            now,
          }),
        }),
      ),
    ),
  );
