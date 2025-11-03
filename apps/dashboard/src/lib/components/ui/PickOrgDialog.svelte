<script lang="ts">
  import { Avatar, Dialog, Separator } from "@reintersect/ui";
  import { ChevronRight, LoaderCircle } from "@reintersect/ui/icons";
  import { captureException } from "@sentry/sveltekit";
  import { toast } from "svelte-sonner";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { edenRaw } from "$lib/backendClient";
  import { createQuery } from "@tanstack/svelte-query";
  import { useAuthContext } from "..";
  import { auth } from "$lib/authClient";

  interface Props {
    open?: boolean;
  }

  const authContext = useAuthContext();
  const orgs = createQuery(() => ({
    queryKey: ["orgs", authContext.memberId],
    queryFn: async () => {
      const { data, error } = await edenRaw.organisations.get();
      if (error) {
        captureException(error);
        throw new Error("Failed to get organisations", { cause: error });
      }
      return data;
    },
    enabled: !!authContext.memberId,
  }));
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
  <Dialog.Content
    escapeKeydownBehavior="ignore"
    interactOutsideBehavior="ignore"
    renderCloseButton={false}
  >
    <Dialog.Header class="mb-2">
      <Dialog.Title>Pick an organisation</Dialog.Title>
    </Dialog.Header>
    <div class="flex flex-col gap-2">
      {#if orgs.data}
        {#each orgs.data?.filter?.((org) => org?.id) as org, i (org.id)}
          <button
            class="flex items-center gap-2"
            onclick={() => setActive(org.id)}
            disabled={settingActive}
          >
            <Avatar.Root class="size-6 rounded-md">
              <Avatar.Image src={org.logoUrl} alt={org.name} />
              <Avatar.Fallback class="size-6 rounded-md text-xs">
                {org.name.slice(0, 2).toUpperCase()}
              </Avatar.Fallback>
            </Avatar.Root>
            <p class="font-medium">{org.name}</p>
            {#if settingActive}
              <LoaderCircle class="ml-auto size-4 animate-spin" />
            {:else}
              <ChevronRight class="ml-auto size-4" />
            {/if}
          </button>
          {#if i < orgs.data.length - 1}
            <div class="px-8">
              <Separator class="my-1" />
            </div>
          {/if}
        {/each}
      {/if}
    </div>
  </Dialog.Content>
</Dialog.Root>
