import { Effect, Layer, Schema } from "effect";
import { controlBackfill } from "#backfills/central/control";
import { getRunSummary, listRunItems, listRuns, listWorkspaces } from "#backfills/central/queries";
import { BACKFILLS } from "#backfills/central/registry";
import { backfillRpcResult } from "#backfills/central/rpcResult";
import { BackfillSchedulingLive } from "#backfills/central/scheduling";
import {
  ListBackfillItemsSchema,
  ListBackfillRunsSchema,
  PaginationFields,
} from "#backfills/central/schemas";
import { startBackfill } from "#backfills/central/start";
import { BackfillInvalidRequest, JsonObjectSchema } from "#backfills/central/types";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { makeRpc } from "#retoolRpc/make";

const payload = Schema.Struct({
  request: Schema.propertySignature(JsonObjectSchema).annotations({
    title: "request",
    description:
      "The JSON request documented in the Backfill Central RPC reference. Use {} for the catalog.",
  }),
}).pipe(Schema.asSchema);

const callerIdentity = (email: string | undefined) =>
  Schema.decodeUnknown(Schema.NonEmptyString)(email).pipe(
    Effect.catchTag(
      "ParseError",
      () =>
        new BackfillInvalidRequest({
          message: "A Retool caller email is required for run changes.",
        }),
    ),
  );

const scheduling = BackfillSchedulingLive.pipe(
  Layer.provide(BackgroundJobs.DefaultWithoutDependencies),
);

export const ListBackfills = makeRpc({
  name: "ListBackfills",
  payload,
  run: ({ request }) =>
    Schema.decodeUnknown(Schema.Struct({}), { onExcessProperty: "error" })(request).pipe(
      Effect.as(BACKFILLS.map((definition) => definition.metadata)),
      backfillRpcResult,
    ),
});

export const ListBackfillWorkspaces = makeRpc({
  name: "ListBackfillWorkspaces",
  payload,
  run: ({ request }) =>
    Schema.decodeUnknown(
      Schema.Struct({
        ...PaginationFields,
        search: Schema.optional(Schema.String.pipe(Schema.maxLength(256))),
      }),
      { onExcessProperty: "error" },
    )(request).pipe(Effect.flatMap(listWorkspaces), backfillRpcResult),
});

export const StartBackfillRun = makeRpc({
  name: "StartBackfillRun",
  payload,
  run: ({ request }, context) =>
    callerIdentity(context.userEmail).pipe(
      Effect.flatMap((actor) => startBackfill({ request, actor })),
      Effect.map(({ id, status }) => ({ runId: id, status })),
      Effect.provide(scheduling),
      backfillRpcResult,
    ),
});

export const ListBackfillRuns = makeRpc({
  name: "ListBackfillRuns",
  payload,
  run: ({ request }) =>
    Schema.decodeUnknown(ListBackfillRunsSchema, { onExcessProperty: "error" })(request).pipe(
      Effect.flatMap(listRuns),
      backfillRpcResult,
    ),
});

export const GetBackfillRun = makeRpc({
  name: "GetBackfillRun",
  payload,
  run: ({ request }) =>
    Schema.decodeUnknown(Schema.Struct({ runId: Schema.NonEmptyString }), {
      onExcessProperty: "error",
    })(request).pipe(
      Effect.flatMap(({ runId }) => getRunSummary(runId)),
      backfillRpcResult,
    ),
});

export const ListBackfillRunItems = makeRpc({
  name: "ListBackfillRunItems",
  payload,
  run: ({ request }) =>
    Schema.decodeUnknown(ListBackfillItemsSchema, { onExcessProperty: "error" })(request).pipe(
      Effect.flatMap(listRunItems),
      backfillRpcResult,
    ),
});

export const ControlBackfillRun = makeRpc({
  name: "ControlBackfillRun",
  payload,
  run: ({ request }, context) =>
    callerIdentity(context.userEmail).pipe(
      Effect.flatMap((actor) => controlBackfill({ request, actor })),
      Effect.map(({ id, status }) => ({ runId: id, status })),
      Effect.provide(scheduling),
      backfillRpcResult,
    ),
});
