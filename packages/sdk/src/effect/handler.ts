import type { YieldWrap } from "effect/Utils";
import type { DeferOptions, InvocationAnswer } from "#app/invocationTypes";
import type { HandlerServices } from "#app/specTypes";
import type { EffectDefer } from "./pieceTypes";
import { Effect, Match, Predicate, Record, Redacted, Runtime, Schema } from "effect";
import { deferredOf } from "#app/answers";
import { HandlerClients } from "#app/handlerClient";
import { effectWaitUntil } from "./boundary";

type AmbientEffect = Effect.Effect<unknown, unknown>;

export type RuntimeEffectHandler = {
  run(context: object): unknown;
}["run"];

export type EffectGenerator<A> = Generator<
  YieldWrap<Effect.Effect<unknown, unknown, unknown>>,
  A,
  never
>;

const SecretSchema = Schema.Struct({
  "~reintersect/secret": Schema.Literal(true),
  reveal: Schema.declare((value): value is () => string => Predicate.isFunction(value)),
});

export const isGenerator = (value: unknown): value is Generator<unknown, unknown, never> =>
  Predicate.hasProperty(value, "next") &&
  Predicate.isFunction(value.next) &&
  Predicate.hasProperty(value, "throw") &&
  Predicate.isFunction(value.throw);

export const toEffect = (value: unknown): AmbientEffect =>
  Match.value(value).pipe(
    Match.when(Effect.isEffect, (effect) => effect as AmbientEffect),
    Match.when(
      isGenerator,
      (generator) => Effect.gen(() => generator as EffectGenerator<unknown>) as AmbientEffect,
    ),
    Match.orElse((plain) => Effect.succeed(plain)),
  );

export const redactSecrets = (env: unknown) =>
  Predicate.isRecord(env)
    ? Record.map(env, (value) =>
        Schema.is(SecretSchema)(value) ? Redacted.make(value.reveal()) : value,
      )
    : env;

const effectDefer: EffectDefer = <A extends InvocationAnswer = never, E = never, R = never>(
  task?: Effect.Effect<A, E, R>,
  options?: DeferOptions,
) =>
  Effect.map(Effect.runtime<R>(), (runtime) =>
    deferredOf(task === undefined ? undefined : () => Runtime.runPromise(runtime)(task), options),
  );

const effectServices = <C extends HandlerServices>(context: C) =>
  Effect.map(HandlerClients, (clients) => ({
    ...context,
    env: redactSecrets(context.env),
    reintersect: clients.effect(context["~session"]),
    waitUntil: effectWaitUntil(context.waitUntil),
    ...("defer" in context ? { defer: effectDefer } : {}),
  }));

export const runEffectHandler = <C extends HandlerServices>(
  handler: RuntimeEffectHandler,
  context: C,
) => Effect.flatMap(effectServices(context), (services) => toEffect(handler(services)));

export const markEffect = <P extends object>(piece: P) =>
  Object.freeze({ ...piece, "~family": "effect" as const });
