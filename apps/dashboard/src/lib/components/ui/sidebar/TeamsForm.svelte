<script lang="ts">
  import { Input, Label, Dialog, Button, Form } from "@reintersect/ui";
  import { defaults, superForm } from "sveltekit-superforms";
  import { zod } from "sveltekit-superforms/adapters";
  import { CheckCircle, LoaderCircle } from "@reintersect/ui/icons";
  import { captureException } from "@sentry/sveltekit";
  import { toast } from "svelte-sonner";
  import { Debounced } from "runed";
  import { teamsFormSchema } from "./teamsForm";
  import { eden, queries } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { goto } from "$app/navigation";
  import { EmojiPicker } from "$lib/components/ui";
  import { dev } from "$app/environment";
  import { createQuery, useQueryClient } from "@tanstack/svelte-query";

  interface Props {
    onCancel?: () => void;
  }

  const { onCancel }: Props = $props();

  const createTeamMutation = eden.team.post.createMutation();
  const queryClient = useQueryClient();

  const form = superForm(defaults(zod(teamsFormSchema)), {
    SPA: true,
    validators: zod(teamsFormSchema),
    onUpdate: async ({ form }) => {
      if (!form.valid) return;

      try {
        const { slug } = await $createTeamMutation.mutateAsync({
          name: form.data.name,
          slug: form.data.slug,
          emoji: form.data.emoji,
        });
        await queryClient.invalidateQueries({
          queryKey: queries.team.get.queryOptions().queryKey,
        });

        toast.success("Team created successfully");
        onCancel?.();
        await goto(`/circles/${slug}`);
      } catch (error) {
        if (dev) console.error(error);
        captureException(error);
        toast.error("Failed to create team");
      }
    },
  });

  const { form: formData, enhance, submit, delayed } = form;

  const handleNameInput = () => {
    const { name } = $formData;
    const slug = name.toLowerCase().replace(/[^a-z0-9]/g, "-");
    $formData.slug = slug.replace(/-+/g, "-");
  };

  const slugDebounced = new Debounced(() => $formData.slug, 500);

  const slugAvailableOptions = $derived(
    queries.team.checkSlug({ slug: slugDebounced.current }).get.queryOptions({
      params: { slug: slugDebounced.current },
    })
  );
  const slugAvailableQuery = createQuery(
    reactiveQueryArgs(() => ({
      ...slugAvailableOptions,
      enabled: $formData?.slug?.trim()?.length !== 0 && !$delayed,
      gcTime: 0,
    }))
  );

  const handleEnterName = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      submit();
    }
  };
</script>

<form use:enhance method="POST" class="grid gap-4 py-4">
  <div class="grid grid-cols-4 items-center gap-4">
    <Label for="name" class="text-right">Name</Label>
    <div class="col-span-3 flex items-center gap-2">
      <Form.Field {form} name="emoji" class="space-y-0">
        <Form.Control>
          {#snippet children({ props })}
            <EmojiPicker formProps={props} bind:value={$formData.emoji} />
          {/snippet}
        </Form.Control>
        <Form.FieldErrors />
      </Form.Field>
      <Form.Field {form} name="name" class="w-full">
        <Form.Control>
          {#snippet children({ props })}
            <Input
              {...props}
              id="name"
              placeholder="My Team"
              class="w-full"
              oninput={handleNameInput}
              onkeydown={handleEnterName}
              bind:value={$formData.name}
            />
          {/snippet}
        </Form.Control>
      </Form.Field>
    </div>
  </div>
  <div class="grid grid-cols-4 items-center gap-4">
    <Label for="slug" class="text-right">Slug</Label>
    <Form.Field {form} name="slug" class="col-span-3 w-full">
      <Form.Control>
        {#snippet children({ props })}
          <div
            id="slug"
            class="group col-span-3 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
          >
            <p>/</p>
            <input
              {...props}
              placeholder="my-team"
              class="w-full bg-transparent focus:outline-none focus:ring-0"
              bind:value={$formData.slug}
            />

            {#if $slugAvailableQuery.isFetching && $formData.slug?.trim()?.length !== 0 && !$delayed}
              <div class="col-span-3 flex items-center gap-1">
                <LoaderCircle class="size-4 animate-spin" />
                <p class="text-sm font-semibold">Checking...</p>
              </div>
            {:else if !$slugAvailableQuery.data && $formData.slug?.trim()?.length !== 0 && !$delayed}
              <p class="col-span-3 text-sm font-semibold text-red-500">Taken</p>
            {:else if $formData.slug?.trim()?.length !== 0 && !$slugAvailableQuery.isFetching && $slugAvailableQuery.data && !$delayed}
              <div class="col-span-3 flex items-center gap-1">
                <CheckCircle class="size-4 text-green-500" />
                <p class="col-span-3 text-sm font-semibold text-green-500">Available</p>
              </div>
            {/if}
          </div>
        {/snippet}
      </Form.Control>
    </Form.Field>
  </div>
</form>
<Dialog.Footer>
  <Button variant="ghost" onclick={() => onCancel?.()} disabled={$delayed}>Cancel</Button>
  <Button
    onclick={submit}
    disabled={$delayed || $slugAvailableQuery.isFetching || !$slugAvailableQuery.data}
  >
    {#if $delayed}
      <LoaderCircle class="size-4 animate-spin" /> Please wait...
    {:else if $slugAvailableQuery.isFetching && $formData.slug?.trim()?.length !== 0}
      Checking...
    {:else}
      Create
    {/if}
  </Button>
</Dialog.Footer>
