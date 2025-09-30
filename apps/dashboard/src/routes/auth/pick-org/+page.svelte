<script lang="ts">
  import { auth } from "$lib/authClient";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  // eslint-disable-next-line import-x/no-duplicates
  import { fromStore } from "svelte/store";
  import { captureException } from "@sentry/sveltekit";
  import { resolve } from "$app/paths";
  import { LogoOnly } from "$lib/components";
  import { Avatar, Separator } from "@reintersect/ui";
  import { ChevronRight } from "@reintersect/ui/icons";
  import { goto } from "$app/navigation";
  // eslint-disable-next-line import-x/no-duplicates
  import { onMount } from "svelte";

  const orgsQuery__store = createQuery({
    queryKey: ["orgs"],
    queryFn: async () => {
      const { data, error } = await auth.organization.list();
      if (error) {
        captureException(new Error("Failed to get organizations", { cause: error }));
        throw new Error("Failed to get organizations");
      }
      return data;
    },
  });

  const pickOrgMutation__store = createMutation({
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
  });

  const orgsQuery = fromStore(orgsQuery__store);
  const pickOrgMutation = fromStore(pickOrgMutation__store);

  onMount(() => {
    orgsQuery.current.refetch().then(() => {
      if (orgsQuery.current?.data?.length === 1) {
        pickOrgMutation.current.mutate(orgsQuery.current?.data[0].id);
      }

      if (orgsQuery.current?.data?.length === 0) {
        goto(resolve("/onboarding"));
      }
    });
  });
</script>

<div class="flex flex-col gap-6">
  <div class="flex flex-col gap-6">
    <div class="flex flex-col items-center gap-2">
      <a href={resolve("/")} class="flex flex-col items-center gap-2 font-medium">
        <div class="flex items-center justify-center rounded-md">
          <LogoOnly class="h-10 w-fit" />
        </div>
        <span class="sr-only">Reintersect</span>
      </a>
      <h1 class="text-xl font-bold">Reintersect</h1>
      <div class="text-center text-sm">Please pick an organisation to continue.</div>
    </div>
    <div class="flex flex-col gap-4">
      {#if orgsQuery.current?.data}
        {#each orgsQuery.current?.data as org, i (org.id)}
          <button
            onclick={() => pickOrgMutation.current.mutate(org.id)}
            class="group flex items-center gap-4"
          >
            <Avatar.Root class="size-8 rounded-md">
              <Avatar.Image src={org.logo} alt={org.name} />
              <Avatar.Fallback class="size-8 rounded-md text-xs">
                {org.name.slice(0, 2).toUpperCase()}
              </Avatar.Fallback>
            </Avatar.Root>
            <p class="group-hover:text-primary text-muted-foreground transition-all">
              {org.name}
            </p>
            <ChevronRight
              class="group-hover:text-primary text-muted-foreground ml-auto size-4 transition-all"
            />
          </button>
          {@const isLast = i === orgsQuery.current?.data?.length - 1}
          {#if !isLast}
            <div
              aria-hidden="true"
              class="align-center pointer-events-none flex w-full max-w-full items-center justify-center overflow-hidden px-8"
            >
              <Separator />
            </div>
          {/if}
        {/each}
      {/if}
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
              <Form.FieldErrors class="dark:text-red-600" />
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
