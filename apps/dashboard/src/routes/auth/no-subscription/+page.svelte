<script lang="ts">
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Telescope from "@lucide/svelte/icons/telescope";
  import { Avatar, Button, Card, Tabs } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { auth, handleSignOut } from "$lib/authClient";
  import { LogoOnly } from "$lib/components";
  import { LightPillar } from "$lib/components/ui/settings/billing/planCards/lightPillar";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { useTitle } from "$lib/hooks";
  import { useZero } from "$lib/components/zero";

  let value = $state("annual");
  const annual = $derived(value === "annual");
  const qc = useQueryClient();
  const z = useZero();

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

  const activeOrg = $derived(orgs.data?.find((org) => org.id === activeOrgId));
  const handleSubscribe = async () => {
    const { data, error: orgError } = await auth.organization.getActiveMember();
    if (orgError) {
      captureException(orgError);
      toast.error("Failed to get active organization. Please try again.");
      return;
    }

    const orgId = data?.organizationId;

    const { error } = await auth.subscription.upgrade({
      plan: "cartographer",
      referenceId: orgId,
      customerType: "organization",
      seats: 1,
      annual,
      successUrl: `${window.location.origin}/?subscribed=true`,
      cancelUrl: `${window.location.origin}/auth/no-subscription`,
    });

    if (error) {
      captureException(error);
      toast.error("Failed to subscribe. Please try again.");
    }
  };

  const mutation = createMutation(() => ({
    mutationFn: async () => await handleSubscribe(),
  }));

  useTitle((ts) => {
    ts.title = "Plan | Reintersect";
  });

  const handleUseDifferentWorkspace = async () => {
    const { error } = await auth.organization.setActive({ organizationId: null });
    if (error) {
      captureException(error);
      toast.error("Failed to use different workspace. Please try again.");
    }

    goto(resolve("/auth/pick-org"));
  };

  const signOut = async () => {
    await handleSignOut(qc, z);
  };
</script>

{#snippet cartographerCard()}
  <Card.Root class="relative mt-2 overflow-hidden">
    <LightPillar pillarRotation={50} topColor="#9068F7" bottomColor="#9068F7" />
    <Card.Header>
      <Card.Title class="flex items-center gap-2"> <Telescope />Cartographer </Card.Title>
      <Card.Description class="max-w-[70%]">
        Everything. Unlimited. At the rate reserved for those who arrived first. The Cartographer
        programme is how we build the next decade of human potential - together.
      </Card.Description>
    </Card.Header>
    <Card.Content>
      <p>
        <sup class="text-2xl font-semibold">$</sup
        ><span class="text-5xl font-bold">{annual ? 100 : 10}</span
        ><span class="text-sm">/seat</span>
      </p>
    </Card.Content>
  </Card.Root>
{/snippet}

<div class="flex flex-col gap-6">
  <div class="flex flex-col gap-6">
    <div class="mx-auto flex max-w-sm flex-col items-center gap-2">
      <a href={resolve("/")} class="flex flex-col items-center gap-2 font-medium">
        <div class="flex items-center justify-center rounded-md">
          <LogoOnly class="h-10 w-fit" />
        </div>
        <span class="sr-only">Reintersect</span>
      </a>
      <h1 class="text-xl font-bold">Reintersect</h1>

      {#if activeOrg}
        <div class="flex items-center gap-2 pb-4 pt-2">
          <Avatar.Root class="size-8 rounded-md">
            <Avatar.Image src={activeOrg.logo} alt={activeOrg.name} />
            <Avatar.Fallback class="size-8 rounded-md text-xs">
              {activeOrg.name.slice(0, 2).toUpperCase()}
            </Avatar.Fallback>
          </Avatar.Root>
          <p class="text-muted-foreground transition-all group-hover:text-primary">
            {activeOrg.name}
          </p>
        </div>
      {/if}

      <div class="text-center text-sm">
        You don't have an active subscription. To get you started, let's pick a plan.
      </div>
    </div>
    <Tabs.Root bind:value class="mx-auto flex max-w-xl flex-col gap-0">
      <Tabs.List class="mx-auto justify-center">
        <Tabs.Trigger value="monthly">Billed Monthly</Tabs.Trigger>
        <Tabs.Trigger value="annual">Billed Annually</Tabs.Trigger>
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
          Working on it... <LoaderCircle class="animate-spin" />
        {:else}
          Continue
        {/if}
      </Button>
      <button
        type="button"
        class="mx-auto mt-8 flex w-fit max-w-sm items-center gap-2 text-center text-sm text-muted-foreground transition-colors hover:text-primary"
        onclick={() => handleUseDifferentWorkspace()}
      >
        <ArrowLeftIcon class="size-4" />
        Use different workspace or sign out
      </button>
    </div>
  </div>
  <!-- <div
    class="text-muted-foreground *:[a]:hover:text-primary *:[a]:underline *:[a]:underline-offset-4 text-balance text-center text-xs"
  >
    By clicking continue, you agree to our <a href="##">Terms of Service</a>
    and <a href="##">Privacy Policy</a>.
  </div> -->
</div>
