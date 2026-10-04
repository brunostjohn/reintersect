<script lang="ts">
  import type { DomainJoinOffer } from "$lib/components/authGuard/types";
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { auth } from "$lib/authClient";
  import { BrandHeader } from "$lib/components";
  import { DomainJoinRPCClient, eq } from "$lib/effect";
  import { BetterAuthClientError } from "$lib/effect/errors";
  import { createLogoutMutation } from "$lib/logout";
  import { wrapApollo } from "$lib/utils";
  import { snoozeJoinOffer } from "./joinOfferSnooze";

  interface Props {
    offer: DomainJoinOffer;
    email: string;
  }

  const { offer, email }: Props = $props();

  const qc = useQueryClient();
  const logoutMutation = createLogoutMutation();

  const refreshAuthContext = async () => {
    await qc.invalidateQueries({ queryKey: ["authContext"] });
    await qc.refetchQueries({ queryKey: ["authContext"] });
  };

  const handleFailure = (message: string) => (error: unknown) => {
    captureException(error);
    toast.error(message);
  };

  const handleJoinFailure = handleFailure(m.onboarding_join_failed());
  const handleDismissFailure = handleFailure(m.onboarding_join_offer_dismiss_failed());

  const acceptMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["acceptDomainJoinOffer", offer.organizationId],
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* DomainJoinRPCClient;

        const accepted = yield* client.AcceptDomainJoinOffer({
          organizationId: offer.organizationId,
        });

        yield* Effect.tryPromise({
          try: async () =>
            await auth.organization.setActive({
              organizationId: accepted.organizationId,
              fetchOptions: { throw: true },
            }),
          catch: (error) =>
            new BetterAuthClientError({
              message: "Failed to set active organization",
              cause: error,
            }),
        });

        return accepted;
      }),
      onSuccess: async () => {
        await refreshAuthContext();
        analytics.capture("domain_join_offer_accepted", {
          target_workspace_id: offer.organizationId,
        });

        await goto(resolve("/onboarding/plan"));
      },
      onError: handleJoinFailure,
    }),
  );
  const dismissMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["dismissDomainJoinOffer", offer.organizationId],
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* DomainJoinRPCClient;

        return yield* client.DismissDomainJoinOffer({ organizationId: offer.organizationId });
      }),
      onSuccess: async () => {
        await refreshAuthContext();

        await goto(resolve("/"));
      },
      onError: handleDismissFailure,
    }),
  );

  const memberLine = $derived(m.auth_workspace_member_count({ count: offer.memberCount }));
  const busy = $derived(
    acceptMutation.isPending || dismissMutation.isPending || logoutMutation.isPending,
  );

  const notNow = async () => {
    snoozeJoinOffer(offer.organizationId);
    analytics.capture("domain_join_offer_snoozed", { target_workspace_id: offer.organizationId });

    await goto(resolve("/"));
  };

  onMount(() => {
    analytics.capture("domain_join_offer_shown", { target_workspace_id: offer.organizationId });
  });
</script>

<div class="align-center flex min-h-full w-full flex-row justify-center gap-4">
  <div class="my-auto flex w-full max-w-sm flex-col gap-6 pb-24">
    <div class="flex flex-col items-center gap-6 text-center">
      <BrandHeader
        description={m.onboarding_join_offer_description({ workspaceName: offer.name })}
      />

      <div class="mx-auto flex w-fit items-center gap-2" data-testid="joinOfferOrg">
        <OrgAvatarWrapper
          src={wrapApollo(offer.logo)}
          srcset={buildAvatarSrcset({
            image: offer.logo,
            imageTransformedAt: offer.imageTransformedAt,
          })}
          sizes="48px"
          name={offer.name}
          orgId={offer.organizationId}
          class="size-12"
        />
        <span class="text-sm text-muted-foreground">{offer.name}</span>
      </div>

      <div class="flex flex-col gap-2">
        <p class="text-sm">
          {m.onboarding_join_offer_domain_notice({ workspaceName: offer.name, email })}
        </p>
        <p class="text-sm text-muted-foreground">{memberLine}</p>
      </div>

      <div class="flex w-full flex-col gap-3">
        <Button
          class="w-full bg-brand-600 text-white transition-colors hover:bg-brand-700"
          onclick={() => acceptMutation.mutate(undefined)}
          disabled={busy}
        >
          {#if acceptMutation.isPending}
            <LoaderCircle class="size-4 animate-spin" />
            {m.onboarding_join_offer_joining()}
          {:else}
            {m.onboarding_join_offer_join({ workspaceName: offer.name })}
          {/if}
        </Button>

        <Button variant="ghost" class="w-full" onclick={notNow} disabled={busy}
          >{m.common_actions_not_now()}</Button
        >

        <div class="flex flex-row items-center justify-center gap-2 text-sm text-muted-foreground">
          <button
            type="button"
            class="m-2 flex flex-row items-center justify-center gap-2 rounded-md p-1 hover:bg-accent"
            onclick={() => dismissMutation.mutate(undefined)}
            disabled={busy}
          >
            {#if dismissMutation.isPending}
              <LoaderCircle class="size-4 animate-spin" />
              {m.common_status_saving()}
            {:else}
              {m.onboarding_join_offer_dont_ask_again()}
            {/if}
          </button>
        </div>

        <div class="flex flex-row items-center justify-center gap-2 text-sm text-muted-foreground">
          <button
            type="button"
            class="m-2 flex flex-row items-center justify-center gap-2 rounded-md p-1 hover:bg-accent"
            onclick={() => logoutMutation.mutate()}
            disabled={busy}
          >
            {#if logoutMutation.isPending}
              <LoaderCircle class="size-4 animate-spin" />
              {m.common_status_signing_out()}
            {:else}
              <ArrowLeftIcon class="size-4" />
              {m.onboarding_use_different_account()}
            {/if}
          </button>
        </div>
      </div>
    </div>
  </div>
</div>
