import type {
  DefaultContext,
  DefaultSchema,
  DefaultWrappedTransaction,
  MutatorResultDetails,
  ReadonlyJSONValue,
} from "@reintersect/database/zero";
import type {} from "@reintersect/zero";
import type {
  ZeroMutation,
  ZeroMutationErrorNotifier,
  ZeroMutationErrorReporter,
  ZeroMutationFailure,
  ZeroMutationInvocation,
  ZeroMutationOptions,
  ZeroSchema,
} from "./types";
import { createMutation, useIsMutating } from "@tanstack/svelte-query";
import { getContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { ZERO_MUTATION_REPORTER_CONTEXT_KEY } from "./context";
import { useZero } from "./query.svelte";

interface MutationData {
  readonly pendingServer?: Promise<MutatorResultDetails>;
}

interface MutationReportMetadata {
  readonly errorMessage?: string;
  readonly mutatorName: string;
}

type PhaseOutcome =
  | { readonly type: "success" }
  | { readonly type: "failure"; readonly failure: ZeroMutationFailure };

const UNKNOWN_MUTATOR_NAME = "unknown";
const ZERO_CLIENT_CLOSED_MESSAGE = "Zero was explicitly closed by calling zero.close()";

const isZeroClientClosedError = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  Reflect.get(error, "type") === "zero" &&
  Reflect.get(error, "message") === ZERO_CLIENT_CLOSED_MESSAGE;

export const isZeroMutationMeta = (meta: Record<string, unknown> | undefined) =>
  meta?.zeroMutation === true;

class ZeroMutationExecutionError extends Error {
  readonly failure: ZeroMutationFailure;

  constructor(failure: ZeroMutationFailure) {
    super(`Zero mutation ${failure.phase} phase failed`, { cause: failure.error });
    this.name = "ZeroMutationExecutionError";
    this.failure = failure;
  }
}

const toFailure = (error: unknown): ZeroMutationFailure =>
  error instanceof ZeroMutationExecutionError ? error.failure : { error, phase: "lifecycle" };

const settlePhase = async (
  phase: "client" | "server",
  resultPromise: Promise<MutatorResultDetails>,
): Promise<PhaseOutcome> => {
  const result = await resultPromise;

  return result.type === "error"
    ? { failure: { error: result.error, phase }, type: "failure" }
    : { type: "success" };
};

const useZeroMutationWithNotifier = <
  TInput extends ReadonlyJSONValue | undefined,
  TOnMutateResult = undefined,
  TSchema extends ZeroSchema = DefaultSchema,
  TContext extends DefaultContext = DefaultContext,
  TWrappedTransaction = DefaultWrappedTransaction,
>(
  definition: () => ZeroMutationOptions<
    TInput,
    TOnMutateResult,
    TSchema,
    TContext,
    TWrappedTransaction
  >,
  notifyMutationError: ZeroMutationErrorNotifier,
): ZeroMutation<TInput> => {
  const z = useZero<TSchema, undefined, TContext>();
  const reportMutationError = getContext<ZeroMutationErrorReporter>(
    ZERO_MUTATION_REPORTER_CONTEXT_KEY,
  );
  if (reportMutationError === undefined) {
    throw new Error("useZeroMutation must be used within a configured ZeroProvider");
  }

  const owner = {};
  const pending = useIsMutating({
    predicate: (candidate) => candidate.meta?.zeroMutationOwner === owner,
    status: "pending",
  });
  const pendingKeys = new SvelteMap<string, number>();

  const acquirePendingKey = (key: string) => {
    pendingKeys.set(key, (pendingKeys.get(key) ?? 0) + 1);
  };

  const releasePendingKey = (key: string) => {
    const count = pendingKeys.get(key) ?? 0;
    if (count <= 1) pendingKeys.delete(key);
    else pendingKeys.set(key, count - 1);
  };

  type Invocation = ZeroMutationInvocation<
    TInput,
    TOnMutateResult,
    TSchema,
    TContext,
    TWrappedTransaction
  >;

  type Config = ZeroMutationOptions<
    TInput,
    TOnMutateResult,
    TSchema,
    TContext,
    TWrappedTransaction
  >;

  type MutationContext = TOnMutateResult | undefined;

  const reportAndNotify = (metadata: MutationReportMetadata, failure: ZeroMutationFailure) => {
    reportMutationError({
      ...failure,
      mutatorName: metadata.mutatorName,
    });
    if (!isZeroClientClosedError(failure.error)) {
      notifyMutationError({
        ...failure,
        errorMessage: metadata.errorMessage,
        mutatorName: metadata.mutatorName,
      });
    }
  };

  const failureMetadata = (target: {
    readonly config?: Config;
    readonly mutatorName: string;
  }): MutationReportMetadata => ({
    errorMessage: target.config?.errorMessage,
    mutatorName: target.mutatorName,
  });

  const reactToFailure = async (
    target: { readonly args: TInput; readonly config?: Config; readonly mutatorName: string },
    failure: ZeroMutationFailure,
    context: MutationContext,
  ) => {
    const metadata = failureMetadata(target);

    reportAndNotify(metadata, failure);
    try {
      await target.config?.onError?.(failure, target.args, context);
    } catch (error) {
      reportAndNotify(metadata, { error, phase: "lifecycle" });
    }
  };

  const rejectSetupFailure = (
    error: unknown,
    setup: { readonly args: TInput; readonly config?: Config },
  ) => {
    const task = (async () => {
      await reactToFailure(
        {
          args: setup.args,
          config: setup.config,
          mutatorName: setup.config?.mutator.mutatorName ?? UNKNOWN_MUTATOR_NAME,
        },
        { error, phase: "lifecycle" },
        undefined,
      );
      throw error;
    })();

    void task.catch(() => undefined);
    return task;
  };

  const settleServer = async (
    invocation: Invocation,
    server: Promise<MutatorResultDetails>,
    context: MutationContext,
  ) => {
    const outcome = await settlePhase("server", server);

    if (outcome.type === "success") {
      await invocation.config.onServerSettled?.({ type: "success" }, invocation.args, context);
      return;
    }

    const { failure } = outcome;

    await reactToFailure(invocation, failure, context);
    try {
      await invocation.config.onServerFailure?.(failure, invocation.args, context);
    } catch (error) {
      reportAndNotify(failureMetadata(invocation), { error, phase: "lifecycle" });
    }

    await invocation.config.onServerSettled?.(
      { failure, type: "failure" },
      invocation.args,
      context,
    );
  };

  const mutation = createMutation<MutationData, unknown, Invocation, MutationContext>(() => ({
    meta: { zeroMutation: true, zeroMutationOwner: owner },
    mutationKey: ["zero-mutation"],
    networkMode: "always",
    retry: false,
    onMutate: async (invocation) => invocation.config.onMutate?.(invocation.args),
    mutationFn: async (invocation) => {
      const { client, server } = z.mutateRaw(invocation.request);

      const clientOutcome = await settlePhase("client", client);
      if (clientOutcome.type === "failure") {
        throw new ZeroMutationExecutionError(clientOutcome.failure);
      }
      if (invocation.config.settlement !== "authoritative") {
        return { pendingServer: server };
      }

      const serverOutcome = await settlePhase("server", server);
      if (serverOutcome.type === "failure") {
        throw new ZeroMutationExecutionError(serverOutcome.failure);
      }

      return {};
    },
    onSuccess: async (data, invocation, context) => {
      const optimisticSuccess = Promise.resolve().then(() =>
        invocation.config.onSuccess?.(invocation.args, context),
      );

      const { pendingServer } = data;
      if (pendingServer) {
        const continuation = optimisticSuccess
          .catch(() => undefined)
          .then(() => settleServer(invocation, pendingServer, context));
        void continuation.catch((error: unknown) => {
          reportAndNotify(failureMetadata(invocation), { error, phase: "lifecycle" });
        });
      }

      await optimisticSuccess;
    },
    onError: async (error, invocation, context) => {
      await reactToFailure(invocation, toFailure(error), context);
    },
  }));

  const executeInvocation = (args: TInput, config: Config) => {
    try {
      const request = config.mutator(args);
      const pendingKey = config.key?.(args);
      const invocation: Invocation = {
        args,
        config,
        mutatorName: request.mutator.mutatorName,
        request,
      };

      if (pendingKey !== undefined) acquirePendingKey(pendingKey);

      const task = mutation
        .mutateAsync(invocation)
        .finally(() => {
          if (pendingKey !== undefined) releasePendingKey(pendingKey);
        })
        .then(
          () => undefined,
          (error: unknown) => {
            if (error instanceof ZeroMutationExecutionError) return;
            throw error;
          },
        );

      void task.catch(() => undefined);
      return task;
    } catch (error) {
      return rejectSetupFailure(error, { args, config });
    }
  };

  const execute = (args: TInput) => {
    try {
      return executeInvocation(args, definition());
    } catch (error) {
      return rejectSetupFailure(error, { args });
    }
  };

  return {
    get isPending() {
      return pending.current > 0;
    },
    isPendingFor: (key: string) => pendingKeys.has(key),
    mutate: execute,
  };
};

export const createUseZeroMutation = (notifyMutationError: ZeroMutationErrorNotifier) =>
  function useZeroMutation<
    TInput extends ReadonlyJSONValue | undefined,
    TOnMutateResult = undefined,
    TSchema extends ZeroSchema = DefaultSchema,
    TContext extends DefaultContext = DefaultContext,
    TWrappedTransaction = DefaultWrappedTransaction,
  >(
    definition: () => ZeroMutationOptions<
      TInput,
      TOnMutateResult,
      TSchema,
      TContext,
      TWrappedTransaction
    >,
  ) {
    return useZeroMutationWithNotifier(definition, notifyMutationError);
  };
