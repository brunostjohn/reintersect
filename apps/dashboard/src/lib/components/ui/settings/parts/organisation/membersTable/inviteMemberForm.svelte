<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Button, Popover, Textarea } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { eq, MemberRPCClient } from "$lib/effect";
  import InviteEmailChip from "./InviteEmailChip.svelte";
  import InviteMemberSuggestions from "./InviteMemberSuggestions.svelte";
  import { useInviteEmailChips } from "./useInviteEmailChips.svelte";
  import {
    normalizeInviteEmail,
    useInviteMemberSuggestions,
  } from "./useInviteMemberSuggestions.svelte";

  interface Props {
    onInvited: () => void;
  }

  const EMAIL_SEPARATOR_REGEX = /[,\s]$/;

  const { onInvited }: Props = $props();

  let input = $state("");
  let inputFocused = $state(false);

  const inputEmail = $derived(normalizeInviteEmail(input));
  const inviteMemberSuggestions = useInviteMemberSuggestions(() => inputEmail);
  const emailChips = useInviteEmailChips({
    currentUserEmail: () => inviteMemberSuggestions.currentUserEmail,
    memberEmails: () => inviteMemberSuggestions.memberEmails,
    pendingInviteEmails: () => inviteMemberSuggestions.pendingInviteEmails,
  });

  const hasSuggestions = $derived(inviteMemberSuggestions.suggestions.length > 0);
  const showSuggestions = $derived(inputFocused && inputEmail.length > 0 && hasSuggestions);

  const bulkInviteMembersMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (emailsToInvite: string[]) {
        const client = yield* MemberRPCClient;
        return yield* client.BulkInviteMembers({ emails: emailsToInvite });
      }),
      onError: (e) => {
        captureException(e);
        toast.error("Failed to invite members");
      },
    }),
  );

  const handleInput = () => {
    emailChips.clearInteractionState();
    if (EMAIL_SEPARATOR_REGEX.test(input) && emailChips.stageTokens(input)) {
      input = "";
    }
  };

  const handleKeyDown = async (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (!bulkInviteMembersMutation.isPending) {
        await handleSubmit();
      }
      return;
    }

    if (event.key === "Tab" && input.trim()) {
      event.preventDefault();
      if (emailChips.stageTokens(input)) input = "";
      return;
    }

    if (event.key !== "Backspace" || input !== "" || emailChips.chips.length === 0) {
      return;
    }

    event.preventDefault();
    if (emailChips.selectedChip) {
      emailChips.removeChip(emailChips.selectedChip);
    } else {
      emailChips.selectLastChip();
    }
  };

  const handleSubmit = async () => {
    const { emailsToInvite, staged } = emailChips.prepareSubmit(input);
    if (staged) input = "";
    if (!emailsToInvite) return;

    const result = await bulkInviteMembersMutation
      .mutateAsync(emailsToInvite)
      .catch(() => undefined);
    if (!result) return;

    const invitedCount = result.invitations.length;
    const failedCount = result.failures.length;

    if (failedCount === 0) {
      onInvited();
      return;
    }

    emailChips.setFailedEmails(result.failures.map(({ email }) => email).filter(Boolean));

    toast.error(invitedCount > 0 ? "Some invites could not be sent" : "No invites sent");
  };
</script>

<div class="grid gap-3">
  <div class="grid gap-2">
    <label for="workspace-invite-emails" class="text-sm font-medium">Emails</label>
    <Popover.Root open={showSuggestions}>
      <Popover.Trigger>
        {#snippet child({ props })}
          <div
            {...props}
            class={[
              "flex min-h-10 flex-wrap items-start gap-1.5 rounded-md border bg-background px-3 py-2",
              emailChips.hasFieldError && "border-destructive",
            ]}
          >
            {#each emailChips.chips as chip (`${chip.status}-${chip.email}`)}
              <InviteEmailChip
                {chip}
                selected={emailChips.selectedChip?.status === chip.status &&
                  emailChips.selectedChip?.email === chip.email}
                onRemove={emailChips.removeChip}
              />
            {/each}

            <Textarea
              id="workspace-invite-emails"
              bind:value={input}
              rows={1}
              class="max-h-32 min-h-6 flex-1 resize-none overflow-y-auto border-0 bg-transparent p-0 text-base leading-6 shadow-none [field-sizing:content] focus-visible:ring-0 focus-visible:ring-offset-0 md:text-sm"
              autocomplete="off"
              disabled={bulkInviteMembersMutation.isPending}
              oninput={handleInput}
              onkeydowncapture={handleKeyDown}
              onblur={() => {
                inputFocused = false;
                if (emailChips.stageTokens(input)) input = "";
              }}
              onfocus={() => (inputFocused = true)}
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
          <InviteMemberSuggestions suggestions={inviteMemberSuggestions.suggestions} />
        </Popover.Content>
      {/if}
    </Popover.Root>
    <p class="min-h-5 text-sm text-destructive-foreground">{emailChips.error ?? ""}</p>
  </div>

  <Button
    aria-label="Send Invite"
    class="mt-1 w-full bg-brand-600 text-white hover:bg-brand-700"
    disabled={bulkInviteMembersMutation.isPending || !emailChips.canSubmit(input) || emailChips.hasRejectedEmail}
    onclick={handleSubmit}
  >
    {#if bulkInviteMembersMutation.isPending}
      <LoaderCircle class="size-4 animate-spin" />
      Please wait...
    {:else}
      Invite
    {/if}
  </Button>
</div>
