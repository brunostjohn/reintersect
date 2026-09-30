<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { CallRecord } from "$lib/components/calls/callRecord";
  import type { PostCallsState } from "$lib/components/calls/postCallsState.svelte";
  import X from "@lucide/svelte/icons/x";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Button, ResponsiveDialog, useIsPhone } from "@reintersect/ui";
  import { SvelteMap } from "svelte/reactivity";
  import {
    emptyInviteEmailConstraints,
    useInviteEmailChips,
  } from "$lib/components/ui/settings/parts/organisation/membersTable/useInviteEmailChips.svelte";
  import InviteToCallFields from "./InviteToCallFields.svelte";
  import {
    callInviteEmails,
    callMemberIds,
    INVITE_TOO_MANY_ERROR,
    inviteSelectionState,
    inviteToCallArgs,
    rejectedEmailErrors,
  } from "./inviteToCallForm";

  type OrgMember = QueryResultType<typeof queries.orgs.orgMembers>[number];

  interface StagedMember {
    memberId: string;
    user: NonNullable<OrgMember["user"]>;
  }

  interface Props {
    open: boolean;
    call: CallRecord;
    calls: PostCallsState;
  }

  let { open = $bindable(), call, calls }: Props = $props();

  const isPhone = useIsPhone();
  const selectedMembers = new SvelteMap<string, StagedMember>();
  const chips = useInviteEmailChips({
    ...emptyInviteEmailConstraints,
    pendingInviteEmails: () => callInviteEmails(call),
  });

  let emailInput = $state("");
  let attempted = $state(false);

  const excludedMemberIds = $derived(callMemberIds(call));
  const pending = $derived(calls.isInviting(call.id));
  const inviteEmails = $derived(
    chips.chips.filter(({ status }) => status === "valid").map(({ email }) => email),
  );
  const selection = $derived(
    inviteSelectionState({ memberCount: selectedMembers.size, emailCount: inviteEmails.length }),
  );
  const nothingSelected = $derived(selection === "empty" && emailInput.trim() === "");
  const rejectedErrors = $derived(rejectedEmailErrors(chips.chips));
  const emailErrors = $derived.by(() => {
    if (rejectedErrors.length > 0) return rejectedErrors;
    if (chips.error !== undefined || (attempted && selection === "too_many"))
      return [INVITE_TOO_MANY_ERROR];

    return [];
  });

  const submit = async () => {
    if (emailInput.trim() !== "" && chips.stageTokens(emailInput)) emailInput = "";

    attempted = true;

    if (chips.hasFieldError || selection !== "ready") return;

    const sent = await calls.invite(
      inviteToCallArgs({
        callId: call.id,
        memberIds: [...selectedMembers.keys()],
        emails: inviteEmails,
        createId,
      }),
    );

    if (sent) open = false;
  };
</script>

<ResponsiveDialog.Root bind:open drawerRepositionInputs={false}>
  <ResponsiveDialog.Content
    dialogHideClose
    class="flex max-h-[90dvh] flex-col gap-0 overflow-clip p-0 sm:max-w-md sm:rounded-xl"
    drawerClass="max-h-[92dvh]"
  >
    <ResponsiveDialog.Header class="shrink-0 space-y-1.5 p-5 pb-4 text-left" dialogClass="pr-12">
      <ResponsiveDialog.Title class="text-base">
        {m.common_labels_invite_people()}
      </ResponsiveDialog.Title>
      <ResponsiveDialog.Description class="text-sm">
        {m.calls_invite_description()}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>

    {#if !isPhone.current}
      <Button
        variant="ghost"
        class="absolute right-3 top-3 size-8 rounded-full p-0 text-muted-foreground hover:text-foreground"
        aria-label={m.common_actions_close()}
        disabled={pending}
        onclick={() => (open = false)}
      >
        <X class="size-4" />
      </Button>
    {/if}

    <div class="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pb-1">
      <InviteToCallFields
        teamSlug={calls.teamSlug}
        active={open}
        {excludedMemberIds}
        {selectedMembers}
        {chips}
        bind:emailInput
      />
      {#if emailErrors.length > 0}
        <div class="-mt-3 flex flex-col gap-0.5 text-xs text-destructive" role="alert">
          {#each emailErrors as error (error)}
            <p class="break-words">{error}</p>
          {/each}
        </div>
      {/if}
    </div>

    <ResponsiveDialog.Footer
      class="shrink-0 items-center gap-2 p-5 pt-4"
      drawerClass="pb-[max(1.25rem,env(safe-area-inset-bottom))]"
    >
      {#if !isPhone.current}
        <Button variant="ghost" onclick={() => (open = false)} disabled={pending}>
          {m.common_actions_cancel()}
        </Button>
      {/if}
      <Button
        class="min-h-11 bg-brand-600 text-white hover:bg-brand-700 sm:min-h-10"
        disabled={pending || nothingSelected}
        onclick={() => void submit()}
      >
        {pending ? m.calls_invite_sending() : m.calls_invite_submit()}
      </Button>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
