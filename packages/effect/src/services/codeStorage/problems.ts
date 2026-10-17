import { Match, Option, Schema } from "effect";
import {
  CodeStorageAlreadyExistsError,
  CodeStorageConflictError,
  CodeStorageError,
  type CodeStorageFailure,
  CodeStorageInvalidRequestError,
  CodeStorageNotFoundError,
  type CodeStorageOperation,
  CodeStorageProblemCode,
  CodeStorageRateLimitedError,
  CodeStorageUnauthorizedError,
  CodeStorageUnavailableError,
  type CodeStorageUnavailableReason,
  CodeStorageUnexpectedStatusCause,
} from "./errors";

const HTTP_SERVER_ERROR = 500;

const GENERIC_CODES: Readonly<Record<number, CodeStorageProblemCode>> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  405: "method_not_allowed",
  408: "request_timeout",
  409: "conflict",
  412: "precondition_failed",
  413: "payload_too_large",
  422: "unprocessable_entity",
  429: "rate_limited",
  499: "request_canceled",
  500: "internal_error",
  501: "not_implemented",
  502: "bad_gateway",
  503: "service_unavailable",
  504: "gateway_timeout",
};

export interface CodeStorageProblem {
  readonly operation: CodeStorageOperation;
  readonly repository?: string;
  readonly status: number;
  readonly code: Option.Option<string>;
  readonly retryAfterSeconds: Option.Option<number>;
}

interface ClassifiedProblem extends CodeStorageProblem {
  readonly known: CodeStorageProblemCode;
}

const fieldsOf = ({ operation, repository, known }: ClassifiedProblem, message: string) => ({
  operation,
  repository,
  code: known,
  message,
});

const notFound = (problem: ClassifiedProblem) =>
  new CodeStorageNotFoundError(
    fieldsOf(problem, `code.storage ${problem.operation} found nothing to act on`),
  );

const alreadyExists = (problem: ClassifiedProblem) =>
  new CodeStorageAlreadyExistsError(
    fieldsOf(problem, `code.storage ${problem.operation} found the resource already exists`),
  );

const conflict = (problem: ClassifiedProblem) =>
  new CodeStorageConflictError(
    fieldsOf(problem, `code.storage ${problem.operation} conflicts with the current state`),
  );

const unauthorized = (problem: ClassifiedProblem) =>
  new CodeStorageUnauthorizedError(
    fieldsOf(problem, `code.storage refused the credentials for ${problem.operation}`),
  );

const invalidRequest = (problem: ClassifiedProblem) =>
  new CodeStorageInvalidRequestError(
    fieldsOf(problem, `code.storage rejected the ${problem.operation} request`),
  );

const rateLimited = (problem: ClassifiedProblem) =>
  new CodeStorageRateLimitedError({
    ...fieldsOf(problem, `code.storage rate limited ${problem.operation}`),
    retryAfterSeconds: Option.getOrUndefined(problem.retryAfterSeconds),
  });

const unavailable = (reason: CodeStorageUnavailableReason) => (problem: ClassifiedProblem) =>
  new CodeStorageUnavailableError({
    ...fieldsOf(problem, `code.storage could not complete ${problem.operation} right now`),
    reason,
    retryAfterSeconds: Option.getOrUndefined(problem.retryAfterSeconds),
  });

const PROBLEM_ERRORS = {
  bad_request: invalidRequest,
  unauthorized,
  forbidden: unauthorized,
  not_found: notFound,
  method_not_allowed: invalidRequest,
  request_timeout: unavailable("timeout"),
  conflict,
  precondition_failed: invalidRequest,
  payload_too_large: invalidRequest,
  unprocessable_entity: invalidRequest,
  rate_limited: rateLimited,
  request_canceled: unavailable("network"),
  internal_error: unavailable("upstream"),
  not_implemented: invalidRequest,
  bad_gateway: unavailable("upstream"),
  service_unavailable: unavailable("upstream"),
  gateway_timeout: unavailable("timeout"),
  authentication_unavailable: unavailable("authentication"),
  insufficient_scope: unauthorized,
  repo_claim_missing: invalidRequest,
  repo_name_mismatch: invalidRequest,
  route_not_found: invalidRequest,
  repository_not_found: notFound,
  repository_deleted: notFound,
  repository_thawing: unavailable("thawing"),
  sync_in_progress: unavailable("sync"),
  upstream_already_configured: alreadyExists,
  branch_not_found: notFound,
  ref_not_found: notFound,
  merge_conflict: conflict,
  credential_not_found: notFound,
  credential_exists: alreadyExists,
  github_app_not_configured: invalidRequest,
  github_repository_inaccessible: invalidRequest,
  hosting_not_enabled: unauthorized,
  hosting_project_not_found: notFound,
  deployment_not_found: notFound,
  deployment_project_name_in_use: alreadyExists,
  idempotency_key_reused: invalidRequest,
} satisfies Record<CodeStorageProblemCode, (problem: ClassifiedProblem) => CodeStorageFailure>;

const knownCodeOf = ({ status, code }: CodeStorageProblem) =>
  code.pipe(
    Option.filter(Schema.is(CodeStorageProblemCode)),
    Option.orElse(() => Option.fromNullable(GENERIC_CODES[status])),
  );

const unclassified = (problem: CodeStorageProblem): CodeStorageFailure =>
  Match.value(problem.status).pipe(
    Match.when(
      (status) => status >= HTTP_SERVER_ERROR,
      () =>
        new CodeStorageUnavailableError({
          operation: problem.operation,
          repository: problem.repository,
          reason: "upstream",
          message: `code.storage could not complete ${problem.operation} right now`,
          retryAfterSeconds: Option.getOrUndefined(problem.retryAfterSeconds),
        }),
    ),
    Match.orElse(
      (status) =>
        new CodeStorageError({
          operation: problem.operation,
          repository: problem.repository,
          message: `code.storage ${problem.operation} answered with an unexpected status`,
          cause: new CodeStorageUnexpectedStatusCause({ status }),
        }),
    ),
  );

export const codeStorageProblemError = (problem: CodeStorageProblem) =>
  Option.match(knownCodeOf(problem), {
    onNone: () => unclassified(problem),
    onSome: (known) => PROBLEM_ERRORS[known]({ ...problem, known }),
  });

const RETRY_AFTER_SECONDS_PATTERN = /^\d+$/;

interface RetryAfterOptions {
  readonly header: Option.Option<string>;
  readonly now: number;
}

export const retryAfterSecondsOf = ({ header, now }: RetryAfterOptions) =>
  header.pipe(
    Option.map((value) => value.trim()),
    Option.flatMap((value) =>
      RETRY_AFTER_SECONDS_PATTERN.test(value)
        ? Option.some(Number(value))
        : Option.liftPredicate(Date.parse(value), Number.isFinite).pipe(
            Option.map((at) => Math.max(0, Math.ceil((at - now) / 1000))),
          ),
    ),
  );
