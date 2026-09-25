<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { createAuthQuery } from "$lib/components/authQuery";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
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
  <SettingPartContainer title={m.settings_workspace_domain_hidden_offer_title()}>
    <p class="text-sm text-muted-foreground">
      {m.settings_workspace_domain_hidden_offer_description({ workspaceName: hidden.name })}
    </p>

    <Button
      variant="outline"
      size="sm"
      class="mt-3"
      disabled={clearMutation.isPending}
      onclick={() => clearMutation.mutate(undefined)}
    >
      {#if clearMutation.isPending}
        <LoaderCircle class="mr-2 size-4 animate-spin" />
      {/if}
      {m.settings_workspace_domain_hidden_offer_show_again()}
    </Button>
  </SettingPartContainer>
{/if}
