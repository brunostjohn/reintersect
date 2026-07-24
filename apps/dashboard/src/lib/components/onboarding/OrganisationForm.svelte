<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { cn, Form, ImageCropper, Input } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect, Option, Schema } from "effect";
  import { toast } from "svelte-sonner";
  import { effect as effectAdapter, effectClient } from "sveltekit-superforms/adapters";
  import { defaults, superForm } from "sveltekit-superforms/client";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { auth } from "$lib/authClient";
  import { BrandHeader } from "$lib/components";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { APIClient, eq } from "$lib/effect";
  import { BetterAuthClientError } from "$lib/effect/errors";
  import { useTitle } from "$lib/hooks";
  import { createLogoutMutation } from "$lib/logout";
  import { type OrganisationForm, OrganisationFormSchema } from "./organisationFormSchema";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    class?: string;
    renderInCard?: boolean;
    onDone?: () => void;
  }

  const { class: className, renderInCard = true, onDone = () => {}, ...props }: Props = $props();
  const qc = useQueryClient();
  const authQuery = createAuthQuery();
  const logoutMutation = createLogoutMutation();

  const createOrgMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["createOrg"],
      mutationFn: Effect.fnUntraced(function* ({ name, logo }: OrganisationForm) {
        const client = yield* APIClient;

        const payload = new FormData();
        if (name) payload.append("name", name);
        if (logo) payload.append("logo", logo);

        const [org] = yield* client.Workspaces.createWorkspace({
          payload,
          withResponse: true,
        });

        yield* Effect.tryPromise({
          try: async () =>
            await auth.organization.setActive({
              organizationId: org.id,
              fetchOptions: { throw: true },
            }),
          catch: (error) =>
            new BetterAuthClientError({
              message: "Failed to set active organization",
              cause: error,
            }),
        });

        return org;
      }),
      onError: (e) => {
        captureException(e);
        toast.error("Failed to create workspace");
      },
    }),
  );
  const form = superForm(defaults(effectAdapter(OrganisationFormSchema.pipe(Schema.mutable))), {
    SPA: true,
    validators: effectClient(OrganisationFormSchema.pipe(Schema.mutable)),
    onUpdate: async ({ form: { data }, result: { type } }) => {
      if (type !== "success") return;

      await createOrgMutation.mutateAsync({
        name: data.name,
        logo: data.logo,
      });

      await qc.invalidateQueries({ queryKey: ["authContext"] });
      await authQuery.refetch();
      window.localStorage.removeItem("reintersect::pendingInviteId");

      if (!renderInCard) {
        onDone();
        await goto(resolve("/"));
        return;
      }

      await goto(resolve("/onboarding/invite-team"));
    },
  });

  const { form: formData, enhance, delayed } = form;

  const handleCropped = async (url: string) => {
    const blob = await fetch(url).then((r) => r.blob());
    const file = new File([blob], "profile.png", { type: "image/png" });
    $formData.logo = file;
  };

  useTitle((titleStore) => {
    titleStore.title = "Your workspace's details | Reintersect";
  });
</script>

{#snippet formSnippet()}
  <form
    method="POST"
    autocomplete="off"
    use:enhance
    class={renderInCard ? "mx-auto my-auto w-full max-w-sm pb-24" : ""}
  >
    <fieldset class="m-0 flex min-w-0 flex-col border-0 p-0" disabled={logoutMutation.isPending}>
      {#if renderInCard}
        <BrandHeader class="mb-8" description="Let's get your workspace set up." />
      {/if}
      <div class="mb-4 flex flex-row items-center justify-start gap-4 align-middle">
        {#key createOrgMutation.isError}
          <ImageCropper.Root onCropped={handleCropped} disabled={$delayed}>
            <ImageCropper.UploadTrigger> <ImageCropper.Preview /> </ImageCropper.UploadTrigger>
            <ImageCropper.Dialog>
              <ImageCropper.Cropper />
              <ImageCropper.Controls>
                <ImageCropper.Crop />
                <ImageCropper.Cancel />
              </ImageCropper.Controls>
            </ImageCropper.Dialog>
          </ImageCropper.Root>
        {/key}
        <div>
          <p class="text-sm font-medium">Your workspace's profile picture</p>
          <small class="m-0 p-0 text-xs leading-none text-muted-foreground">
            It'll help your team recognise your workspace.
          </small>
        </div>
      </div>

      <Form.Field {form} name="name" class="mb-2">
        <Form.Control>
          {#snippet children(_inputControl)}
            <Form.Label>Your workspace's name</Form.Label>
            <Input
              {..._inputControl.props}
              bind:value={$formData.name}
              disabled={$delayed || createOrgMutation.isPending}
              autocomplete="off"
            />
          {/snippet}
        </Form.Control>
        <Form.FieldErrors class="dark:text-red-600" />
      </Form.Field>

      <Form.Button
        class="mt-4 w-full bg-brand-600 text-white hover:bg-brand-700"
        disabled={$delayed || createOrgMutation.isPending || !$formData.name?.trim()}
        type="submit"
      >
        {#if $delayed || createOrgMutation.isPending}
          <LoaderCircle class="size-4 animate-spin" />
          Please wait...
        {:else}
          Continue
        {/if}
      </Form.Button>

      {#if renderInCard}
        <div class="flex flex-row items-center justify-center gap-2 text-sm text-muted-foreground">
          <button
            type="button"
            class="m-2 flex flex-row items-center justify-center gap-2 rounded-md p-1 hover:bg-accent"
            onclick={() => logoutMutation.mutate()}
            disabled={logoutMutation.isPending}
          >
            {#if logoutMutation.isPending}
              <LoaderCircle class="size-4 animate-spin" />
              Signing out…
            {:else}
              <ArrowLeftIcon class="size-4" />
              not {authQuery.data?.user?.email}?
            {/if}
          </button>
        </div>
      {/if}

      <!-- <div
    class="after:border-border relative text-center text-sm after:absolute after:inset-0 after:top-1/2 after:z-0 after:flex after:items-center after:border-t"
  >
    <span class="bg-background text-muted-foreground relative z-10 px-2 uppercase"> Or </span>
  </div> -->
      <!-- <div class="grid gap-4 sm:grid-cols-2">
    <Button variant="outline" type="button" class="w-full">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
        <path
          d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"
          fill="currentColor"
        />
      </svg>
      Continue with Apple
    </Button>
    <Button variant="outline" type="button" class="w-full">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
        <path
          d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"
          fill="currentColor"
        />
      </svg>
      Continue with Google
    </Button>
  </div> -->
    </fieldset>
  </form>
{/snippet}

{#if renderInCard}
  {@render formSnippet()}
{:else}
  <div {...props} class={cn("flex flex-col gap-6", className)}>
    {@render formSnippet()}
    <!-- <div
    class="text-muted-foreground *:[a]:hover:text-primary *:[a]:underline *:[a]:underline-offset-4 text-balance text-center text-xs"
  >
    By clicking continue, you agree to our <a href="##">Terms of Service</a>
    and <a href="##">Privacy Policy</a>.
  </div> -->
  </div>
{/if}
