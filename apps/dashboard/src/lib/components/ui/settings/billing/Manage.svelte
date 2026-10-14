<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import SquareArrowOutUpRight from "@lucide/svelte/icons/square-arrow-out-up-right";
  import Wallet from "@lucide/svelte/icons/wallet";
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

<div class="@container/portal overflow-hidden rounded-xl border border-muted-foreground/20">
  <div class="flex flex-col gap-3 px-4 py-4 @sm:px-5 @md/portal:flex-row @md/portal:items-center">
    <div class="flex min-w-0 flex-1 items-start gap-3.5">
      <Wallet
        class="mt-0.5 size-4 shrink-0 text-muted-foreground"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span class="min-w-0 flex-1">
        <span class="block text-sm font-medium">{m.billing_manage_title()}</span>
        <span class="mt-px block text-pretty text-[13px] text-muted-foreground">
          {m.billing_manage_description()}
        </span>
      </span>
    </div>
    <Button
      variant="outline"
      size="sm"
      class="ml-7.5 h-8 shrink-0 self-start text-[13px] @md/portal:ml-0 @md/portal:self-center"
      onclick={() => handleGoToStripe()}
      disabled={goToStripeMutation.isPending}
    >
      {m.billing_manage_go_to_stripe()}
      {#if goToStripeMutation.isPending}
        <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
      {:else}
        <SquareArrowOutUpRight class="size-3.5" aria-hidden="true" />
      {/if}
    </Button>
  </div>
</div>
