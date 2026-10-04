<script lang="ts">
  import Circle from "@lucide/svelte/icons/circle";
  import Globe from "@lucide/svelte/icons/globe";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Lock from "@lucide/svelte/icons/lock";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Button, Dialog, Form, Input, Label, RadioGroup } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import slugify from "slugify";
  import { tick } from "svelte";
  import { defaults, superForm } from "sveltekit-superforms";
  import { effect, effectClient } from "sveltekit-superforms/adapters";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { withConnectDialog } from "$lib/components/connect/connectDialogLanding";
  import EmojiPicker from "$lib/components/ui/EmojiPicker.svelte";
  import { teamsFormSchema } from "$lib/components/ui/sidebar/teams/teamsForm";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";

  interface Props {
    onCancel?: () => void;
    hideCancel?: boolean;
    external?: boolean;
  }

  const { onCancel, hideCancel = false, external = false }: Props = $props();

  let createdId = $state<string>();

  const land = async (path: string) => {
    onCancel?.();
    await tick();
    await goto(path);
  };

  const createCircle = useZeroMutation(() => ({
    mutator: mutators.team.create,
    errorMessage: m.sidebar_circles_create_failed(),
    onSuccess: ({ slug }) => land(resolve(`/circles/${slug}`)),
  }));
  const createExternalCircle = useZeroMutation(() => ({
    mutator: mutators.team.create,
    settlement: "authoritative",
    errorMessage: m.sidebar_circles_create_failed(),
    onSuccess: ({ slug }) =>
      land(withConnectDialog(resolve(`/settings/circle/${slug}/connections`))),
  }));
  const isPending = $derived(createCircle.isPending || createExternalCircle.isPending);

  const form = superForm(defaults(effect(teamsFormSchema)), {
    SPA: true,
    validators: effectClient(teamsFormSchema),
    validationMethod: "oninput",
    onUpdate: async ({ form: submitted }) => {
      if (!submitted.valid) return;

      const id = createId();
      const mutation = external ? createExternalCircle : createCircle;

      createdId = id;
      await mutation.mutate({
        name: submitted.data.name,
        slug: submitted.data.slug,
        emoji: submitted.data.emoji,
        id,
        teamMemberId: createId(),
        visibility: submitted.data.visibility,
        external,
        createdAt: Date.now(),
      });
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
  const slugTaken = $derived(
    findTeamBySlugQuery.current !== undefined && findTeamBySlugQuery.current.id !== createdId,
  );
  const namePlaceholder = $derived(
    external
      ? m.connect_sidebar_create_external_name_placeholder()
      : m.sidebar_circles_form_name_placeholder(),
  );
  const slugPlaceholder = $derived(
    external
      ? m.connect_sidebar_create_external_slug_placeholder()
      : m.sidebar_circles_form_slug_placeholder(),
  );

  const handleEnterName = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      submit();
    }
  };
</script>

<form use:enhance method="POST" class="grid gap-4 py-4">
  <div class="flex flex-col gap-3">
    <Label for="name" class="text-left">{m.common_forms_name()}</Label>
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
              placeholder={namePlaceholder}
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
  <div class="flex flex-col gap-3">
    <Label for="slug" class="text-left">{m.sidebar_circles_form_slug_label()}</Label>
    <Form.Field {form} name="slug" class="w-full">
      <Form.Control>
        {#snippet children({ props })}
          <div
            id="slug"
            class="group col-span-3 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
          >
            <p>/</p>
            <input
              {...props}
              placeholder={slugPlaceholder}
              class="w-full bg-transparent focus:outline-none focus:ring-0"
              bind:value={$formData.slug}
            >

            {#if slugTaken}
              <p class="col-span-3 text-sm font-semibold text-destructive">
                {m.sidebar_circles_form_slug_taken()}
              </p>
            {/if}
          </div>
        {/snippet}
      </Form.Control>
      <Form.FieldErrors />
    </Form.Field>
  </div>
  <div class="flex flex-col gap-3">
    <Label for="visibility" class="text-left">{m.sidebar_circles_form_visibility_label()}</Label>
    <Form.Field {form} name="visibility" class="w-full items-start">
      <Form.Control>
        {#snippet children({ props })}
          <RadioGroup.Root bind:value={$formData.visibility} {...props} class="gap-0">
            <RadioGroup.Item value="public" id="public-r2h">
              {#snippet child({ checked })}
                <div
                  class="relative text-left border p-3 rounded-t-md transition-all duration-300"
                  class:border-primary={checked}
                  class:border-opacity-30={checked}
                >
                  <p
                    class="text-sm font-semibold flex items-center gap-2 mb-1"
                    class:text-primary={checked}
                    class:text-muted-foreground={!checked}
                  >
                    <Globe class="size-4" />
                    {m.sidebar_circles_form_open_title()}
                  </p>
                  <p class="text-xs text-muted-foreground max-w-[75%]">
                    {m.sidebar_circles_form_open_description()}
                  </p>

                  <div
                    class="absolute top-3 right-3 border h-4 w-4 items-center justify-center flex rounded-full"
                  >
                    {#if checked}
                      <Circle class="size-2.5 fill-current text-current" />
                    {/if}
                  </div>
                </div>
              {/snippet}
            </RadioGroup.Item>
            <RadioGroup.Item value="private" id="private-r2h">
              {#snippet child({ checked })}
                <div
                  class="relative text-left border rounded-b-md p-3 transition-all duration-300"
                  class:border-primary={checked}
                  class:border-opacity-30={checked}
                >
                  <p
                    class="text-sm font-semibold flex items-center gap-2 mb-1"
                    class:text-primary={checked}
                    class:text-muted-foreground={!checked}
                  >
                    <Lock class="size-4" />
                    {m.sidebar_circles_form_closed_title()}
                  </p>
                  <p class="text-xs text-muted-foreground max-w-[75%]">
                    {m.sidebar_circles_form_closed_description()}
                  </p>

                  <div
                    class="absolute top-3 right-3 border h-4 w-4 items-center justify-center flex rounded-full"
                  >
                    {#if checked}
                      <Circle class="size-2.5 fill-current text-current" />
                    {/if}
                  </div>
                </div>
              {/snippet}
            </RadioGroup.Item>
          </RadioGroup.Root>
        {/snippet}
      </Form.Control>
      <Form.FieldErrors />
    </Form.Field>
  </div>
</form>
<Dialog.Footer>
  {#if !hideCancel}
    <Button variant="ghost" onclick={() => onCancel?.()} disabled={isPending}
      >{m.common_actions_cancel()}</Button
    >
  {/if}
  <Button
    class="bg-brand-600 text-white hover:bg-brand-700"
    onclick={submit}
    disabled={isPending || $allErrors.length > 0 || slugTaken}
  >
    {#if isPending}
      <LoaderCircle class="mr-2 h-4 w-4 animate-spin" />
      {m.common_status_creating()}
    {:else}
      {m.sidebar_circles_form_create()}
    {/if}
  </Button>
</Dialog.Footer>
