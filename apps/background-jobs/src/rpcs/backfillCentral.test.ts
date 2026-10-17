import type { RedisClientService } from "@reintersect/effect/services/redis";
import type { RetoolContext } from "retoolrpc";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, JSONSchema, Layer, Ref, Schema } from "effect";
import { JsonObjectSchema } from "#backfills/central/types";
import { processSchema } from "#retoolRpc/jsonToRpcSchema";
import { RetoolRPCService } from "#retoolRpc/rpcService";
import {
  ControlBackfillRun,
  GetBackfillRun,
  ListBackfillRunItems,
  ListBackfillRuns,
  ListBackfills,
  ListBackfillWorkspaces,
  StartBackfillRun,
} from "./backfillCentral";

interface Registration {
  readonly name: string;
  readonly payload: Schema.Schema<object>;
  readonly run: (
    payload: { readonly request: object },
    context: RetoolContext,
  ) => Effect.Effect<unknown, unknown, PrismaService | RedisClientService>;
}

const registrations = Effect.gen(function* () {
  const entries = yield* Ref.make<ReadonlyArray<Registration>>([]);
  const service = {
    register: (entry: Registration) => Ref.update(entries, (current) => [...current, entry]),
  } as unknown as RetoolRPCService;

  yield* Layer.build(
    Layer.mergeAll(
      ListBackfills.layer,
      ListBackfillWorkspaces.layer,
      StartBackfillRun.layer,
      ListBackfillRuns.layer,
      GetBackfillRun.layer,
      ListBackfillRunItems.layer,
      ControlBackfillRun.layer,
    ).pipe(Layer.provide(Layer.succeed(RetoolRPCService, service))),
  );
  return yield* Ref.get(entries);
});

describe("Backfill Central Retool registration", () => {
  it.scoped("exposes every tool with one required JSON request argument", () =>
    Effect.gen(function* () {
      const tools = yield* registrations;

      expect(tools.map(({ name }) => name).sort()).toEqual([
        "ControlBackfillRun",
        "GetBackfillRun",
        "ListBackfillRunItems",
        "ListBackfillRuns",
        "ListBackfillWorkspaces",
        "ListBackfills",
        "StartBackfillRun",
      ]);
      yield* Effect.forEach(tools, ({ payload }) =>
        Effect.gen(function* () {
          const args = yield* processSchema(
            JSONSchema.make(payload) as JSONSchema.JsonSchema7Object,
          );

          expect(args).toEqual({
            request: { type: "json", required: true, description: expect.any(String) },
          });
        }),
      );
    }),
  );

  it.scoped(
    "uses caller context, returns persisted IDs, and rejects forged fields safely",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const tools = yield* registrations;
        const start = tools.find(({ name }) => name === "StartBackfillRun");
        const get = tools.find(({ name }) => name === "GetBackfillRun");
        if (!(start && get)) return yield* Effect.die("Missing registered Backfill Central tools");

        const request = {
          backfillId: "page-renders",
          mode: "execute",
          scope: { kind: "all" },
          parameters: {},
          requestId: createId(),
        };
        const context = { userEmail: "operator@example.test" };
        const created = yield* start.run({ request }, context).pipe(
          Effect.flatMap(
            Schema.decodeUnknown(
              Schema.Struct({
                success: Schema.Literal(true),
                data: Schema.Struct({ runId: Schema.String, status: Schema.String }),
              }),
            ),
          ),
        );
        const persisted = yield* db.backfillRun.findUniqueOrThrow({
          where: { id: created.data.runId },
        });

        expect(persisted.requestedBy).toBe(context.userEmail);
        expect(yield* start.run({ request }, context)).toEqual(created);
        expect(
          yield* start.run({ request: { ...request, requestedBy: "forged" } }, context),
        ).toEqual({
          success: false,
          error: { code: "BackfillInvalidRequest", message: "Invalid run request." },
        });
        expect(yield* start.run({ request }, {})).toMatchObject({
          success: false,
          error: { code: "BackfillInvalidRequest" },
        });
        expect(yield* get.run({ request: { runId: created.data.runId } }, context)).toMatchObject({
          success: true,
          data: {
            status: "queued",
            scope: { kind: "all" },
            total: null,
            availableActions: ["pause", "cancel", "update_limits"],
          },
        });
        const detail = yield* get
          .run({ request: { runId: created.data.runId } }, context)
          .pipe(
            Effect.flatMap(
              Schema.decodeUnknown(
                Schema.Struct({ data: Schema.Struct({ scope: JsonObjectSchema }) }),
              ),
            ),
          );
        expect(detail.data.scope).toEqual({ kind: "all" });
        expect(
          yield* start.run(
            {
              request: {
                ...request,
                mode: "preview",
                requestId: createId(),
                scope: detail.data.scope,
              },
            },
            context,
          ),
        ).toMatchObject({ success: true });

        expect(yield* get.run({ request: { runId: "absent" } }, context)).toEqual({
          success: false,
          error: { code: "BackfillNotFound", message: "Run not found." },
        });
      }).pipe(Effect.provide(Layer.mergeAll(createAllDbsLayer({ seed: false }), RedisTestLayer))),
    { timeout: 120_000 },
  );
});
