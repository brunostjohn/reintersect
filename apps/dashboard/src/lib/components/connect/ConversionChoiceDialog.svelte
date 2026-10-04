<script lang="ts">
  import type { ConnectConversionChoice } from "@reintersect/effect/schema";
  import type { PendingConversion } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import SlackGlyph from "@reintersect/connect-svelte/components/SlackGlyph";
  import { m } from "@reintersect/copy/messages";
  import { Button, ReintersectMark, ResponsiveDialog } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { watch } from "runed";
  import { toast } from "svelte-sonner";
  import { eq } from "$lib/effect";
  import { ConnectRPCClient } from "./connectRpc";
  import {
    CONVERSION_CHOICE_LABELS,
    CONVERSION_CHOICES,
    conversionChoiceFailureLine,
  } from "./conversionTransition";

  interface Props {
    open: boolean;
    initialChoice: ConnectConversionChoice;
    transition: PendingConversion;
    deadline: string;
    onOpenChange: (open: boolean) => void;
  }

  const { open, initialChoice, transition, deadline, onOpenChange }: Props = $props();

  const formId = $props.id();

  let selected = $state<ConnectConversionChoice>("reintersect");

  const choose = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["connect", "chooseConversionPath"],
      mutationFn: (choice: ConnectConversionChoice) =>
        Effect.gen(function* () {
          const client = yield* ConnectRPCClient;

          return yield* client.ChooseConversionPath({ peerId: transition.peerId, choice });
        }).pipe(Effect.provide(ConnectRPCClient.Default)),
      onSuccess: ({ choice }) => {
        toast.success(
          choice === "reintersect"
            ? m.connect_conversion_chosen_reintersect({ channel: transition.channel })
            : m.connect_conversion_chosen_slack(),
        );
        onOpenChange(false);
      },
    }),
  );

  const failure = $derived(choose.error ? conversionChoiceFailureLine(choose.error) : undefined);
  const optionBodies = $derived({
    reintersect: m.connect_conversion_choice_switch_body({ channel: transition.channel }),
    slack: m.connect_conversion_choice_stay_body({ channel: transition.channel }),
  });

  const holdWhilePending = (event: Event) => {
    if (choose.isPending) event.preventDefault();
  };

  const changeOpen = (next: boolean) => {
    if (next || !choose.isPending) onOpenChange(next);
  };

  watch(
    () => open,
    (isOpen) => {
      if (!isOpen) return;

      selected = initialChoice;
      choose.reset();
    },
  );
</script>

<ResponsiveDialog.Root {open} onOpenChange={changeOpen}>
  <ResponsiveDialog.Content
    drawerClass="max-h-[90dvh]"
    dialogHideClose
    dialogOnEscapeKeydown={holdWhilePending}
    dialogOnInteractOutside={holdWhilePending}
  >
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>{m.connect_conversion_choice_title()}</ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        {m.connect_conversion_choice_description({ channel: transition.channel })}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>

    <form
      id={formId}
      class="flex min-h-0 flex-col gap-3 overflow-y-auto max-md:px-4"
      onsubmit={(event) => {
        event.preventDefault();
        choose.mutate(selected);
      }}
    >
      <fieldset
        class="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/70"
        aria-label={m.connect_conversion_choice_options_label()}
        disabled={choose.isPending}
      >
        {#each CONVERSION_CHOICES as choice (choice)}
          <label
            class="group flex cursor-pointer items-start gap-3 px-3 py-3 transition-colors hover:bg-muted/40 has-[:checked]:bg-muted/60 has-[:disabled]:cursor-default has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring"
            data-testid={`connect-conversion-option-${choice}`}
          >
            <input
              type="radio"
              name="conversion-choice"
              value={choice}
              class="sr-only"
              bind:group={selected}
            >
            <span class="flex h-5 shrink-0 items-center" aria-hidden="true">
              <span
                class="flex size-4 items-center justify-center rounded-full border border-foreground/30 transition-colors group-has-[:checked]:border-foreground"
              >
                <span
                  class="size-2 scale-0 rounded-full bg-foreground transition-transform group-has-[:checked]:scale-100 motion-reduce:transition-none"
                ></span>
              </span>
            </span>
            <span class="min-w-0 flex-1 space-y-0.5">
              <span class="flex h-5 items-center gap-1.5 text-sm font-medium">
                {#if choice === "slack"}
                  <SlackGlyph class="size-3.5 shrink-0" />
                {:else}
                  <ReintersectMark class="size-3.5 shrink-0" />
                {/if}
                {CONVERSION_CHOICE_LABELS[choice]()}
              </span>
              <span class="block text-pretty text-[13px] leading-5 text-muted-foreground">
                {optionBodies[choice]}
              </span>
            </span>
          </label>
        {/each}
      </fieldset>

      <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
        {m.connect_conversion_choice_default_note({ deadline })}
      </p>

      {#if failure}
        <p role="alert" class="text-pretty text-[13px] leading-5 text-destructive">{failure}</p>
      {/if}
    </form>

    <ResponsiveDialog.Footer drawerClass="flex-col-reverse">
      <Button variant="outline" disabled={choose.isPending} onclick={() => changeOpen(false)}>
        {m.common_actions_cancel()}
      </Button>
      <Button
        type="submit"
        form={formId}
        class="bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80"
        disabled={choose.isPending}
        aria-busy={choose.isPending}
        data-testid="connect-conversion-confirm"
      >
        {#if choose.isPending}
          <LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
        {/if}
        {CONVERSION_CHOICE_LABELS[selected]()}
      </Button>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
