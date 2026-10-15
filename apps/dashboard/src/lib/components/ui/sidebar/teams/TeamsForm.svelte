<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Lock from "@lucide/svelte/icons/lock";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { circlePath } from "@reintersect/effect/schema";
  import { Button, Dialog, Form, Input, Label, RadioGroup, Switch } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { createCircleSlugSuffixes } from "@reintersect/zero/helpers";
  import { Option } from "effect";
  import { Debounced } from "runed";
  import { type Snippet, tick } from "svelte";
  import { defaults, superForm } from "sveltekit-superforms";
  import { effectClient, effect as effectSchema } from "sveltekit-superforms/adapters";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { similarCircle } from "$lib/components/circlesAll/similarCircle";
  import { withConnectDialog } from "$lib/components/connect/connectDialogLanding";
  import EmojiPicker from "$lib/components/ui/EmojiPicker.svelte";
  import { availableCircleSlug, circleNameSlug } from "$lib/components/ui/sidebar/teams/circleSlug";
  import { teamsFormSchema } from "$lib/components/ui/sidebar/teams/teamsForm";
  import { useZero, useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { testIdProps } from "$lib/utils";

  interface Props {
    onCancel?: () => void;
    hideCancel?: boolean;
    external?: boolean;
    kindChoice?: boolean;
    connectionDescription?: Snippet;
  }

  const {
    onCancel,
    hideCancel = false,
    external = false,
    kindChoice = false,
    connectionDescription,
  }: Props = $props();

  const zero = useZero();

  const createdId = createId();
  let slugSuffixes = $state(createCircleSlugSuffixes());

  const land = async ({ id }: { id: string }) => {
    const circle = await zero.current?.run(queries.circles.byId({ circleId: id }), {
      type: "complete",
    });
    if (!circle) throw new Error("Created circle unavailable");

    const path = external
      ? withConnectDialog(resolve(`/settings/circle/${circle.slug}/connections`))
      : resolve(`/circles/${circle.slug}`);
    onCancel?.();
    await tick();
    await goto(path);
  };

  const createCircle = useZeroMutation(() => ({
    mutator: mutators.team.create,
    settlement: "authoritative",
    errorMessage: m.sidebar_circles_create_failed(),
    onSuccess: land,
    onError: () => {
      slugSuffixes = createCircleSlugSuffixes();
    },
  }));
  const isPending = $derived(createCircle.isPending);

  const form = superForm(defaults(effectSchema(teamsFormSchema)), {
    SPA: true,
    validators: effectClient(teamsFormSchema),
    validationMethod: "oninput",
    onUpdate: async ({ form: submitted }) => {
      if (!(submitted.valid && circlesQuery.complete && previewSlug) || isPending) return;

      await createCircle.mutate({
        name: submitted.data.name,
        slug: circleNameSlug(submitted.data.name),
        slugSuffixes,
        emoji: submitted.data.emoji,
        id: createdId,
        teamMemberId: createId(),
        visibility: submitted.data.visibility,
        external,
        ...(kindChoice ? { kind: submitted.data.kind } : {}),
        createdAt: Date.now(),
      });
    },
  });

  const { form: formData, enhance, submit, allErrors, errors } = form;

  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());
  const baseSlug = $derived(circleNameSlug($formData.name));
  const previewSlug = $derived(
    availableCircleSlug({
      slug: baseSlug,
      suffixes: slugSuffixes,
      occupied: (circlesQuery.current ?? []).flatMap(({ team }) =>
        team && team.id !== createdId ? [team.slug] : [],
      ),
    }),
  );
  $effect(() => {
    if (circlesQuery.complete && !previewSlug && !isPending) {
      slugSuffixes = createCircleSlugSuffixes();
    }
  });

  const settledName = new Debounced(() => $formData.name, 400);
  const similar = $derived(
    external
      ? Option.none()
      : similarCircle(
          (circlesQuery.current ?? []).flatMap(({ team }) =>
            team && !team.external && team.id !== createdId ? [team] : [],
          ),
          settledName.current,
        ),
  );

  const takeSimilar = (teamId: string) => {
    analytics.capture("circle_create_redirected", { target_circle_id: teamId });
    onCancel?.();
  };
  const namePlaceholder = $derived(
    external
      ? m.connect_sidebar_create_external_name_placeholder()
      : m.sidebar_circles_form_name_placeholder(),
  );
  const handleEnterName = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (!isPending && circlesQuery.complete && previewSlug) submit();
    }
  };
</script>

<form use:enhance method="POST" class="grid gap-6 py-2">
  <div class="flex flex-col gap-2">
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
              onkeydown={handleEnterName}
              disabled={isPending}
              bind:value={$formData.name}
            />
          {/snippet}
        </Form.Control>
      </Form.Field>
    </div>
    {#if $errors.name?.length}
      <Form.Field {form} name="name"><Form.FieldErrors /></Form.Field>
    {/if}
    {#if $formData.name.trim() && previewSlug && previewSlug !== baseSlug}
      <p class="break-all text-sm text-muted-foreground" aria-live="polite">
        {m.sidebar_circles_form_url_preview({ slug: previewSlug })}
      </p>
    {/if}
    {#if Option.isSome(similar)}
      {@const circle = similar.value}
      <p class="text-sm text-muted-foreground" {...testIdProps("similarCircle")}>
        {m.circles_create_similar({ circle: `${circle.emoji} ${circle.name}` })}
        <a
          href={circlePath({ teamSlug: circle.slug })}
          class="font-medium text-foreground underline-offset-4 hover:underline"
          onclick={() => takeSimilar(circle.id)}
        >
          {m.circles_create_similar_action()}
        </a>
      </p>
    {/if}
  </div>
  <div class="space-y-5">
    {#if kindChoice}
      <fieldset class="min-w-0 space-y-3">
        <legend class="text-sm font-medium">{m.sidebar_circles_form_style_label()}</legend>
        <RadioGroup.Root
          value={$formData.kind}
          onValueChange={(value) => {
            if (value === "chat" || value === "posts") $formData.kind = value;
          }}
          aria-label={m.sidebar_circles_form_style_label()}
          disabled={isPending}
          class="gap-0 overflow-hidden rounded-xl border border-muted-foreground/20"
        >
          <label
            for="kind-chat"
            class="flex items-start gap-3 p-4 transition-colors has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 has-[:enabled]:cursor-pointer has-[:enabled]:active:bg-muted [@media(hover:hover)]:has-[:enabled]:hover:bg-accent/40"
          >
            <RadioGroup.Item
              id="kind-chat"
              value="chat"
              aria-labelledby="kind-chat-label"
              aria-describedby="kind-chat-description"
              class="mt-0.5 shrink-0"
            />
            <span class="min-w-0 space-y-1 select-none">
              <span id="kind-chat-label" class="block text-sm font-medium">
                {m.sidebar_circles_form_style_chat_label()}
              </span>
              <span id="kind-chat-description" class="block text-sm text-muted-foreground">
                {m.sidebar_circles_form_style_chat_hint()}
              </span>
            </span>
          </label>
          <label
            for="kind-posts"
            class="flex items-start gap-3 border-t border-border/70 p-4 transition-colors has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 has-[:enabled]:cursor-pointer has-[:enabled]:active:bg-muted [@media(hover:hover)]:has-[:enabled]:hover:bg-accent/40"
          >
            <RadioGroup.Item
              id="kind-posts"
              value="posts"
              aria-labelledby="kind-posts-label"
              aria-describedby="kind-posts-description"
              class="mt-0.5 shrink-0"
            />
            <span class="min-w-0 space-y-1 select-none">
              <span id="kind-posts-label" class="block text-sm font-medium">
                {m.sidebar_circles_form_style_posts_label()}
              </span>
              <span id="kind-posts-description" class="block text-sm text-muted-foreground">
                {m.sidebar_circles_form_style_posts_hint()}
              </span>
            </span>
          </label>
        </RadioGroup.Root>
      </fieldset>
    {/if}
    <div class="flex items-center justify-between gap-4">
      <div class="min-w-0 space-y-1">
        <Label for="private-r2h" class="flex items-center gap-2">
          <Lock class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          {m.sidebar_circles_form_private_label()}
        </Label>
        <p id="visibility-description" class="text-sm text-muted-foreground">
          {m.sidebar_circles_form_private_hint()}
        </p>
      </div>
      <Switch
        id="private-r2h"
        aria-describedby="visibility-description"
        checked={$formData.visibility === "private"}
        onCheckedChange={(checked) => ($formData.visibility = checked ? "private" : "public")}
        disabled={isPending}
      />
    </div>
  </div>
  {@render connectionDescription?.()}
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
    disabled={isPending || !circlesQuery.complete || !previewSlug || $allErrors.length > 0 || !$formData.name.trim()}
  >
    {#if isPending}
      <LoaderCircle class="mr-2 h-4 w-4 animate-spin" />
      {m.common_status_creating()}
    {:else}
      {m.sidebar_circles_form_create()}
    {/if}
  </Button>
</Dialog.Footer>
