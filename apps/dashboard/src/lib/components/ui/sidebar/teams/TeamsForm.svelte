<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { createId } from "@paralleldrive/cuid2";
  import { mutators, queries } from "@reintersect/backend/zero";
  import { Button, Dialog, Form, Input, Label } from "@reintersect/ui";
  import slugify from "slugify";
  import { defaults, superForm } from "sveltekit-superforms";
  import { effect, effectClient } from "sveltekit-superforms/adapters";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { EmojiPicker } from "$lib/components/ui";
  import { teamsFormSchema } from "$lib/components/ui/sidebar/teams/teamsForm";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    onCancel?: () => void;
  }

  const { onCancel }: Props = $props();

  const z = useZero();
  let isPending = $state(false);

  const form = superForm(defaults(effect(teamsFormSchema)), {
    SPA: true,
    validators: effectClient(teamsFormSchema),
    validationMethod: "oninput",
    onUpdate: async ({ form }) => {
      if (!form.valid) return;

      isPending = true;

      const { client, server } = z.mutate(
        mutators.team.create({
          name: form.data.name,
          slug: form.data.slug,
          emoji: form.data.emoji,
          id: createId(),
          teamMemberId: createId(),
        }),
      );

      try {
        await client;
      } catch (e) {
        standardErrorHandler("Failed to create circle", e);
        isPending = false;
      }

      server.catch(standardErrorHandlerFactory("Failed to create circle"));

      onCancel?.();
      await goto(resolve(`/circles/${form.data.slug}`));
    },
  });

  const { form: formData, enhance, submit, allErrors } = form;

  const handleNameInput = () => {
    const { name } = $formData;
    const slug = slugify(name, { lower: true, strict: true, trim: true });
    $formData.slug = slug.replace(/-+/g, "-");
  };

  const findTeamBySlugQuery = useZeroQuery(() =>
    queries.circles.findBySlug({
      teamSlug: $formData.slug as string,
    }),
  );

  const handleEnterName = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      submit();
    }
  };
</script>

<form use:enhance method="POST" class="grid gap-4 py-4">
  <div class="grid grid-cols-4 items-center gap-x-4 gap-y-1">
    <Label for="name" class="text-right">Name</Label>
    <div class="col-span-3 flex items-center gap-2">
      <Form.Field {form} name="emoji" class="space-y-0">
        <Form.Control>
          {#snippet children({ props })}
            <EmojiPicker formProps={props} bind:value={$formData.emoji} />
          {/snippet}
        </Form.Control>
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
    <div class="col-start-2 col-span-3">
      <Form.Field {form} name="name"> <Form.FieldErrors /> </Form.Field>
    </div>
  </div>
  <div class="grid grid-cols-4 items-center gap-x-4 gap-y-1">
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
            >

            {#if findTeamBySlugQuery.current && $formData.slug?.trim()?.length !== 0 && !isPending}
              <p class="col-span-3 text-sm font-semibold text-red-500">Taken</p>
            {/if}
          </div>
        {/snippet}
      </Form.Control>
      <Form.FieldErrors />
    </Form.Field>
  </div>
</form>
<Dialog.Footer>
  <Button variant="ghost" onclick={() => onCancel?.()} disabled={isPending}>Cancel</Button>
  <Button
    onclick={submit}
    disabled={isPending || $allErrors.length > 0 || Boolean(findTeamBySlugQuery.current)}
  >
    {#if isPending}
      <LoaderCircle class="mr-2 h-4 w-4 animate-spin" />
      Creating...
    {:else}
      Create
    {/if}
  </Button>
</Dialog.Footer>
