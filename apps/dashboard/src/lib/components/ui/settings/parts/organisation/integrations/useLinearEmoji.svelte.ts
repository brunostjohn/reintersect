import { m } from "@reintersect/copy/messages";
import { queries } from "@reintersect/zero";
import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { toast } from "svelte-sonner";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroQuery } from "$lib/components/zero";
import { eq, IntegrationsRPCClient } from "$lib/effect";
import { isIntegrationLive, linearEmojiProvisioned } from "./workspaceIntegrationStatus";

export type LinearEmojiStatus = "loading" | "present" | "missing" | "failed";

const LINEAR_EMOJI_FAILED_LINE = m.settings_workspace_linear_emoji_add_failed();

const EMOJI_STALE_TIME_MS = 5 * 60 * 1000;

export const linearEmojiQueryKey = (orgId: string) => ["integrations", "linear", "emoji", orgId];

class LinearEmojiStore {
  readonly #auth = useAuthContext();
  readonly #queryClient = useQueryClient();
  readonly #integrationsQuery = useZeroQuery(() => queries.integrations.workspaceIntegrations({}));

  readonly #row = $derived(
    (this.#integrationsQuery.current ?? []).find(({ provider }) => provider === "Linear") ?? null,
  );
  readonly #live = $derived(isIntegrationLive(this.#row));
  readonly #provisionedBefore = $derived(linearEmojiProvisioned(this.#row?.metadata));
  readonly #queryKey = $derived(linearEmojiQueryKey(this.#auth.orgId));

  readonly #emojiQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: this.#queryKey,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* IntegrationsRPCClient;

        return yield* client.ReadWorkspaceLinearEmoji();
      }),
      enabled: this.#live,
      staleTime: EMOJI_STALE_TIME_MS,
    }),
  );
  readonly #provisionMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["provisionWorkspaceLinearEmoji"],
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* IntegrationsRPCClient;

        return yield* client.ProvisionWorkspaceLinearEmoji();
      }),
      onSuccess: ({ present }: { readonly present: boolean }) => {
        this.#queryClient.setQueryData(this.#queryKey, { present });

        if (!present) toast.error(LINEAR_EMOJI_FAILED_LINE);
      },
      onError: () => {
        toast.error(LINEAR_EMOJI_FAILED_LINE);
      },
    }),
  );

  readonly #status = $derived.by((): LinearEmojiStatus => {
    if (!this.#live || this.#emojiQuery.isPending) return "loading";
    if (this.#emojiQuery.isError) return "failed";

    return this.#emojiQuery.data?.present === true ? "present" : "missing";
  });

  get status() {
    return this.#status;
  }

  get provisionedBefore() {
    return this.#provisionedBefore;
  }

  get provisioning() {
    return this.#provisionMutation.isPending;
  }

  provision = () => {
    this.#provisionMutation.mutate(undefined);
  };
}

export const useLinearEmoji = () => new LinearEmojiStore();
