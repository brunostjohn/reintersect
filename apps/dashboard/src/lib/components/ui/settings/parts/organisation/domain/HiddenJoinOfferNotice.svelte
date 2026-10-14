<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { DomainJoinRPCClient, eq } from "$lib/effect";

  const authQuery = createAuthQuery();
  const queryClient = useQueryClient();

  const hidden = $derived(authQuery.data?.dismissedDomainJoinOffer ?? null);

  const clearMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["restoreDomainJoinOffer", hidden?.organizationId],
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* DomainJoinRPCClient;

        const organizationId = hidden?.organizationId;
        if (!organizationId) return;

        return yield* client.RestoreDomainJoinOffer({ organizationId });
      }),
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: ["authContext"] });
        await queryClient.refetchQueries({ queryKey: ["authContext"] });
      },
      onError: () => toast.error(m.settings_workspace_domain_hidden_offer_restore_failed()),
    }),
  );
</script>

{#if hidden}
  <section class="mt-10" aria-labelledby="hidden-join-offer-heading">
    <div
      class="flex items-center gap-4 rounded-xl border border-muted-foreground/20 px-4 py-4 sm:px-5"
    >
      <div class="min-w-0 flex-1">
        <p id="hidden-join-offer-heading" class="text-sm font-medium">
          {m.settings_workspace_domain_hidden_offer_title()}
        </p>
        <p class="mt-px text-pretty text-[13px] text-muted-foreground">
          {m.settings_workspace_domain_hidden_offer_description({ workspaceName: hidden.name })}
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        class="h-8 shrink-0 text-[13px]"
        disabled={clearMutation.isPending}
        onclick={() => clearMutation.mutate(undefined)}
      >
        {#if clearMutation.isPending}
          <LoaderCircle class="size-3.5 animate-spin" />
        {/if}
        {m.settings_workspace_domain_hidden_offer_show_again()}
      </Button>
    </div>
  </section>
{/if}
