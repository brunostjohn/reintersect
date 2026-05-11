import type {
  DefaultContext,
  DefaultSchema,
  DefaultWrappedTransaction,
  Mutator,
  MutatorResultDetails,
  MutatorResultErrorDetails,
  ReadonlyJSONValue,
  Schema,
} from "@reintersect/database/zero";
import { createMutation } from "@tanstack/svelte-query";
import { useAuthContext } from "$lib/components/AuthGuard.svelte";
import { useZero } from "$lib/components/zero/ZeroProvider.svelte";

interface CreateMutationForPromiseOptions<T> {
  mutationKey: string[];
  onSuccess: (data: T) => void;
  onError: (error: Error) => void;
}

const createMutationForPromise = <T>(opts: () => CreateMutationForPromiseOptions<T>) =>
  createMutation(() => ({
    mutationKey: opts().mutationKey,
    mutationFn: async (promise: Promise<T>): Promise<T> => {
      const result = await promise;
      return result;
    },
    retry: false,
    onSuccess: opts().onSuccess,
    onError: opts().onError,
  }));

interface ZeroMutationOptions<
  TInput extends ReadonlyJSONValue | undefined,
  TSchema extends Schema = DefaultSchema,
  TContext = DefaultContext,
  TWrappedTransaction = DefaultWrappedTransaction,
> {
  mutator: Mutator<TInput, TSchema, TContext, TWrappedTransaction>;
  onServerSuccess: (data: MutatorResultDetails) => void;
  onServerError: (error: Error) => void;
  onClientSuccess: (data: MutatorResultDetails) => void;
  onClientError: (error: Error) => void;
}

export const useZeroMutation = <
  TInput extends ReadonlyJSONValue | undefined,
  TSchema extends Schema = DefaultSchema,
  TContext = DefaultContext,
  TWrappedTransaction = DefaultWrappedTransaction,
>(
  opts: () => ZeroMutationOptions<TInput, TSchema, TContext, TWrappedTransaction>,
) => {
  const z = useZero();
  const auth = useAuthContext();

  const clientMutation = createMutationForPromise<MutatorResultDetails>(() => ({
    mutationKey: ["zero", "client", opts().mutator.name],
    onSuccess: opts().onClientSuccess,
    onError: opts().onClientError,
  }));

  const serverMutation = createMutationForPromise<MutatorResultDetails>(() => ({
    mutationKey: ["zero", "server", opts().mutator.name],
    onSuccess: opts().onServerSuccess,
    onError: opts().onServerError,
  }));

  return {
    mutate: (args: TInput) => {
      const { mutator } = opts();

      // @ts-expect-error - this is an issue with type resolution that doesnt need fixing for now
      const { client, server } = z.mutate(mutator(args));

      clientMutation.mutate(
        client.then((data) => {
          if (data.type === "success") {
            return data;
          }
          throw data.error;
        }),
      );
      serverMutation.mutate(
        server.then((data) => {
          if (data.type === "success") {
            return data;
          }
          throw data.error;
        }),
      );

      return { client, server };
    },
    server: {
      error: serverMutation.error as MutatorResultErrorDetails | null,
      isError: serverMutation.isError,
      isIdle: serverMutation.isIdle,
      isPending: serverMutation.isPending,
      isSuccess: serverMutation.isSuccess,
      status: serverMutation.status,
    },
    client: {
      error: clientMutation.error as MutatorResultErrorDetails | null,
      isError: clientMutation.isError,
      isIdle: clientMutation.isIdle,
      isPending: clientMutation.isPending,
      isSuccess: clientMutation.isSuccess,
      status: clientMutation.status,
    },
  };
};
