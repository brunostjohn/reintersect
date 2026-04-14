<script lang="ts">
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Dialog, Separator } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { auth } from "$lib/authClient";
  import OrgAvatarWrapper from "$lib/components/ui/OrgAvatarWrapper.svelte";
  import { eq, OrganisationRPCClient } from "$lib/effect";
  import { wrapApollo } from "$lib/utils";
  import { useAuthContext } from "..";

  interface Props {
    open?: boolean;
  }

  const authContext = useAuthContext();
  const orgs = createQuery(() =>
    eq.queryOptions({
      queryKey: ["orgs", authContext.memberId],
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* OrganisationRPCClient;

        return yield* client.GetOrganisations();
      }),
    }),
  );
  const qc = useQueryClient();

  let { open = $bindable(false) }: Props = $props();

  let settingActive = $state(false);

  const setActive = async (organizationId: string) => {
    settingActive = true;
    const { error } = await auth.organization.setActive({ organizationId });

    if (error) {
      captureException(error);
      toast.error("Failed to set active organisation");
      return;
    }

    await qc.invalidateQueries({ refetchType: "all" });
    window.location.reload();
    settingActive = false;
  };
</script>

<Dialog.Root {open}>
  <Dialog.Content escapeKeydownBehavior="ignore" interactOutsideBehavior="ignore" hideClose>
    <Dialog.Header class="mb-2"> <Dialog.Title>Pick an organisation</Dialog.Title> </Dialog.Header>
    <div class="flex flex-col gap-2">
      {#if orgs.data}
        {#each orgs.data?.filter?.((org) => org?.id) as org, i (org.id)}
          <button
            type="button"
            class="flex items-center gap-2"
            onclick={() => setActive(org.id)}
            disabled={settingActive}
          >
            <OrgAvatarWrapper
              src={wrapApollo(org.logoUrl)}
              name={org.name}
              orgId={org.id}
              class="size-6"
              fallbackClass="text-xs"
            />
            <p class="font-medium">{org.name}</p>
            {#if settingActive}
              <LoaderCircle class="ml-auto size-4 animate-spin" />
            {:else}
              <ChevronRight class="ml-auto size-4" />
            {/if}
          </button>
          {#if i < orgs.data.length - 1}
            <div class="px-8"><Separator class="my-1" /></div>
          {/if}
        {/each}
      {/if}
    </div>
  </Dialog.Content>
</Dialog.Root>
