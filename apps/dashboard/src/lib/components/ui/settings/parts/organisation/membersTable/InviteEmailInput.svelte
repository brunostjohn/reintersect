<script lang="ts">
  import type { InviteEmailChipsStore } from "./useInviteEmailChips.svelte";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, Popover, Textarea } from "@reintersect/ui";
  import InviteEmailChip from "./InviteEmailChip.svelte";
  import InviteMemberSuggestions from "./InviteMemberSuggestions.svelte";
  import {
    type InviteMemberSuggestion,
    normalizeInviteEmail,
  } from "./useInviteMemberSuggestions.svelte";

  interface Props {
    chips: InviteEmailChipsStore;
    input?: string;
    isBusy?: boolean;
    suggestions?: readonly InviteMemberSuggestion[];
    onSubmit: (emailsToInvite: string[]) => void | Promise<void>;
  }

  const EMAIL_SEPARATOR_REGEX = /[,\s]$/;
  const EMAIL_SEPARATOR_KEYS = new Set([" ", ","]);

  let {
    chips,
    input = $bindable(""),
    isBusy = false,
    suggestions = [],
    onSubmit,
  }: Props = $props();

  let inputFocused = $state(false);

  const inputEmail = $derived(normalizeInviteEmail(input));
  const showSuggestions = $derived(inputFocused && inputEmail.length > 0 && suggestions.length > 0);

  const valueFromEvent = (event: Event) =>
    event.currentTarget instanceof HTMLTextAreaElement ? event.currentTarget.value : input;

  const clearInput = (element?: HTMLTextAreaElement) => {
    input = "";
    if (element) element.value = "";
  };

  const submitValue = async (value = input, element?: HTMLTextAreaElement) => {
    if (isBusy) return;

    const { emailsToInvite, staged } = chips.prepareSubmit(value);
    if (staged) clearInput(element);
    if (!emailsToInvite) return;

    await onSubmit(emailsToInvite);
  };

  const handleInput = (event: Event) => {
    const value = valueFromEvent(event);
    input = value;
    chips.clearInteractionState();
    if (EMAIL_SEPARATOR_REGEX.test(value) && chips.stageTokens(value)) {
      clearInput(event.currentTarget as HTMLTextAreaElement);
    }
  };

  const handleKeyDown = async (event: KeyboardEvent) => {
    const value = valueFromEvent(event);

    if (EMAIL_SEPARATOR_KEYS.has(event.key) && value.trim()) {
      event.preventDefault();
      if (chips.stageTokens(value)) clearInput(event.currentTarget as HTMLTextAreaElement);
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      await submitValue(value, event.currentTarget as HTMLTextAreaElement);
      return;
    }

    if (event.key === "Tab" && value.trim()) {
      event.preventDefault();
      if (chips.stageTokens(value)) clearInput(event.currentTarget as HTMLTextAreaElement);
      return;
    }

    if (event.key !== "Backspace" || value !== "" || chips.chips.length === 0) {
      return;
    }

    event.preventDefault();
    if (chips.selectedChip) {
      chips.removeChip(chips.selectedChip);
    } else {
      chips.selectLastChip();
    }
  };
</script>

<div class="grid min-w-0 gap-3">
  <div class="grid min-w-0 gap-2">
    <label for="workspace-invite-emails" class="text-sm font-medium">
      {m.settings_workspace_invite_emails_label()}
    </label>
    <Popover.Root open={showSuggestions}>
      <Popover.Trigger>
        {#snippet child({ props })}
          <div
            {...props}
            class={[
              "flex min-h-10 w-full min-w-0 flex-wrap items-start gap-1.5 overflow-hidden rounded-md border bg-background px-3 py-2",
              chips.hasFieldError && "border-destructive",
            ]}
          >
            {#each chips.chips as chip (`${chip.status}-${chip.email}`)}
              <InviteEmailChip
                {chip}
                selected={chips.selectedChip?.status === chip.status &&
                  chips.selectedChip?.email === chip.email}
                onRemove={chips.removeChip}
              />
            {/each}

            <Textarea
              id="workspace-invite-emails"
              bind:value={input}
              rows={1}
              class="max-h-32 min-h-6 min-w-0 flex-[1_1_10rem] resize-none overflow-y-auto border-0 bg-transparent p-0 text-base leading-6 shadow-none [field-sizing:content] [overflow-wrap:anywhere] focus-visible:ring-0 focus-visible:ring-offset-0 md:text-sm"
              autocomplete="off"
              disabled={isBusy}
              oninput={handleInput}
              onkeydowncapture={handleKeyDown}
              onblur={(event) => {
                inputFocused = false;
                if (chips.stageTokens(valueFromEvent(event))) {
                  clearInput(event.currentTarget as HTMLTextAreaElement);
                }
              }}
              onfocus={() => (inputFocused = true)}
              autocapitalize="none"
              spellcheck={false}
              inputmode="email"
            />
          </div>
        {/snippet}
      </Popover.Trigger>
      {#if showSuggestions}
        <Popover.Content
          class="w-[var(--bits-popover-anchor-width)] p-0"
          align="start"
          sideOffset={4}
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <InviteMemberSuggestions {suggestions} />
        </Popover.Content>
      {/if}
    </Popover.Root>
    <p class="min-h-5 text-sm text-destructive">{chips.error ?? ""}</p>
  </div>

  <Button
    aria-label={m.settings_workspace_invite_send_label()}
    class="mt-1 w-full bg-brand-600 text-white hover:bg-brand-700"
    disabled={isBusy || !chips.canSubmit(input) || chips.hasRejectedEmail}
    onclick={() => void submitValue()}
  >
    {#if isBusy}
      <LoaderCircle class="size-4 animate-spin" />
      {m.common_status_inviting()}
    {:else}
      {m.common_actions_invite()}
    {/if}
  </Button>
</div>
