<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import SquareArrowOutUpRight from "@lucide/svelte/icons/square-arrow-out-up-right";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { auth } from "$lib/authClient";
  import { useAuthContext } from "$lib/components/authGuard/context";

  const ctx = useAuthContext();

  const goToStripeMutation = createMutation(() => ({
    mutationFn: async () => {
      const { url } = await auth.subscription.billingPortal({
        locale: "en",
        referenceId: ctx.orgId,
        customerType: "organization",
        returnUrl: `${window.location.origin}/settings/workspace/billing`,
        disableRedirect: true,
        fetchOptions: {
          throw: true,
        },
      });

      return url;
    },
  }));

  const handleGoToStripe = async () => {
    const url = await goToStripeMutation.mutateAsync();
    window.open(url, "_blank");
  };
</script>

<div class="flex flex-col gap-3">
  <p
    class="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 data-[fs-error]:text-destructive"
  >
    {m.billing_manage_description()}
  </p>

  <Button
    variant="secondary"
    class="w-fit"
    onclick={() => handleGoToStripe()}
    disabled={goToStripeMutation.isPending}
  >
    {#if goToStripeMutation.isPending}
      {m.billing_manage_go_to_stripe()} <LoaderCircle class="animate-spin" />
    {:else}
      {m.billing_manage_go_to_stripe()} <SquareArrowOutUpRight />
    {/if}
  </Button>
</div>
