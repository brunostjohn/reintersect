<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { cn, Form, ImageCropper, Input } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect, Option, Schema } from "effect";
  import { onMount } from "svelte";
  import { effect, effectClient } from "sveltekit-superforms/adapters";
  import { defaults, superForm } from "sveltekit-superforms/client";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { auth, handleSignOut } from "$lib/authClient";
  import { createAuthQuery } from "$lib/components/authQuery";
  import LogoOnly from "$lib/components/LogoOnly.svelte";
  import { type YouForm, YouFormSchema } from "$lib/components/onboarding/youFormSchema";
  import { useZero } from "$lib/components/zero";
  import { APIClient, eq, WorkspaceRPCClient } from "$lib/effect";
  import { useTitle } from "$lib/hooks";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    class?: string;
    firstName?: string;
    lastName?: string;
    profile?: string;
  }

  let {
    class: className,
    firstName = $bindable(""),
    lastName = $bindable(""),
    profile = $bindable(undefined),
    ...props
  }: Props = $props();

  const qc = useQueryClient();
  const z = useZero();
  const youMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["onboarding", "you"],
      mutationFn: Effect.fnUntraced(function* (data: YouForm) {
        const client = yield* APIClient;

        const payload = new FormData();

        if (data.firstName) payload.append("firstName", data.firstName);
        if (data.lastName) payload.append("lastName", data.lastName);
        if (Option.isSome(data.image)) payload.append("image", data.image.value);

        return yield* client.Onboarding.onboardingYou({ payload });
      }),
      onSuccess: async () => {
        await qc.invalidateQueries({ queryKey: ["authContext"] });
        await qc.refetchQueries({ queryKey: ["authContext"] });
      },
      onError: (e) => {
        captureException(e);
      },
    }),
  );

  const authQuery = createAuthQuery();

  const signOut = async () => {
    await handleSignOut(qc, z);
  };

  const getInviteMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["invite"],
      mutationFn: Effect.fnUntraced(function* (id: string) {
        const client = yield* WorkspaceRPCClient;

        return yield* client.WorkspaceGetInvite({ id });
      }),
      onError: (e) => {
        captureException(e);
      },
    }),
  );

  const bye = async (orgs?: unknown[] | null) => {
    if (orgs?.length) {
      await goto(resolve("/"));
      return;
    }

    await goto(resolve("/onboarding/workspace"));
  };

  const form = superForm(defaults(effect(YouFormSchema.pipe(Schema.mutable))), {
    SPA: true,
    validators: effectClient(YouFormSchema.pipe(Schema.mutable)),
    onUpdate: async ({ form: { data }, result: { type } }) => {
      if (type !== "success") return;

      await youMutation.mutateAsync({
        firstName: data.firstName,
        lastName: data.lastName,
        image: data.image,
      });

      await auth.updateUser({
        firstName: data.firstName,
        lastName: data.lastName,
      });

      const { data: orgs, error } = await auth.organization.list();
      if (error) {
        captureException(error);
        await bye(orgs);
      }

      const inviteId = window.localStorage.getItem("reintersect::pendingInviteId");

      if (!inviteId) {
        await bye(orgs);
        return;
      }

      try {
        const invitation = await getInviteMutation.mutateAsync(inviteId);

        if (invitation) {
          await goto(resolve("/onboarding/join-workspace"), {
            state: {
              inviteId,
            },
          });
          return;
        }
      } catch {
      } finally {
        await bye(orgs);
      }
    },
  });

  const { form: formData, enhance, delayed } = form;

  onMount(() =>
    formData.subscribe((data) => {
      ({ firstName, lastName } = data);
    }),
  );

  const handleCropped = async (url: string) => {
    profile = url;
    const blob = await fetch(url).then((r) => r.blob());
    const file = new File([blob], "profile.png", { type: "image/png" });
    $formData.image = Option.some(file);
  };

  useTitle((titleStore) => {
    titleStore.title = "Let's get started | Reintersect";
  });
</script>

<div {...props} class={cn("flex flex-col gap-6", className)}>
  <form method="POST" use:enhance class="mx-auto my-auto w-full max-w-sm pb-24">
    <div class="flex flex-col">
      <div class="mb-8 flex flex-col items-center gap-2">
        <a href={resolve("/")} class="flex flex-col items-center gap-2 font-medium">
          <div class="flex items-center justify-center rounded-md">
            <LogoOnly class="h-10 w-fit" />
          </div>
          <span class="sr-only">Reintersect</span>
        </a>
        <h1 class="text-xl font-bold">Reintersect</h1>
        <div class="text-center text-sm">
          We'd like to get to know you a bit better so we can make sure you have a great experience.
        </div>
      </div>
      <div class="mb-4 flex flex-row items-center justify-start gap-4 align-middle">
        {#key youMutation.isError}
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
          <p class="text-sm font-medium">Your profile picture</p>
          <small class="m-0 p-0 text-xs leading-none text-muted-foreground">
            It'll help your team recognise you.
          </small>
        </div>
      </div>

      <Form.Field {form} name="firstName" class="mb-2">
        <Form.Control>
          {#snippet children({ props })}
            <Form.Label class="data-[fs-error]:text-red-600">Your first name</Form.Label>
            <Input {...props} bind:value={$formData.firstName} disabled={$delayed} />
          {/snippet}
        </Form.Control>
        <Form.FieldErrors class="dark:text-red-600" />
      </Form.Field>

      <Form.Field {form} name="lastName">
        <Form.Control>
          {#snippet children({ props })}
            <Form.Label class="data-[fs-error]:text-red-600">Your last name</Form.Label>
            <Input {...props} bind:value={$formData.lastName} disabled={$delayed} />
          {/snippet}
        </Form.Control>
        <Form.Description class="text-xs text-muted-foreground">
          We'll use your name to address you in the app and show it to your team.
        </Form.Description>
        <Form.FieldErrors class="dark:text-red-600" />
      </Form.Field>

      <Form.Button
        class="mt-4 w-full bg-brand-600 text-white hover:bg-brand-700"
        disabled={$delayed}
        type="submit"
      >
        {#if $delayed}
          <LoaderCircle class="size-4 animate-spin" />
          Please wait...
        {:else}
          Continue
        {/if}
      </Form.Button>

      <div class="flex flex-row items-center justify-center gap-2 text-sm text-muted-foreground">
        <button
          type="button"
          class="m-2 flex flex-row items-center justify-center gap-2 rounded-md p-1 hover:bg-accent"
          onclick={signOut}
        >
          <ArrowLeftIcon class="size-4" />
          not {authQuery.data?.user?.email}?
        </button>
      </div>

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
    </div>
  </form>
  <!-- <div
    class="text-muted-foreground *:[a]:hover:text-primary *:[a]:underline *:[a]:underline-offset-4 text-balance text-center text-xs"
  >
    By clicking continue, you agree to our <a href="##">Terms of Service</a>
    and <a href="##">Privacy Policy</a>.
  </div> -->
</div>

<!-- <div class={cn("flex min-w-96 flex-col gap-6", className)} {...props}>
  <Card.Root class="border-transparent">
    <Card.Header class="text-center">
      <Card.Title class="text-xl">It's good to meet you.</Card.Title>
      <Card.Description
        >Tell us a bit about yourself so we can make sure you have a great experience.</Card.Description
      >
    </Card.Header>
    <Card.Content>

    </Card.Content>
  </Card.Root>
</div> -->