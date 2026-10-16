import type { AppTailProps } from "#types";
import { describe, expect, it } from "@effect/vitest";
import { ReintersectAppRuntimeLogsRequestSchema } from "@reintersect/api/apps/runtime";
import { Effect, Option, Schema } from "effect";
import { fakeBackend, NOW_SECONDS, runtimeEnv, runtimeLayer, traceItem } from "#fixtures";
import { deliverTail } from "#tail";

const DISPATCH_HEADERS = {
  "webhook-id": "msg_delivery_1",
  "reintersect-app": "app1",
  "reintersect-install": "install_1",
  "reintersect-version": "version_3",
  "reintersect-ingress": "dispatch",
};

const PREVIEW_LOADER_ID = `app1:${"a".repeat(64)}:${"b".repeat(64)}`;

const decodeBatch = Schema.decodeUnknownSync(ReintersectAppRuntimeLogsRequestSchema, {
  onExcessProperty: "error",
});

const logLine = (index: number) => ({
  level: "log",
  timestamp: NOW_SECONDS * 1000 + index,
  message: [`line ${index}`, { index }],
});

const delivered = (
  events: ReadonlyArray<TraceItem>,
  props: Option.Option<AppTailProps> = Option.none(),
) => {
  const backend = fakeBackend(() => new Response(null, { status: 204 }));

  return deliverTail(events, props).pipe(
    Effect.provide(runtimeLayer(runtimeEnv(), backend.layer)),
    Effect.as(backend.calls),
  );
};

describe("app tail", () => {
  it.effect("posts one batch per tail call, attributing WfP events to the script's app", () =>
    Effect.gen(function* () {
      const calls = yield* delivered([
        traceItem({ headers: DISPATCH_HEADERS, logs: [logLine(0)] }),
        traceItem({ headers: DISPATCH_HEADERS }),
        traceItem({
          headers: { ...DISPATCH_HEADERS, "reintersect-ingress": "inbound" },
          outcome: "exception",
          exceptions: [{ name: "TypeError", message: "boom", timestamp: NOW_SECONDS * 1000 }],
        }),
        traceItem({ headers: {}, logs: [logLine(1)] }),
      ]);

      expect(calls.map(({ endpoint }) => endpoint)).toEqual(["logs"]);
      expect(decodeBatch(calls[0]?.body)).toEqual(calls[0]?.body);
      expect(calls[0]?.body).toEqual({
        entries: [
          {
            deliveryId: "msg_delivery_1",
            appId: "app1",
            installId: "install_1",
            versionId: "version_3",
            scriptName: "app_app1_v3",
            outcome: "ok",
            eventTimestamp: NOW_SECONDS * 1000,
            cpuTime: 3,
            wallTime: 12,
            truncated: false,
            logs: [{ level: "log", timestamp: NOW_SECONDS * 1000, message: 'line 0 {"index":0}' }],
            exceptions: [],
            droppedLogs: 0,
          },
          {
            deliveryId: null,
            appId: "app1",
            installId: "install_1",
            versionId: "version_3",
            scriptName: "app_app1_v3",
            outcome: "exception",
            eventTimestamp: NOW_SECONDS * 1000,
            cpuTime: 3,
            wallTime: 12,
            truncated: false,
            logs: [],
            exceptions: [{ name: "TypeError", message: "boom", timestamp: NOW_SECONDS * 1000 }],
            droppedLogs: 0,
          },
        ],
      });
    }),
  );

  it.effect("caps logs, exceptions and message length and counts dropped logs", () =>
    Effect.gen(function* () {
      const calls = yield* delivered([
        traceItem({
          headers: DISPATCH_HEADERS,
          logs: [
            { level: "error", timestamp: 1, message: ["x".repeat(2500)] },
            ...Array.from({ length: 129 }, (_, index) => logLine(index)),
          ],
          exceptions: Array.from({ length: 25 }, (_, index) => ({
            name: "Error",
            message: `failure ${index}`,
            timestamp: index,
          })),
        }),
      ]);

      const batch = calls[0]?.body as
        | { readonly entries: ReadonlyArray<Record<string, unknown>> }
        | undefined;
      const [entry] = batch?.entries ?? [];
      const logs = entry?.logs as ReadonlyArray<{ readonly message: string }>;

      expect(logs).toHaveLength(100);
      expect(logs[0]?.message).toHaveLength(2000);
      expect(entry?.exceptions).toHaveLength(20);
      expect(entry?.droppedLogs).toBe(30);
    }),
  );

  it.effect("uses Dynamic Worker props for attribution and skips quiet invocations", () =>
    Effect.gen(function* () {
      const props = Option.some({
        appId: "app1",
        installId: "install_dev",
        versionId: "version_4",
        scriptName: PREVIEW_LOADER_ID,
      });

      const quiet = yield* delivered([traceItem({ headers: DISPATCH_HEADERS })], props);
      const loud = yield* delivered(
        [traceItem({ headers: {}, scriptName: null, logs: [logLine(0)] })],
        props,
      );

      expect(quiet).toHaveLength(0);
      expect(loud[0]?.body).toMatchObject({
        entries: [
          {
            deliveryId: null,
            appId: "app1",
            installId: "install_dev",
            versionId: "version_4",
            scriptName: PREVIEW_LOADER_ID,
          },
        ],
      });
    }),
  );

  it.effect("drops the batch when the backend is unavailable", () =>
    Effect.gen(function* () {
      const backend = fakeBackend(() => new Response(null, { status: 503 }));

      const result = yield* deliverTail(
        [traceItem({ headers: DISPATCH_HEADERS, outcome: "exceededCpu" })],
        Option.none(),
      ).pipe(Effect.provide(runtimeLayer(runtimeEnv(), backend.layer)), Effect.exit);

      expect(result._tag).toBe("Success");
      expect(backend.calls).toHaveLength(1);
    }),
  );

  it.effect("takes the app from the script name, never from a forwarded header", () =>
    Effect.gen(function* () {
      const calls = yield* delivered([
        traceItem({
          headers: { ...DISPATCH_HEADERS, "reintersect-app": "app2" },
          logs: [logLine(0)],
        }),
        traceItem({ headers: DISPATCH_HEADERS, scriptName: "worker", logs: [logLine(1)] }),
      ]);

      expect(calls[0]?.body).toMatchObject({
        entries: [{ appId: "app1", scriptName: "app_app1_v3" }],
      });
    }),
  );

  it.effect("truncates exception names to the backend cap", () =>
    Effect.gen(function* () {
      const calls = yield* delivered([
        traceItem({
          headers: DISPATCH_HEADERS,
          outcome: "exception",
          exceptions: [{ name: "E".repeat(1500), message: "boom", timestamp: 1 }],
        }),
      ]);

      expect(calls[0]?.body).toMatchObject({
        entries: [{ exceptions: [{ name: "E".repeat(1000), message: "boom" }] }],
      });
    }),
  );

  it.effect("splits a large tail into batches under the backend's count and size caps", () =>
    Effect.gen(function* () {
      const many = yield* delivered(
        Array.from({ length: 230 }, (_, index) =>
          traceItem({ headers: DISPATCH_HEADERS, logs: [logLine(index)] }),
        ),
      );
      const heavy = yield* delivered(
        Array.from({ length: 10 }, () =>
          traceItem({
            headers: DISPATCH_HEADERS,
            logs: Array.from({ length: 100 }, () => ({
              level: "log",
              timestamp: 1,
              message: ["€".repeat(2000)],
            })),
          }),
        ),
      );
      const entriesOf = ({ body }: (typeof many)[number]) => decodeBatch(body).entries.length;

      expect(many.map(entriesOf)).toEqual([100, 100, 30]);
      expect(heavy.length).toBeGreaterThan(1);
      expect(heavy.map(entriesOf).reduce((total, count) => total + count, 0)).toBe(10);
      expect(
        heavy.every(({ raw }) => new TextEncoder().encode(raw).byteLength <= 8 * 1024 * 1024),
      ).toBe(true);
    }),
  );
});
