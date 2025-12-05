/* eslint-disable @typescript-eslint/no-explicit-any */

import type { Schema, Transaction } from "@rocicorp/zero";
import type { MutationOk } from "../../../node_modules/@rocicorp/zero/out/zero-protocol/src/push";
import { Effect } from "effect";
import { MainLive } from "../../effects";
import { createTransactionLayer, TransactionService } from "./txnService";
import type { Schema as LiveSchema } from "../";

export type CustomMutatorDefs = {
  [namespaceOrKey: string]:
    | {
        [key: string]: CustomMutatorImpl<any>;
      }
    | CustomMutatorImpl<any>;
};

export type MutatorResult = {
  client: Promise<void>;
  server: Promise<MutationOk>;
};
export type CustomMutatorImpl<
  S extends Schema,
  TWrappedTransaction = unknown,
  TArgs = any,
  TResult = void,
  TError = unknown,
  TDependencies = TransactionService,
  TEffect extends Effect.Effect<TResult, TError, TDependencies> = Effect.Effect<
    TResult,
    TError,
    TDependencies
  >,
> =
  | ((tx: Transaction<S, TWrappedTransaction>, args: TArgs) => Promise<void>)
  | ((args: TArgs) => TEffect);

const wrapServerMutator =
  <
    S extends Schema,
    TWrappedTransaction = unknown,
    TArgs = any,
    TResult = void,
    TError = unknown,
    TDependencies = TransactionService,
    TEffect extends Effect.Effect<TResult, TError, TDependencies> = Effect.Effect<
      TResult,
      TError,
      TDependencies
    >,
  >(
    mutator: CustomMutatorImpl<
      S,
      TWrappedTransaction,
      TArgs,
      TResult,
      TError,
      TDependencies,
      TEffect
    >
  ) =>
  (tx: Transaction<S, TWrappedTransaction>, args: TArgs) => {
    const mutatorResult = mutator(tx, args);
    const isEffect = Effect.isEffect(mutatorResult);
    if (isEffect) {
      const runnable = Effect.scoped(
        MainLive.pipe(
          Effect.andThen((memoized) =>
            Effect.provide(
              (
                mutator as Exclude<
                  typeof mutator,
                  (tx: Transaction<S, TWrappedTransaction>, args: TArgs) => Promise<void>
                >
              )(args),
              memoized
            )
          )
        )
      ).pipe(Effect.provide(createTransactionLayer(tx as Transaction<LiveSchema>)));

      return Effect.runPromise(runnable);
    }
    return mutatorResult;
  };

export const convertToServerFunctionMutators = <C extends CustomMutatorDefs>(mutators: C) => {
  const recursiveCreateProxy = (target: any) => {
    return new Proxy(target, {
      get(target, key) {
        if (typeof target[key] === "function") {
          return wrapServerMutator(target[key]);
        }
        if (typeof target[key] === "object" && target[key] !== null) {
          return recursiveCreateProxy(target[key]);
        }
      },
    });
  };

  return recursiveCreateProxy(mutators);
};
