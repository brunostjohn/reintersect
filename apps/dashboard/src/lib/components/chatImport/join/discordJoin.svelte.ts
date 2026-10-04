import type { DiscordJoinQueryError, DiscordJoinRemote, DiscordJoinSession } from "./types";
import { captureException } from "@sentry/sveltekit";
import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
import { Effect, Option } from "effect";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { page } from "$app/state";
import { auth } from "$lib/authClient";
import { getAuthRedirectDestination } from "$lib/components/authGuard/decision";
import { createAuthQuery } from "$lib/components/authQuery";
import { ONBOARDING_FINISH_PATH_STORAGE_KEY } from "$lib/components/onboarding";
import { eq } from "$lib/effect";
import { BetterAuthClientError } from "$lib/effect/errors";
import { createLogoutMutation } from "$lib/logout";
import { ChatImportJoinRPCClient } from "./joinRpc";
import {
  callbackProblemOf,
  claimFailureOf,
  discordJoinView,
  loadFailureOf,
  startFailureOf,
} from "./joinView";

interface StartOptions {
  readonly token: string;
  readonly callbackURL: string;
}

interface RemoteQuery<A> {
  readonly data: A | undefined;
  readonly error: DiscordJoinQueryError | null;
  readonly isFetching: boolean;
}

const remoteOf = <A>({ data, error, isFetching }: RemoteQuery<A>): DiscordJoinRemote<A> => {
  if (data !== undefined) return { status: "ready", value: data };
  if (error === null || isFetching) return { status: "pending" };

  return { status: "failed", failure: loadFailureOf(error) };
};

const joinPath = (token: string) => resolve("/auth/join/[token]", { token });

const activateWorkspace = (organizationId: string) =>
  Effect.tryPromise({
    try: () => auth.organization.setActive({ organizationId, fetchOptions: { throw: true } }),
    catch: (cause) =>
      new BetterAuthClientError({ message: "failed to set active organization", cause }),
  }).pipe(
    Effect.zipRight(
      Effect.sync(() => sessionStorage.removeItem(ONBOARDING_FINISH_PATH_STORAGE_KEY)),
    ),
  );

export class DiscordJoinState {
  readonly #token = $derived(page.params.token ?? "");
  readonly #callbackCode = $derived(page.url.searchParams.get("error"));
  readonly #queryClient = useQueryClient();
  readonly #authQuery = createAuthQuery();
  readonly #logout = createLogoutMutation({ redirectTo: () => joinPath(this.#token) });
  readonly #userId = $derived(this.#authQuery.data?.user?.id);
  #redirecting = $state(false);

  readonly #info = createQuery(() =>
    eq.queryOptions({
      queryKey: ["discordJoin", this.#token],
      retry: false,
      queryFn: () =>
        Effect.gen(this, function* () {
          const client = yield* ChatImportJoinRPCClient;

          return yield* client.GetDiscordJoin({ token: this.#token });
        }).pipe(Effect.provide(ChatImportJoinRPCClient.Default)),
    }),
  );

  readonly #preview = createQuery(() =>
    eq.queryOptions({
      queryKey: ["discordJoinPreview", this.#token, this.#userId],
      enabled: this.#userId !== undefined && this.#info.data?.active === true,
      retry: false,
      queryFn: () =>
        Effect.gen(this, function* () {
          const client = yield* ChatImportJoinRPCClient;

          return yield* client.GetDiscordJoinPreview({ token: this.#token });
        }).pipe(Effect.provide(ChatImportJoinRPCClient.Default)),
    }),
  );

  readonly #start = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["discordJoin", "start"],
      mutationFn: ({ token, callbackURL }: StartOptions) =>
        Effect.gen(function* () {
          const client = yield* ChatImportJoinRPCClient;
          const { intent } = yield* client.StartDiscordJoin({ token });

          yield* Effect.tryPromise({
            try: () =>
              auth.signIn.social({
                provider: "discord",
                callbackURL,
                errorCallbackURL: callbackURL,
                additionalData: { discordJoinIntent: intent },
                fetchOptions: { throw: true },
              }),
            catch: (cause) =>
              new BetterAuthClientError({ message: "failed to start discord sign-in", cause }),
          });
        }).pipe(Effect.provide(ChatImportJoinRPCClient.Default)),
      onSuccess: () => {
        this.#redirecting = true;
      },
    }),
  );

  readonly #link = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["discordJoin", "link"],
      mutationFn: (callbackURL: string) =>
        Effect.tryPromise({
          try: () =>
            auth.linkSocial({
              provider: "discord",
              callbackURL,
              errorCallbackURL: callbackURL,
              fetchOptions: { throw: true },
            }),
          catch: (cause) =>
            new BetterAuthClientError({ message: "failed to link discord account", cause }),
        }),
      onSuccess: () => {
        this.#redirecting = true;
      },
    }),
  );

  readonly #land = async (joinedPath: "/" | "/onboarding/plan") => {
    await this.#queryClient.invalidateQueries({ queryKey: ["authContext"] });
    const { data } = await this.#authQuery.refetch();
    const { targetPath } = getAuthRedirectDestination(data);

    await goto(resolve(targetPath === "/" ? joinedPath : targetPath));
  };

  readonly #claim = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["discordJoin", "claim"],
      mutationFn: (token: string) =>
        Effect.gen(function* () {
          const client = yield* ChatImportJoinRPCClient;
          const joined = yield* client.ClaimDiscordJoin({ token });

          yield* activateWorkspace(joined.organizationId);

          return joined;
        }).pipe(Effect.provide(ChatImportJoinRPCClient.Default)),
      onSuccess: () =>
        this.#land(this.#preview.data?._tag === "memberMatch" ? "/" : "/onboarding/plan"),
    }),
  );

  readonly #enter = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["discordJoin", "enter"],
      mutationFn: activateWorkspace,
      onSuccess: () => this.#land("/"),
      onError: async (error) => {
        captureException(error);
        await goto(resolve("/"));
      },
    }),
  );

  readonly #session = $derived.by((): DiscordJoinSession => {
    if (this.#userId !== undefined) return "signedIn";

    return this.#authQuery.isPending ? "pending" : "signedOut";
  });

  readonly #view = $derived(
    discordJoinView({
      info: remoteOf(this.#info),
      session: this.#session,
      preview: remoteOf(this.#preview),
      callbackProblem: callbackProblemOf(this.#callbackCode),
      start: {
        pending: this.#start.isPending || this.#link.isPending || this.#redirecting,
        failure: Option.map(Option.fromNullable(this.#start.error), startFailureOf).pipe(
          Option.orElse(() => Option.as(Option.fromNullable(this.#link.error), "failed" as const)),
        ),
      },
      claim: {
        pending: this.#claim.isPending,
        succeeded: this.#claim.isSuccess,
        failure: Option.map(Option.fromNullable(this.#claim.error), claimFailureOf),
      },
      entering: !this.#enter.isIdle,
    }),
  );

  constructor() {
    $effect(() => {
      const preview = this.#preview.data;

      if (preview?._tag !== "alreadyMember" || !this.#enter.isIdle) return;

      this.#enter.mutate(preview.organizationId);
    });
  }

  get view() {
    return this.#view;
  }

  get signingOut() {
    return this.#logout.isPending;
  }

  continueWithDiscord = () => {
    const callbackURL = new URL(joinPath(this.#token), location.href).href;

    if (this.#session === "signedIn") {
      this.#link.mutate(callbackURL, {
        onError: (error) => {
          captureException(error);
        },
      });
      return;
    }

    this.#start.mutate(
      { token: this.#token, callbackURL },
      {
        onError: (error) => {
          if (startFailureOf(error) === "failed") captureException(error);
        },
      },
    );
  };

  join = () => {
    this.#claim.mutate(this.#token, {
      onError: (error) => {
        if (claimFailureOf(error).kind === "failed") captureException(error);
      },
    });
  };

  enterWorkspace = (organizationId: string) => {
    this.#enter.mutate(organizationId);
  };

  claimThenEnter = (organizationId: string) => {
    this.#claim.mutate(this.#token, {
      onError: (error) => {
        captureException(error);
        this.#enter.mutate(organizationId);
      },
    });
  };

  retry = () => {
    if (this.#info.isError) void this.#info.refetch();
    if (this.#preview.isError) void this.#preview.refetch();
  };

  switchAccount = () => {
    this.#logout.mutate();
  };
}
