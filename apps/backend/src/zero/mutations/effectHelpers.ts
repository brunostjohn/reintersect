/* eslint-disable @typescript-eslint/no-explicit-any */

import type { Schema, Transaction } from "@rocicorp/zero";
import type { MutationOk } from "../../../node_modules/@rocicorp/zero/out/zero-protocol/src/push";
import { Effect } from "effect";
import { createTransactionLayer } from "./txnService";
import type { Schema as LiveSchema } from "../";
import { TransactionService } from "./txnService";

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
  | ((args: TArgs) => TEffect)
  | ((tx: Transaction<S, TWrappedTransaction>, args: TArgs) => Promise<void>);

const wrapClientMutator =
  <
    S extends Schema,
    TWrappedTransaction = unknown,
    TArgs = any,
    TResult = void,
    TError = unknown,
    TEffect extends Effect.Effect<TResult, TError, TransactionService> = Effect.Effect<
      TResult,
      TError,
      TransactionService
    >,
  >(
    mutator: CustomMutatorImpl<
      S,
      TWrappedTransaction,
      TArgs,
      TResult,
      TError,
      TransactionService,
      TEffect
    >
  ) =>
  (tx: Transaction<S, TWrappedTransaction>, args: TArgs) => {
    const mutatorResult = mutator(tx, args);
    const isEffect = Effect.isEffect(mutatorResult);
    if (isEffect) {
      const runnable = Effect.scoped(
        (
          mutator as Exclude<
            typeof mutator,
            (tx: Transaction<S, TWrappedTransaction>, args: TArgs) => Promise<void>
          >
        )(args).pipe(Effect.provide(createTransactionLayer(tx as Transaction<LiveSchema>)))
      );

      return Effect.runPromise(runnable);
    }
    return mutatorResult;
  };

export const convertToClientFunctionMutators = <C extends CustomMutatorDefs>(mutators: C) => {
  const recursiveCreateProxy = (target: any) => {
    return new Proxy(target, {
      get(target, key) {
        if (typeof target[key] === "function") {
          return wrapClientMutator(target[key]);
        }

        return recursiveCreateProxy(target[key]);
      },
    });
  };

  return recursiveCreateProxy(mutators);
};
