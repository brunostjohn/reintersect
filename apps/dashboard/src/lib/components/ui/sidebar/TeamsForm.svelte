<script lang="ts">
  import { Input, Label, Dialog, Button, Form } from "@reintersect/ui";
  import { defaults, superForm } from "sveltekit-superforms";
  import { zod } from "sveltekit-superforms/adapters";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { teamsFormSchema } from "./teamsForm";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { EmojiPicker } from "$lib/components/ui";
  import { useZeroQuery, useZero } from "$lib/components/zero";
  import { findTeamBySlug } from "@reintersect/backend/zeroSchema";
  import { useSession } from "$lib/hooks";
  import { createId } from "@paralleldrive/cuid2";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";
  import slugify from "slugify";

  interface Props {
    onCancel?: () => void;
  }

  const { onCancel }: Props = $props();

  const z = useZero();
  let isPending = $state(false);

  const form = superForm(defaults(zod(teamsFormSchema)), {
    SPA: true,
    validators: zod(teamsFormSchema),
    onUpdate: async ({ form }) => {
      if (!form.valid) return;

      isPending = true;

      const { client, server } = z.current.mutate.team.create({
        name: form.data.name,
        slug: form.data.slug,
        emoji: form.data.emoji,
        id: createId(),
        teamMemberId: createId(),
      });

      try {
        await client;
      } catch (e) {
        standardErrorHandler("Failed to create circle", e);
      } finally {
        isPending = false;
      }

      server.catch(standardErrorHandlerFactory("Failed to create circle"));

      onCancel?.();
      await goto(resolve(`/circles/${form.data.slug}`));
    },
  });

  const { form: formData, enhance, submit } = form;

  const handleNameInput = () => {
    const { name } = $formData;
    const slug = slugify(name, { lower: true, strict: true, trim: true });
    $formData.slug = slug.replace(/-+/g, "-");
  };
  const session = useSession();
  const findTeamBySlugQuery = useZeroQuery(() =>
    findTeamBySlug(
      {
        memberId: $session.data?.member?.id ?? "",
        orgId: $session.data?.member?.organizationId ?? "",
        userId: $session.data?.user?.id ?? "",
      },
      $formData.slug
    )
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
            class="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring group col-span-3 flex h-10 w-full rounded-md border px-3 py-2 text-base file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
          >
            <p>/</p>
            <input
              {...props}
              placeholder="my-team"
              class="w-full bg-transparent focus:outline-none focus:ring-0"
              bind:value={$formData.slug}
            />

            {#if findTeamBySlugQuery.current?.length !== 0 && $formData.slug?.trim()?.length !== 0 && !isPending}
              <p class="col-span-3 text-sm font-semibold text-red-500">Taken</p>
            {/if}
          </div>
        {/snippet}
      </Form.Control>
    </Form.Field>
  </div>
</form>
<Dialog.Footer>
  <Button variant="ghost" onclick={() => onCancel?.()} disabled={isPending}>Cancel</Button>
  <Button onclick={submit} disabled={isPending}>
    {#if isPending}
      <LoaderCircle class="mr-2 h-4 w-4 animate-spin" />
      Creating...
    {:else}
      Create
    {/if}
  </Button>
</Dialog.Footer>
