import { Context, Effect, Layer } from "effect";
import { AttioService } from "#services/index";

export interface RecordedAttioRecord {
  object?: unknown;
  values?: unknown;
}

export interface RecordedAttioEntry {
  list?: unknown;
  parentRecordId?: unknown;
}

interface AttioTestInternal {
  _records: RecordedAttioRecord[];
  _entries: RecordedAttioEntry[];
}

export class AttioTest extends Context.Tag("@reintersect/effect/testFixtures/attio")<
  AttioTest,
  {
    getCreatedRecords: Effect.Effect<RecordedAttioRecord[]>;
    getCreatedEntries: Effect.Effect<RecordedAttioEntry[]>;
  }
>() {}

const AttioTestLive = Layer.effect(
  AttioTest,
  Effect.sync(() => {
    const records: RecordedAttioRecord[] = [];
    const entries: RecordedAttioEntry[] = [];

    return {
      getCreatedRecords: Effect.succeed(records),
      getCreatedEntries: Effect.succeed(entries),
      _records: records,
      _entries: entries,
    };
  }),
);

const AttioTestService = Layer.effect(
  AttioService,
  Effect.gen(function* () {
    const test = yield* AttioTest;
    const internal = test as typeof test & AttioTestInternal;

    const service = {
      records: {
        assert: (request: { requestBody?: { data?: { values?: unknown } }; object?: unknown }) =>
          Effect.sync(() => {
            internal._records.push({
              object: request.object,
              values: request.requestBody?.data?.values,
            });
            return { data: { id: { recordId: "test-record" } } };
          }),
        create: (request: { requestBody?: { data?: { values?: unknown } }; object?: unknown }) =>
          Effect.sync(() => {
            internal._records.push({
              object: request.object,
              values: request.requestBody?.data?.values,
            });
            return { data: { id: { recordId: "test-record" } } };
          }),
      },
      entries: {
        assert: (request: {
          list?: unknown;
          requestBody?: { data?: { parentRecordId?: unknown } };
        }) =>
          Effect.sync(() => {
            internal._entries.push({
              list: request.list,
              parentRecordId: request.requestBody?.data?.parentRecordId,
            });
            return { data: { id: { entryId: "test-entry" } } };
          }),
        create: (request: {
          list?: unknown;
          requestBody?: { data?: { parentRecordId?: unknown } };
        }) =>
          Effect.sync(() => {
            internal._entries.push({
              list: request.list,
              parentRecordId: request.requestBody?.data?.parentRecordId,
            });
            return { data: { id: { entryId: "test-entry" } } };
          }),
      },
    };

    return service as unknown as AttioService;
  }),
);

export const AttioTestLayer = Layer.mergeAll(
  AttioTestLive,
  AttioTestService.pipe(Layer.provide(AttioTestLive)),
);
