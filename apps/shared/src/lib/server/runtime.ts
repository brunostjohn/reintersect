import { FetchHttpClient, type HttpClient } from "@effect/platform";
import { Array, ConfigProvider, Effect } from "effect";
import { env } from "$env/dynamic/private";

const sharedConfigProvider = () =>
  ConfigProvider.fromMap(
    new Map(
      Array.filter(
        Object.entries(env),
        (entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== "",
      ),
    ),
  );

export const provideShared = <A, E>(effect: Effect.Effect<A, E, HttpClient.HttpClient>) =>
  effect.pipe(
    Effect.provide(FetchHttpClient.layer),
    Effect.withConfigProvider(sharedConfigProvider()),
  );

export const runShared = <A, E>(effect: Effect.Effect<A, E, HttpClient.HttpClient>) =>
  Effect.runPromise(provideShared(effect));
