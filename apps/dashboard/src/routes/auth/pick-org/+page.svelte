<script lang="ts">
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { Separator } from "@reintersect/ui";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { auth } from "$lib/authClient";
  import { BrandHeader } from "$lib/components";
  import { clearPendingConnectInvite } from "$lib/components/auth/connectInvite";
  import { createLogoutMutation } from "$lib/logout";
  import { wrapApollo } from "$lib/utils";

  const logoutMutation = createLogoutMutation();
  const orgsQuery = createQuery(() => ({
    queryKey: ["orgs"],
    queryFn: async () => {
      const { data, error } = await auth.organization.list();
      if (error) {
        captureException(new Error("Failed to get organizations", { cause: error }));
        throw new Error("Failed to get organizations");
      }
      return data;
    },
  }));

  const pickOrgMutation = createMutation(() => ({
    mutationKey: ["pickOrg"],
    mutationFn: async (organizationId: string) => {
      const { error } = await auth.organization.setActive({ organizationId });
      if (error) {
        captureException(new Error("Failed to set active organization", { cause: error }));
        throw new Error("Failed to set active organization");
      }
    },
    onSuccess: async () => {
      await goto(resolve("/"));
    },
  }));

  onMount(() => {
    clearPendingConnectInvite();
    orgsQuery.refetch().then(() => {
      // if (orgsQuery.data?.length === 1) {
      //   pickOrgMutation.mutate(orgsQuery.data[0].id);
      // }

      if (orgsQuery.data?.length === 0) {
        goto(resolve("/onboarding"));
      }
    });
  });
</script>

<div class="flex flex-col gap-6">
  <div class="flex flex-col gap-6">
    <BrandHeader description={m.auth_pick_org_description()} />
    <div class="flex flex-col gap-4">
      {#if orgsQuery.data}
        {#each orgsQuery.data as org, i (org.id)}
          <button
            type="button"
            onclick={() => pickOrgMutation.mutate(org.id)}
            class="group flex items-center gap-4"
          >
            <OrgAvatarWrapper
              src={wrapApollo(org.logo)}
              srcset={buildAvatarSrcset({
                image: org.logo,
                imageTransformedAt: org.imageTransformedAt,
              })}
              sizes="32px"
              name={org.name}
              orgId={org.id}
              class="size-8"
              fallbackClass="text-xs"
            />
            <p class="text-muted-foreground transition-all group-hover:text-primary">{org.name}</p>
            <ChevronRight
              class="ml-auto size-4 text-muted-foreground transition-all group-hover:text-primary"
            />
          </button>
          {@const isLast = i === orgsQuery.data?.length - 1}
          {#if !isLast}
            <div
              aria-hidden="true"
              class="align-center pointer-events-none flex w-full max-w-full items-center justify-center overflow-hidden px-8"
            >
              <Separator />
            </div>
          {/if}
        {/each}
      {:else if orgsQuery.error}
        <div class="text-center text-sm text-destructive">{m.auth_pick_org_load_failed()}</div>
      {/if}

      <div class="pt-4 text-center text-sm text-muted-foreground">
        <p>
          {m.auth_pick_org_help()}
        </p>
      </div>

      <button
        type="button"
        class="mx-auto mt-4 flex w-fit max-w-sm items-center gap-2 text-center text-sm text-muted-foreground transition-colors hover:text-primary"
        onclick={() => logoutMutation.mutate()}
        disabled={logoutMutation.isPending}
      >
        <ArrowLeftIcon class="size-4" />
        {#if logoutMutation.isPending}
          {m.common_status_signing_out()}
        {:else}
          {m.auth_sign_out()}
        {/if}
      </button>

      <!-- <div class="grid gap-3">
            <Form.Field {form} name="otp">
              <Form.Control>
                {#snippet children({ props })}
                  <Label for="otp-{id}" class="sr-only">One Time Passcode</Label>
                  <InputOTP.Root
                    {...props}
                    maxlength={6}
                    class="w-full"
                    onComplete={() => submit()}
                    id="otp-{id}"
                    bind:value={$formData.otp}
                  >
                    {#snippet children({ cells })}
                      <InputOTP.Group class="w-full">
                        {#each cells.slice(0, 3) as cell, i (i)}
                          <InputOTP.Slot {cell} class="w-full" />
                        {/each}
                      </InputOTP.Group>
                      <InputOTP.Separator />
                      <InputOTP.Group class="w-full">
                        {#each cells.slice(3, 6) as cell, i (i)}
                          <InputOTP.Slot {cell} class="w-full" />
                        {/each}
                      </InputOTP.Group>
                    {/snippet}
                  </InputOTP.Root>
                {/snippet}
              </Form.Control>
              <Form.FieldErrors />
            </Form.Field>
          </div>
          <Button
            type="submit"
            class="hover:bg-brand-600 bg-brand-700 w-full text-white"
            disabled={$delayed}
          >
            {#if $delayed}
              <LoaderCircle class="animate-spin" /> Working on it...
            {:else}
              Sign in
            {/if}
          </Button> -->
    </div>
  </div>
  <!-- <div
      class="text-muted-foreground *:[a]:hover:text-primary *:[a]:underline *:[a]:underline-offset-4 text-balance text-center text-xs"
    >
      By clicking continue, you agree to our <a href="##">Terms of Service</a>
      and <a href="##">Privacy Policy</a>.
    </div> -->
</div>
