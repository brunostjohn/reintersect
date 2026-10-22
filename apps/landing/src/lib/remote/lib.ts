import type { RemoteFormInput } from "@sveltejs/kit";
import { DevTools } from "@effect/experimental";
import { PrismaPg } from "@prisma/adapter-pg";
import { BackgroundJobs } from "@reintersect/background-jobs/services/backgroundJobs";
import { PrismaClient, PrismaClientService, PrismaService } from "@reintersect/database";
import { Resend } from "@reintersect/effect/services";
import { effectDevTools } from "@reintersect/effect/utils";
import { Config, Effect, Layer, Logger, ManagedRuntime, Redacted, Schema } from "effect";
import { dev } from "$app/environment";
import { command, form, query } from "$app/server";
import { SvelteKitConfigProvider } from "$lib/remote/configProvider";

const LivePrismaLayer = Layer.effect(
  PrismaClientService,
  Effect.gen(function* () {
    const backendDatabase = yield* Config.redacted("DATABASE_URL");

    return yield* Effect.sync(() => {
      const adapter = new PrismaPg({
        connectionString: Redacted.value(backendDatabase),
      });
      const prisma = new PrismaClient({
        adapter,
      });

      return prisma;
    });
  }),
);

const MainLive = Layer.mergeAll(
  dev ? Logger.pretty : Logger.json,
  effectDevTools ? DevTools.layer() : Layer.empty,
  Resend.Default,
  PrismaService.Default.pipe(Layer.provide(LivePrismaLayer)),
  BackgroundJobs.Default,
);

type ExtractLayers<L> = L extends Layer.Layer<infer U, infer _V, infer _W> ? U : never;

type LayersProvidedByMainLive = ExtractLayers<typeof MainLive>;

const MainRuntime = ManagedRuntime.make(MainLive.pipe(Layer.provide(Layer.scope)));

/**
 * Creates a remote query defined with `Effect`. Shares the same behaviour as
 * SvelteKit's `query`.
 *
 * @param schema The `Schema` to validate arguments against.
 * @param handler The `Effect` to run when this function is ran.
 * @template A success value for the given `Effect`.
 * @template E possible error for the given `Effect`.
 * @see query
 */
export const effectQuery = <A, E, R extends LayersProvidedByMainLive, ASchema, ISchema>(
  schema: Schema.Schema<ASchema, ISchema, never>,
  handler: (args: ASchema) => Effect.Effect<A, E, R>,
) =>
  query(Schema.standardSchemaV1(schema), async (args) =>
    MainRuntime.runPromise(handler(args).pipe(Effect.withConfigProvider(SvelteKitConfigProvider))),
  );

/**
 * Creates a remote batch query defined with `Effect`. Shares the same
 * behaviour as SvelteKit's `query.batch`.
 *
 * @param schema The `Schema` to validate arguments against.
 * @param handler The `Effect` to run when this function is ran.
 * @template A success value for the given `Effect`.
 * @template E possible error for the given `Effect`.
 * @see query.batch
 */
export const effectBatchQuery = <A, E, R extends LayersProvidedByMainLive, ASchema, ISchema>(
  schema: Schema.Schema<ASchema, ISchema, never>,
  handler: (
    args: ASchema[],
  ) => Effect.Effect<(args: ASchema, index?: number) => Effect.Effect<A, E, R>>,
) =>
  query.batch(
    Schema.standardSchemaV1(schema),
    async (args) => (arg, index) =>
      MainRuntime.runPromise(
        handler(args)
          .pipe(Effect.andThen((fn) => fn(arg, index)))
          .pipe(Effect.withConfigProvider(SvelteKitConfigProvider)),
      ),
  );

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Creates a remote form function defined with `Effect`. Shares the same
 * behaviour as SvelteKit's `form`.
 *
 * @param schema The `Schema` to validate arguments and fields against.
 * @param handler The `Effect` to run when this function is ran.
 * @template A success value for the given `Effect`.
 * @template E possible error for the given `Effect`.
 * @see form
 */
export const effectForm = <
  A,
  E,
  R extends LayersProvidedByMainLive,
  ASchema extends Record<string, unknown>,
  ISchema extends RemoteFormInput,
>(
  schema: Schema.Schema<ASchema, ISchema, never>,
  handler: (args: ASchema) => Effect.Effect<A, E, R>,
) =>
  form(Schema.standardSchemaV1(schema), async (args) =>
    MainRuntime.runPromise(handler(args).pipe(Effect.withConfigProvider(SvelteKitConfigProvider))),
  );
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Creates a remote command function defined with `Effect`. Shares the same
 * behaviour as SvelteKit's `command`.
 *
 * @param schema The `Schema` to validate arguments and fields against.
 * @param handler The `Effect` to run when this function is ran.
 * @template A success value for the given `Effect`.
 * @template E possible error for the given `Effect`.
 * @see command
 */
export const effectCommand = <A, E, R extends LayersProvidedByMainLive, ASchema, ISchema>(
  schema: Schema.Schema<ASchema, ISchema, never>,
  handler: (args: ASchema) => Effect.Effect<A, E, R>,
) =>
  command(Schema.standardSchemaV1(schema), async (args) =>
    MainRuntime.runPromise(handler(args).pipe(Effect.withConfigProvider(SvelteKitConfigProvider))),
  );
