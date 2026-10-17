import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  CodeStorageAlreadyExistsError,
  CodeStorageConflictError,
  CodeStorageError,
  CodeStorageInvalidRequestError,
  CodeStorageNotFoundError,
  CodeStorageRateLimitedError,
  CodeStorageUnauthorizedError,
  CodeStorageUnavailableError,
} from "./errors";
import { codeStorageProblemError, retryAfterSecondsOf } from "./problems";

const problem = (status: number, code?: string, retryAfterSeconds?: number) => ({
  operation: "listBranches" as const,
  repository: "production/org_1/repo_1",
  status,
  code: Option.fromNullable(code),
  retryAfterSeconds: Option.fromNullable(retryAfterSeconds),
});

describe("codeStorageProblemError", () => {
  it.each([
    [404, "repository_not_found", CodeStorageNotFoundError, "repository_not_found"],
    [409, "repository_deleted", CodeStorageNotFoundError, "repository_deleted"],
    [404, "branch_not_found", CodeStorageNotFoundError, "branch_not_found"],
    [
      409,
      "upstream_already_configured",
      CodeStorageAlreadyExistsError,
      "upstream_already_configured",
    ],
    [409, "conflict", CodeStorageConflictError, "conflict"],
    [409, "merge_conflict", CodeStorageConflictError, "merge_conflict"],
    [401, "unauthorized", CodeStorageUnauthorizedError, "unauthorized"],
    [403, "forbidden", CodeStorageUnauthorizedError, "forbidden"],
    [403, "insufficient_scope", CodeStorageUnauthorizedError, "insufficient_scope"],
    [400, "repo_name_mismatch", CodeStorageInvalidRequestError, "repo_name_mismatch"],
    [400, "repo_claim_missing", CodeStorageInvalidRequestError, "repo_claim_missing"],
    [404, "route_not_found", CodeStorageInvalidRequestError, "route_not_found"],
    [412, "github_app_not_configured", CodeStorageInvalidRequestError, "github_app_not_configured"],
    [429, "rate_limited", CodeStorageRateLimitedError, "rate_limited"],
  ] as const)("maps %i %s to its leaf error", (status, code, errorClass, expectedCode) => {
    const error = codeStorageProblemError(problem(status, code));

    expect(error).toBeInstanceOf(errorClass);
    expect(error).toMatchObject({
      operation: "listBranches",
      repository: "production/org_1/repo_1",
      code: expectedCode,
    });
  });

  it.each([
    [403, "authentication_unavailable", "authentication"],
    [409, "repository_thawing", "thawing"],
    [409, "sync_in_progress", "sync"],
    [408, "request_timeout", "timeout"],
    [500, "internal_error", "upstream"],
    [502, "bad_gateway", "upstream"],
    [503, "service_unavailable", "upstream"],
    [504, "gateway_timeout", "timeout"],
  ] as const)("maps %i %s to an unavailable error", (status, code, reason) => {
    const error = codeStorageProblemError(problem(status, code, 7));

    expect(error).toBeInstanceOf(CodeStorageUnavailableError);
    expect(error).toMatchObject({ code, reason, retryAfterSeconds: 7 });
  });

  it("treats an unknown code as the generic code for its status", () => {
    const error = codeStorageProblemError(problem(404, "brand_new_code"));

    expect(error).toBeInstanceOf(CodeStorageNotFoundError);
    expect(error).toMatchObject({ code: "not_found" });
  });

  it("uses the generic code when the body has none", () => {
    expect(codeStorageProblemError(problem(403))).toMatchObject({
      _tag: "CodeStorageUnauthorizedError",
      code: "forbidden",
    });
  });

  it("carries the rate limit delay", () => {
    expect(codeStorageProblemError(problem(429, undefined, 12))).toMatchObject({
      _tag: "CodeStorageRateLimitedError",
      code: "rate_limited",
      retryAfterSeconds: 12,
    });
  });

  it("treats an unlisted server status as unavailable", () => {
    expect(codeStorageProblemError(problem(507))).toMatchObject({
      _tag: "CodeStorageUnavailableError",
      reason: "upstream",
    });
  });

  it("wraps an unlisted non-server status as an unexpected status", () => {
    const error = codeStorageProblemError(problem(302));

    expect(error).toBeInstanceOf(CodeStorageError);
    expect(error).toMatchObject({
      operation: "listBranches",
      cause: { _tag: "CodeStorageUnexpectedStatusCause", status: 302 },
    });
  });
});

describe("retryAfterSecondsOf", () => {
  const now = Date.parse("2026-10-17T09:30:00.000Z");

  it("reads delta seconds", () => {
    expect(retryAfterSecondsOf({ header: Option.some(" 12 "), now })).toStrictEqual(
      Option.some(12),
    );
  });

  it("reads an HTTP date relative to now", () => {
    expect(
      retryAfterSecondsOf({ header: Option.some("Sat, 17 Oct 2026 09:30:05 GMT"), now }),
    ).toStrictEqual(Option.some(5));
  });

  it("floors a past HTTP date at zero", () => {
    expect(
      retryAfterSecondsOf({ header: Option.some("Sat, 17 Oct 2026 09:29:00 GMT"), now }),
    ).toStrictEqual(Option.some(0));
  });

  it("ignores a missing or unreadable header", () => {
    expect(retryAfterSecondsOf({ header: Option.none(), now })).toStrictEqual(Option.none());
    expect(retryAfterSecondsOf({ header: Option.some("soon"), now })).toStrictEqual(Option.none());
  });
});
