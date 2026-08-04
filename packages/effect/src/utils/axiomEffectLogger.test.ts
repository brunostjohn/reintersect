import { Effect, Logger } from "effect";
import { describe, expect, test, vi } from "vitest";
import {
  makeAxiomEffectLogger,
  makeSafeStructuredLogger,
  sanitizeTelemetryValue,
} from "./axiomEffectLogger";

const makeLogger = () => ({
  debug: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
});

describe("makeAxiomEffectLogger", () => {
  test("adds the active trace and span IDs to structured logs", async () => {
    const axiom = makeLogger();

    await Effect.logInfo("correlated log", { jobId: "job-1" }).pipe(
      Effect.withSpan("test.trace"),
      Effect.provide(Logger.replace(Logger.defaultLogger, makeAxiomEffectLogger(axiom))),
      Effect.runPromise,
    );

    expect(axiom.info).toHaveBeenCalledWith(
      "correlated log",
      expect.objectContaining({
        jobId: "job-1",
        span_id: expect.stringMatching(/^[a-f\d]{16}$/),
        trace_id: expect.stringMatching(/^[a-f\d]{32}$/),
      }),
    );
  });

  test("redacts secrets and bounds arbitrary structured values", () => {
    expect(
      sanitizeTelemetryValue({
        authorization: "Bearer private-token",
        nested: { cookie: "session=secret", jobId: "job-1" },
        long: "x".repeat(600),
      }),
    ).toEqual({
      authorization: "[Redacted]",
      nested: { cookie: "[Redacted]", jobId: "job-1" },
      long: `${"x".repeat(512)}…`,
    });
  });

  test("does not add an ellipsis when redaction shortens a long string", () => {
    expect(sanitizeTelemetryValue(`https://example.com/${"x".repeat(600)}`)).toBe("[Redacted URL]");
  });

  test("serializes dates as timestamps", () => {
    expect(sanitizeTelemetryValue(new Date("2026-08-01T00:00:00.000Z"))).toBe(
      "2026-08-01T00:00:00.000Z",
    );
  });

  test("handles errors with non-string messages", () => {
    const error = new Error();
    Object.defineProperty(error, "message", { value: { reason: "unexpected" } });

    expect(sanitizeTelemetryValue(error)).toEqual({
      error_message: "[object Object]",
      error_name: "Error",
    });
  });

  test("does not throw when an error message cannot be stringified", () => {
    const error = new Error();
    Object.defineProperty(error, "message", {
      value: { toString: () => ({}) },
    });

    expect(sanitizeTelemetryValue(error)).toEqual({
      error_message: "[Unserializable]",
      error_name: "Error",
    });
  });

  test("does not let unserializable telemetry values break logging", () => {
    const value = Object.defineProperty({}, "unsafe", {
      enumerable: true,
      get: () => {
        throw new Error("getter failed");
      },
    });

    expect(sanitizeTelemetryValue(value)).toBe("[Unserializable]");
  });

  test("sanitizes direct logs and attaches available trace context", () => {
    const axiom = makeLogger();
    const log = makeSafeStructuredLogger(axiom, () => ({
      span_id: "0123456789abcdef",
      trace_id: "0123456789abcdef0123456789abcdef",
    }));

    log.error("Failed for person@example.com", {
      cookie: "session=secret",
      jobId: "job-1",
    });

    expect(axiom.error).toHaveBeenCalledWith("Failed for [Redacted email]", {
      cookie: "[Redacted]",
      jobId: "job-1",
      span_id: "0123456789abcdef",
      trace_id: "0123456789abcdef0123456789abcdef",
    });
  });

  test("uses the final string as the event name without dropping earlier values", async () => {
    const axiom = makeLogger();

    await Effect.logInfo("Post", "post-1", "Deleting associated uploads").pipe(
      Effect.provide(Logger.replace(Logger.defaultLogger, makeAxiomEffectLogger(axiom))),
      Effect.runPromise,
    );

    expect(axiom.info).toHaveBeenCalledWith("Deleting associated uploads", {
      attributes: {},
      details: ["Post", "post-1"],
    });
  });
});
