import { describe, expect, it } from "@effect/vitest";
import { Cause, ConfigProvider, Deferred, Effect, Exit, Fiber, Option, Tracer } from "effect";
import { afterEach, expectTypeOf, vi } from "vitest";
import { isRetryableTypeSafeError } from "#errors/typesafe";
import { choice, noul, TypeSafe } from "#services/typesafe";

const BASE_URL = "https://typesafe.test";
const API_KEY = "test-api-key";
const STATE = "I was charged twice for the same seat.";
const REQUEST_FAILED_MESSAGE = "The TypeSafe System One request failed";

const QUESTIONS = {
  topic: choice("What is the thread about?", { billing: null, product: "Product feedback" }),
  urgent: noul("Does the thread need an answer today?"),
};

const ANSWERS = {
  model: "jev-2026-09",
  answers: {
    topic: {
      type: "choice",
      choice: "billing",
      confidence: 0.92,
      probabilities: { billing: 0.92, product: 0.08 },
    },
    urgent: { type: "noul", noul: 0.31 },
  },
  usage: { input_tokens: 42, output_tokens: 2 },
};

interface FakeResponse {
  readonly status: number;
  readonly body: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}

interface FailureCase {
  readonly case: string;
  readonly response: FakeResponse;
  readonly cause: Readonly<Record<string, unknown>>;
  readonly retryable: boolean;
}

const jsonResponse = ({ status, body, headers }: FakeResponse) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

const responding = (response: FakeResponse) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.resolve(jsonResponse(response)));

const configured = <A, E>(effect: Effect.Effect<A, E, TypeSafe>) =>
  effect.pipe(
    Effect.provide(TypeSafe.Default),
    Effect.withConfigProvider(
      ConfigProvider.fromMap(
        new Map([
          ["TYPESAFE_API_KEY", API_KEY],
          ["TYPESAFE_BASE_URL", BASE_URL],
        ]),
      ),
    ),
  );

const FAILURE_CASES: ReadonlyArray<FailureCase> = [
  {
    case: "a rate limit",
    response: { status: 429, body: { error: "Slow down" }, headers: { "retry-after-ms": "1500" } },
    cause: { _tag: "TypeSafeRateLimitedCause", retryAfterMs: Option.some(1500) },
    retryable: true,
  },
  {
    case: "a rate limit without a delay",
    response: { status: 429, body: { error: "Slow down" } },
    cause: { _tag: "TypeSafeRateLimitedCause", retryAfterMs: Option.none() },
    retryable: true,
  },
  {
    case: "an overloaded model",
    response: { status: 529, body: { error: "Overloaded" } },
    cause: { _tag: "TypeSafeOverloadedCause" },
    retryable: true,
  },
  {
    case: "a rejected key",
    response: { status: 401, body: { error: "Invalid API key" } },
    cause: { _tag: "TypeSafeUnauthorizedCause" },
    retryable: false,
  },
  {
    case: "an invalid request",
    response: {
      status: 422,
      body: { detail: [{ loc: ["body", "state"], msg: "Field required" }] },
    },
    cause: { _tag: "TypeSafeInvalidRequestCause", message: "422 state: Field required" },
    retryable: false,
  },
  {
    case: "a server failure",
    response: { status: 503, body: { error: "Unavailable" } },
    cause: { _tag: "TypeSafeServerCause", status: 503, message: "503 Unavailable" },
    retryable: true,
  },
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("TypeSafe", () => {
  it.effect("answers with types inferred from the questions", () =>
    configured(
      Effect.gen(function* () {
        const fetch = responding({ status: 200, body: ANSWERS });
        const typeSafe = yield* TypeSafe;

        const result = yield* typeSafe.systemOne({
          state: STATE,
          questions: QUESTIONS,
          model: "jev-test",
        });

        expectTypeOf(result.answers.topic.choice).toEqualTypeOf<"billing" | "product">();
        expectTypeOf(result.answers.urgent.noul).toEqualTypeOf<number>();
        expect(typeSafe.isConfigured).toBe(true);
        expect(result).toStrictEqual(ANSWERS);
        expect(fetch).toHaveBeenCalledExactlyOnceWith(
          `${BASE_URL}/v1/systemone`,
          expect.objectContaining({ method: "POST" }),
        );

        const [, init] = fetch.mock.calls[0];

        expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${API_KEY}`);
        expect(JSON.parse(String(init?.body))).toEqual({
          state: STATE,
          questions: QUESTIONS,
          model: "jev-test",
        });
      }),
    ),
  );

  it.effect.each(FAILURE_CASES)(
    "maps $case to its cause in one attempt",
    ({ response, cause, retryable }) =>
      configured(
        Effect.gen(function* () {
          const fetch = responding(response);
          const typeSafe = yield* TypeSafe;

          const error = yield* typeSafe
            .systemOne({ state: STATE, questions: QUESTIONS })
            .pipe(Effect.flip);

          expect(error).toMatchObject({
            _tag: "TypeSafeRequestError",
            message: REQUEST_FAILED_MESSAGE,
            cause,
          });
          expect(isRetryableTypeSafeError(error)).toBe(retryable);
          expect(fetch).toHaveBeenCalledOnce();
        }),
      ),
  );

  it.effect("maps a network failure to a retryable connection cause", () =>
    configured(
      Effect.gen(function* () {
        const fetch = vi
          .spyOn(globalThis, "fetch")
          .mockImplementation(() => Promise.reject(new TypeError("fetch failed")));
        const typeSafe = yield* TypeSafe;

        const error = yield* typeSafe
          .systemOne({ state: STATE, questions: QUESTIONS })
          .pipe(Effect.flip);

        expect(error).toMatchObject({
          _tag: "TypeSafeRequestError",
          message: REQUEST_FAILED_MESSAGE,
          cause: { _tag: "TypeSafeConnectionCause", message: "Connection error: fetch failed" },
        });
        expect(isRetryableTypeSafeError(error)).toBe(true);
        expect(fetch).toHaveBeenCalledOnce();
      }),
    ),
  );

  it.effect("refuses a request without questions before sending it", () =>
    configured(
      Effect.gen(function* () {
        const fetch = responding({ status: 200, body: ANSWERS });
        const typeSafe = yield* TypeSafe;

        const error = yield* typeSafe.systemOne({ state: STATE, questions: {} }).pipe(Effect.flip);

        expect(error).toMatchObject({
          _tag: "TypeSafeRequestError",
          message: REQUEST_FAILED_MESSAGE,
          cause: {
            _tag: "TypeSafeInvalidRequestCause",
            message: "At least one question is required.",
          },
        });
        expect(isRetryableTypeSafeError(error)).toBe(false);
        expect(fetch).not.toHaveBeenCalled();
      }),
    ),
  );

  it.effect("keeps a failure outside the SDK error classes as a defect", () =>
    configured(
      Effect.gen(function* () {
        const unusable = new TypeError("Body is unusable");
        const response = Object.defineProperty(
          jsonResponse({ status: 200, body: ANSWERS }),
          "text",
          { value: () => Promise.reject(unusable) },
        );

        vi.spyOn(globalThis, "fetch").mockResolvedValue(response);

        const typeSafe = yield* TypeSafe;

        const exit = yield* typeSafe
          .systemOne({ state: STATE, questions: QUESTIONS })
          .pipe(Effect.exit);

        const defect = Option.flatMap(Exit.causeOption(exit), Cause.dieOption);

        expect(Option.map(defect, String)).toStrictEqual(Option.some(String(unusable)));
      }),
    ),
  );

  it.effect("aborts the request when the caller is interrupted", () =>
    configured(
      Effect.gen(function* () {
        const sent = yield* Deferred.make<RequestInit | undefined>();

        vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
          Deferred.unsafeDone(sent, Effect.succeed(init));

          return new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
          });
        });

        const typeSafe = yield* TypeSafe;

        const fiber = yield* Effect.fork(
          typeSafe.systemOne({ state: STATE, questions: QUESTIONS }),
        );
        const request = yield* Deferred.await(sent);

        expect(request?.signal?.aborted).toBe(false);

        const exit = yield* Fiber.interrupt(fiber);

        expect(Exit.isInterrupted(exit)).toBe(true);
        expect(request?.signal?.aborted).toBe(true);
      }),
    ),
  );

  it.effect("traces the model, question count, and tokens without the state", () =>
    configured(
      Effect.gen(function* () {
        const native = yield* Effect.tracer;

        const spans: Array<Tracer.Span> = [];
        const recording = Tracer.make({
          span: (...args) => {
            const span = native.span(...args);
            spans.push(span);
            return span;
          },
          context: (f, fiber) => native.context(f, fiber),
        });

        responding({ status: 200, body: ANSWERS });

        const typeSafe = yield* TypeSafe;

        yield* typeSafe
          .systemOne({ state: STATE, questions: QUESTIONS, model: "jev-test" })
          .pipe(Effect.withTracer(recording));

        const attributes = Object.fromEntries(
          spans.find((span) => span.name === "typesafe.systemOne")?.attributes ?? [],
        );

        expect(attributes).toMatchObject({
          "typesafe.model": "jev-test",
          "typesafe.question_count": 2,
          "typesafe.input_tokens": 42,
          "typesafe.output_tokens": 2,
        });
        expect(JSON.stringify(attributes)).not.toContain(STATE);
      }),
    ),
  );

  it.effect("builds without a key and refuses every request", () =>
    Effect.gen(function* () {
      const typeSafe = yield* TypeSafe;

      const error = yield* typeSafe
        .systemOne({ state: STATE, questions: QUESTIONS })
        .pipe(Effect.flip);

      expect(typeSafe.isConfigured).toBe(false);
      expect(error).toMatchObject({
        _tag: "TypeSafeUnavailableError",
        message: "TypeSafe is not configured",
      });
      expect(isRetryableTypeSafeError(error)).toBe(false);
    }).pipe(
      Effect.provide(TypeSafe.Default),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );
});
