import {
  HttpClient,
  HttpClientError,
  HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { executeJson, GITHUB_API_BASE, githubFailure } from "./githubCodingRequests";

const RATE_LIMITED = JSON.stringify({
  message: "API rate limit exceeded for installation ID 4711.",
  documentation_url: "https://docs.github.com/rest/overview/rate-limits-for-the-rest-api",
});

const BAD_CREDENTIALS = JSON.stringify({
  message: "Bad credentials",
  documentation_url: "https://docs.github.com/rest",
});

const CommentSchema = Schema.Struct({ id: Schema.Number });

interface ReplyOptions {
  readonly body?: string;
  readonly status: number;
}

const replyingClient = ({ body = "{}", status }: ReplyOptions) =>
  HttpClient.make((request: HttpClientRequest.HttpClientRequest) =>
    Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        new Response(body, { status, headers: { "content-type": "application/json" } }),
      ),
    ),
  );

const failingClient = HttpClient.make((request: HttpClientRequest.HttpClientRequest) =>
  Effect.fail(
    new HttpClientError.RequestError({
      request,
      reason: "Transport",
      description: "the network never reached GitHub",
    }),
  ),
);

const run = (client: HttpClient.HttpClient) =>
  executeJson({
    client,
    request: HttpClientRequest.get(`${GITHUB_API_BASE}/repos/acme/widget/issues/42`),
    schema: CommentSchema,
    operation: "read the issue",
  }).pipe(Effect.flip);

const rejectionFor = (options: ReplyOptions) =>
  run(replyingClient(options)).pipe(Effect.map((error) => error.rejection));

const codeFor = (options: ReplyOptions) =>
  run(replyingClient(options)).pipe(Effect.map((error) => error.code));

const wrapped = (client: HttpClient.HttpClient) =>
  client
    .execute(HttpClientRequest.get(`${GITHUB_API_BASE}/repos/acme/widget`))
    .pipe(
      Effect.andThen(HttpClientResponse.filterStatusOk),
      githubFailure("open the repository"),
      Effect.flip,
    );

describe("executeJson rejections", () => {
  it.effect("reads an unauthorized answer as a rejected credential", () =>
    Effect.gen(function* () {
      expect(yield* rejectionFor({ status: 401 })).toBe("unauthorized");
    }),
  );

  it.effect("reads a forbidden answer as a rejected credential only when GitHub says so", () =>
    Effect.gen(function* () {
      expect(yield* rejectionFor({ body: BAD_CREDENTIALS, status: 403 })).toBe("unauthorized");
      expect(
        yield* rejectionFor({ body: "the installation has been suspended", status: 403 }),
      ).toBe("unauthorized");
      expect(yield* rejectionFor({ body: RATE_LIMITED, status: 403 })).toBe("forbidden");
      expect(yield* rejectionFor({ status: 403 })).toBe("forbidden");
    }),
  );

  it.effect("keeps a missing repository and a broken GitHub apart from a rejected credential", () =>
    Effect.gen(function* () {
      expect(yield* rejectionFor({ status: 404 })).toBe("not_found");
      expect(yield* rejectionFor({ status: 500 })).toBe("unavailable");
      expect(yield* rejectionFor({ status: 502 })).toBe("unavailable");
    }),
  );
});

describe("executeJson codes", () => {
  it.effect("names a rejected credential the same recovery as a missing connection", () =>
    Effect.gen(function* () {
      expect(yield* codeFor({ status: 401 })).toBe("GITHUB_NOT_CONNECTED");
      expect(yield* codeFor({ body: BAD_CREDENTIALS, status: 403 })).toBe("GITHUB_NOT_CONNECTED");
    }),
  );

  it.effect("leaves every other answer without a code", () =>
    Effect.gen(function* () {
      expect(yield* codeFor({ body: RATE_LIMITED, status: 403 })).toBeUndefined();
      expect(yield* codeFor({ status: 404 })).toBeUndefined();
      expect(yield* codeFor({ status: 502 })).toBeUndefined();
    }),
  );
});

describe("githubFailure", () => {
  it.effect("classifies the answer GitHub rejected the operation with", () =>
    Effect.gen(function* () {
      const error = yield* wrapped(replyingClient({ status: 401 }));

      expect(error._tag).toBe("CodingGithubUnavailableError");
      expect(error.operation).toBe("open the repository");
      expect(error.rejection).toBe("unauthorized");
      expect(error.code).toBe("GITHUB_NOT_CONNECTED");
    }),
  );

  it.effect("leaves the rejection empty when GitHub never answered", () =>
    Effect.gen(function* () {
      const error = yield* wrapped(failingClient);

      expect(error._tag).toBe("CodingGithubUnavailableError");
      expect(error.rejection).toBeUndefined();
      expect(error.code).toBeUndefined();
    }),
  );
});

describe("executeJson", () => {
  it.effect("carries the rejection GitHub answered with", () =>
    Effect.gen(function* () {
      const unauthorized = yield* run(replyingClient({ status: 401 }));
      const rateLimited = yield* run(replyingClient({ body: RATE_LIMITED, status: 403 }));
      const missing = yield* run(replyingClient({ status: 404 }));

      expect(unauthorized.rejection).toBe("unauthorized");
      expect(unauthorized.operation).toBe("read the issue");
      expect(rateLimited.rejection).toBe("forbidden");
      expect(missing.rejection).toBe("not_found");
    }),
  );

  it.effect("reads a forbidden answer about credentials as a rejected credential", () =>
    Effect.gen(function* () {
      const error = yield* run(replyingClient({ body: BAD_CREDENTIALS, status: 403 }));

      expect(error.rejection).toBe("unauthorized");
    }),
  );

  it.effect("leaves the rejection empty when the body did not match the schema", () =>
    Effect.gen(function* () {
      const error = yield* run(
        replyingClient({ body: JSON.stringify({ id: "nine" }), status: 200 }),
      );

      expect(error._tag).toBe("CodingGithubUnavailableError");
      expect(error.rejection).toBeUndefined();
    }),
  );

  it.effect("leaves the rejection empty when the request never reached GitHub", () =>
    Effect.gen(function* () {
      const error = yield* run(failingClient);

      expect(error.rejection).toBeUndefined();
    }),
  );
});

describe("executeJson replies", () => {
  it.effect("surfaces GitHub's own message and status instead of a generic retry hint", () =>
    Effect.gen(function* () {
      const error = yield* run(
        replyingClient({
          body: JSON.stringify({
            message: "Validation Failed",
            errors: [
              { resource: "Issue", code: "custom", message: "Body is too long" },
              "Title is missing",
            ],
          }),
          status: 422,
        }),
      );

      expect(error.message).toBe(
        "GitHub couldn't read the issue. GitHub replied 422: Validation Failed Body is too long Title is missing",
      );
      expect(error.suggestedRecovery).toContain("retrying it unchanged won't help");
    }),
  );

  it.effect("tells the agent to wait out a rate limit", () =>
    Effect.gen(function* () {
      const error = yield* run(replyingClient({ body: RATE_LIMITED, status: 403 }));

      expect(error.message).toContain("GitHub replied 403: API rate limit exceeded");
      expect(error.suggestedRecovery).toContain("Wait a few minutes");
    }),
  );

  it.effect("keeps the connection recovery for a rejected credential", () =>
    Effect.gen(function* () {
      const error = yield* run(replyingClient({ body: BAD_CREDENTIALS, status: 401 }));

      expect(error.message).toBe(
        "GitHub couldn't read the issue. GitHub replied 401: Bad credentials",
      );
      expect(error.suggestedRecovery).toBeUndefined();
    }),
  );

  it.effect("names the status alone when GitHub's body isn't an error object", () =>
    Effect.gen(function* () {
      const error = yield* run(replyingClient({ body: "<html>Bad gateway</html>", status: 502 }));

      expect(error.message).toBe("GitHub couldn't read the issue. GitHub replied 502.");
      expect(error.suggestedRecovery).toBeUndefined();
    }),
  );

  it.effect("carries the reply through githubFailure", () =>
    Effect.gen(function* () {
      const error = yield* wrapped(replyingClient({ body: RATE_LIMITED, status: 429 }));

      expect(error.message).toContain("GitHub replied 429: API rate limit exceeded");
      expect(error.suggestedRecovery).toContain("Wait a few minutes");
    }),
  );
});
