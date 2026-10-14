import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
import { setContext } from "svelte";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";

export const COMPLETE = { type: "complete" as const };
export const UNKNOWN = { type: "unknown" as const };
export const ERRORED = {
  type: "error" as const,
  error: { message: "The sync connection dropped", name: "QueryError" },
};

export interface StoryZeroView {
  readonly current: unknown;
  readonly details: unknown;
}

type StoryZeroViewFor = (queryName: string | undefined, args: unknown) => StoryZeroView;

export interface StoryZeroMutation {
  readonly mutatorName: string;
  readonly args: unknown;
}

type StoryZeroMutate = (mutation: StoryZeroMutation) => Promise<void>;

interface StoryMutateRequest {
  readonly mutator: { readonly mutatorName: string };
  readonly args: unknown;
}

const MUTATION_SUCCESS = { type: "success" as const };

const mutationFailure = (error: unknown) => ({
  type: "error" as const,
  error: { type: "app" as const, message: error instanceof Error ? error.message : String(error) },
});

const storyMutateRaw = (mutate: StoryZeroMutate) => (request: StoryMutateRequest) => ({
  client: Promise.resolve(MUTATION_SUCCESS),
  server: mutate({ mutatorName: request.mutator.mutatorName, args: request.args }).then(
    () => MUTATION_SUCCESS,
    mutationFailure,
  ),
});

export interface StoryZeroSession {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

const STORY_SESSION: StoryZeroSession = {
  memberId: "member-story",
  orgId: "organization-story",
  userId: "user-story",
};

export const setStoryZero = (
  viewFor: StoryZeroViewFor,
  mutate?: StoryZeroMutate,
  session: Partial<StoryZeroSession> = {},
) => {
  // biome-ignore lint/complexity/useMaxParams: needs to match the internals
  const materialize = (
    _query: unknown,
    _refetch: () => void,
    _options: unknown,
    args: unknown,
    queryName: string | undefined,
  ) => ({
    get current() {
      return viewFor(queryName, args).current;
    },
    get details() {
      return viewFor(queryName, args).details;
    },
    destroy: () => undefined,
    updateTTL: () => undefined,
  });

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: { ...STORY_SESSION, ...session },
    current: { preload: () => ({ cleanup: () => undefined, complete: Promise.resolve() }) },
    destroyView: () => undefined,
    materialize,
    mutate: () => ({
      client: Promise.resolve(MUTATION_SUCCESS),
      server: Promise.resolve(MUTATION_SUCCESS),
    }),
    tryMutate: () => ({
      client: Promise.resolve(MUTATION_SUCCESS),
      server: Promise.resolve(MUTATION_SUCCESS),
    }),
    ...(mutate ? { mutateRaw: storyMutateRaw(mutate) } : {}),
  });
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
};
