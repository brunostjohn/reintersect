<script lang="ts">
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Telescope from "@lucide/svelte/icons/telescope";
  import { m } from "@reintersect/copy/messages";
  import { Button, Card, Tabs } from "@reintersect/ui";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { platform } from "@todesktop/client-core";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { auth } from "$lib/authClient";
  import { LogoOnly } from "$lib/components";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { LightPillar } from "$lib/components/ui/settings/billing/planCards/lightPillar";
  import { useIsDesktop } from "$lib/hooks";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    cancelPath: string;
    successPath: string;
    intro: string;
    showWorkspaceSwitch?: boolean;
  }

  interface OrganizationSummary {
    id: string;
    logo?: string | null;
    imageTransformedAt?: Date | null;
    name: string;
  }

  const { cancelPath, successPath, intro, showWorkspaceSwitch = false }: Props = $props();

  // In the desktop app Stripe Checkout must open in the system browser —
  // paying inside a frameless webview loses password-manager/Apple Pay
  // affordances and strands the window if the user bails.
  const isDesktop = useIsDesktop();

  let value = $state("annual");
  const annual = $derived(value === "annual");

  const authQuery = createAuthQuery();
  const activeOrgId = $derived(authQuery.data?.member?.organizationId);

  const orgs = createQuery(() => ({
    queryKey: ["orgs"],
    queryFn: async () => {
      const { data, error } = await auth.organization.list();
      if (error) {
        captureException(error);
        return null;
      }
      return data;
    },
  }));

  const activeOrg = $derived(orgs.data?.find((org: OrganizationSummary) => org.id === activeOrgId));

  const handleSubscribe = async () => {
    const { data, error: orgError } = await auth.organization.getActiveMember();
    if (orgError) {
      captureException(orgError);
      toast.error(m.billing_signup_active_org_failed());
      return;
    }

    const orgId = data?.organizationId;

    const { data: checkout, error } = await auth.subscription.upgrade({
      plan: "cartographer",
      referenceId: orgId,
      customerType: "organization",
      annual,
      successUrl: `${window.location.origin}${successPath}`,
      cancelUrl: `${window.location.origin}${cancelPath}`,
      disableRedirect: isDesktop.current,
    });

    if (error) {
      captureException(error);
      toast.error(m.billing_signup_subscribe_failed());
      return;
    }

    if (isDesktop.current && checkout?.url) {
      await platform.os.openURL(checkout.url);
      toast.info(m.billing_signup_finish_checkout_in_browser());
    }
  };

  const mutation = createMutation(() => ({
    mutationFn: async () => await handleSubscribe(),
  }));

  const handleUseDifferentWorkspace = async () => {
    const { error } = await auth.organization.setActive({ organizationId: null });
    if (error) {
      captureException(error);
      toast.error(m.billing_signup_switch_workspace_failed());
    }

    goto(resolve("/auth/pick-org"));
  };
</script>

{#snippet cartographerCard()}
  <Card.Root
    class="dark relative mt-2 overflow-hidden light:border-0 light:shadow-lg light:ring-1 light:ring-black/10"
  >
    <LightPillar pillarRotation={50} topColor="#9068F7" bottomColor="#9068F7" />
    <Card.Header>
      <Card.Title class="flex items-center gap-2">
        <Telescope />{m.billing_plan_cartographer_title()}
      </Card.Title>
      <Card.Description class="max-w-[70%]">
        {m.billing_plan_cartographer_description()}
      </Card.Description>
    </Card.Header>
    <Card.Content>
      <p>
        <sup class="text-2xl font-semibold">$</sup
        ><span class="text-5xl font-bold">{annual ? 100 : 10}</span
        ><span class="text-sm">{m.billing_plan_per_seat()}</span>
      </p>
    </Card.Content>
  </Card.Root>
{/snippet}

<div class="flex flex-col gap-6">
  <div class="flex flex-col gap-6">
    <div class="mx-auto flex max-w-sm flex-col items-center gap-2">
      <div class="flex items-center justify-center rounded-md"><LogoOnly class="h-10 w-fit" /></div>
      <!-- i18n-ignore: product name -->
      <span class="sr-only">Reintersect</span>
      <!-- i18n-ignore: product name -->
      <h1 class="text-xl font-bold">Reintersect</h1>

      {#if activeOrg}
        <div class="flex items-center gap-2 pb-4 pt-2">
          <OrgAvatarWrapper
            src={wrapApollo(activeOrg.logo)}
            srcset={buildAvatarSrcset({
              image: activeOrg.logo,
              imageTransformedAt: activeOrg.imageTransformedAt,
            })}
            sizes="32px"
            name={activeOrg.name}
            orgId={activeOrg.id}
            class="size-8"
            fallbackClass="text-xs"
          />
          <p class="text-muted-foreground transition-all group-hover:text-primary">
            {activeOrg.name}
          </p>
        </div>
      {/if}

      <div class="text-center text-sm">
        {intro}
      </div>
    </div>
    <Tabs.Root bind:value class="mx-auto flex max-w-xl flex-col gap-0">
      <Tabs.List class="mx-auto justify-center">
        <Tabs.Trigger value="monthly">{m.billing_signup_billed_monthly_tab()}</Tabs.Trigger>
        <Tabs.Trigger value="annual">{m.billing_signup_billed_annually_tab()}</Tabs.Trigger>
      </Tabs.List>
      {@render cartographerCard()}
    </Tabs.Root>

    <div class="flex flex-col gap-0">
      <div class="grid gap-3"></div>
      <Button
        type="submit"
        class="mx-auto mt-2 w-full max-w-sm bg-brand-700 text-white hover:bg-brand-600"
        onclick={() => mutation.mutate()}
        disabled={mutation.isPending}
      >
        {#if mutation.isPending}
          {m.common_status_working_on_it()} <LoaderCircle class="animate-spin" />
        {:else}
          {m.common_actions_continue()}
        {/if}
      </Button>
      {#if showWorkspaceSwitch}
        <button
          type="button"
          class="mx-auto mt-8 flex w-fit max-w-sm items-center gap-2 text-center text-sm text-muted-foreground transition-colors hover:text-primary"
          onclick={() => handleUseDifferentWorkspace()}
        >
          <ArrowLeftIcon class="size-4" />
          {m.billing_signup_switch_workspace()}
        </button>
      {/if}
    </div>
  </div>
</div>
