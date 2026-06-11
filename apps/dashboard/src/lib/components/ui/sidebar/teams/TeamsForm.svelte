<script lang="ts">
  import Circle from "@lucide/svelte/icons/circle";
  import Globe from "@lucide/svelte/icons/globe";
  import HeartHandshake from "@lucide/svelte/icons/heart-handshake";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Lock from "@lucide/svelte/icons/lock";
  import Users from "@lucide/svelte/icons/users";
  import { createId } from "@paralleldrive/cuid2";
  import { mutators, queries } from "@reintersect/backend/zero";
  import { Button, Dialog, Form, Input, Label, RadioGroup } from "@reintersect/ui";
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
    hideCancel?: boolean;
  }

  const { onCancel, hideCancel = false }: Props = $props();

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
          visibility: form.data.visibility,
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
  <div class="flex flex-col gap-3">
    <Label for="name" class="text-left">Name</Label>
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
  <div class="flex flex-col gap-3">
    <Label for="slug" class="text-left">Slug</Label>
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
  <div class="flex flex-col gap-3">
    <Label for="visibility" class="text-left">Visibility</Label>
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
                    Open Circle
                  </p>
                  <p class="text-xs text-muted-foreground max-w-[75%]">
                    Everyone in your workspace can see this circle, create new conversations, and
                    create new responses.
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
                    Closed Circle
                  </p>
                  <p class="text-xs text-muted-foreground max-w-[75%]">
                    Only you and the members you invite can see this circle, create new
                    conversations, and create new responses.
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
            <!-- <RadioGroup.Item value="Connect" id="connect-r2h">
              {#snippet child({ checked })}
                <div
                  class="relative text-left border p-3 rounded-b-md transition-all duration-300"
                  class:border-primary={checked}
                  class:border-opacity-30={checked}
                >
                  <p
                    class="text-sm font-semibold flex items-center gap-1 mb-1"
                    class:text-primary={checked}
                    class:text-muted-foreground={!checked}
                  >
                    <HeartHandshake class="size-4" />
                    Connect
                  </p>
                  <p class="text-xs text-muted-foreground max-w-[75%]">
                    Connect with other teams across workspaces and apps to create new conversations
                    and responses.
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
            </RadioGroup.Item> -->
          </RadioGroup.Root>
        {/snippet}
      </Form.Control>
      <Form.FieldErrors />
    </Form.Field>
  </div>
</form>
<Dialog.Footer>
  {#if !hideCancel}
    <Button variant="ghost" onclick={() => onCancel?.()} disabled={isPending}>Cancel</Button>
  {/if}
  <Button
    class="bg-brand-600 text-white hover:bg-brand-700"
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
