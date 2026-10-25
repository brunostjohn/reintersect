<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { CreateCallArgsSchema } from "@reintersect/zero/mutations";
  import type { CircleRelationshipsSource } from "$lib/components/calls/relationships/types";
  import { type CalendarDate, today } from "@internationalized/date";
  import X from "@lucide/svelte/icons/x";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { createUlid } from "@reintersect/database/ulid";
  import { Button, Input, Label, ResponsiveDialog, Textarea, useIsPhone } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { CALL_NOTE_MAX_LENGTH, CALL_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
  import { SvelteMap } from "svelte/reactivity";
  import { analytics } from "$lib/analytics";
  import { rejectedEmailErrors } from "$lib/components/calls/invite/inviteToCallForm";
  import ScheduleGuestHistory from "$lib/components/calls/relationships/ScheduleGuestHistory.svelte";
  import {
    emptyInviteEmailConstraints,
    useInviteEmailChips,
  } from "$lib/components/ui/settings/parts/organisation/membersTable/useInviteEmailChips.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { useMemoryExtrasFeature } from "$lib/hooks";
  import { plainPostTitle } from "./callRecord";
  import ScheduleCallInvitees from "./ScheduleCallInvitees.svelte";
  import ScheduleCallWhen from "./ScheduleCallWhen.svelte";
  import {
    DEFAULT_CALL_DURATION_MINUTES,
    nextQuarterHour,
    normalizeCallTitle,
    SCHEDULE_CALL_ERRORS,
    scheduledStartMs,
    validateScheduleCall,
  } from "./scheduleCallForm";

  type OrgMember = QueryResultType<typeof queries.orgs.orgMembers>[number];

  interface StagedMember {
    memberId: string;
    user: NonNullable<OrgMember["user"]>;
  }

  interface DmScheduleTarget {
    partnerMemberId: string;
    partnerName: string;
  }

  interface CircleScheduleProps {
    open: boolean;
    postId?: string;
    teamId: string;
    teamSlug: string;
    relationships?: CircleRelationshipsSource;
    dm?: undefined;
  }

  interface DmScheduleProps {
    open: boolean;
    dm: DmScheduleTarget;
    postId?: undefined;
    teamId?: undefined;
    teamSlug?: undefined;
    relationships?: undefined;
  }

  type Props = CircleScheduleProps | DmScheduleProps;

  let { open = $bindable(), postId, teamId, teamSlug, relationships, dm }: Props = $props();

  const isPhone = useIsPhone();
  const memoryExtras = useMemoryExtrasFeature();
  const id = $props.id();

  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const zoneName =
    new Intl.DateTimeFormat(undefined, { timeZoneName: "longGeneric" })
      .formatToParts(Date.now())
      .find(({ type }) => type === "timeZoneName")?.value ?? timeZone;
  const initial = nextQuarterHour(Date.now(), timeZone);
  const minDate = today(timeZone);
  const selectedMembers = new SvelteMap<string, StagedMember>();
  const chips = useInviteEmailChips(emptyInviteEmailConstraints);

  let date = $state<CalendarDate | undefined>(initial.date);
  let time = $state<string | undefined>(initial.time);
  let durationMinutes = $state(DEFAULT_CALL_DURATION_MINUTES);
  let title = $state("");
  let note = $state("");
  let emailInput = $state("");
  let attempted = $state(false);

  const post = useZeroQuery(() =>
    open && postId !== undefined ? queries.posts.reference({ postId }) : undefined,
  );
  const conversationTitle = $derived.by(() => {
    if (dm) return m.calls_schedule_dm_name_placeholder();
    if (post.current) return plainPostTitle(post.current.title, post.current.aiGeneratedTitle);

    return m.calls_schedule_name_placeholder();
  });

  const inviteEmails = $derived(
    chips.chips.filter(({ status }) => status === "valid").map(({ email }) => email),
  );
  const reason = $derived(
    attempted
      ? validateScheduleCall({
          date,
          time,
          timeZone,
          inviteEmailCount: inviteEmails.length,
          nowMs: Date.now(),
        })
      : undefined,
  );
  const emailError = $derived.by(() => {
    if (chips.hasRejectedEmail) return rejectedEmailErrors(chips.chips).join(" ");
    if (chips.error !== undefined || reason === "too_many_emails")
      return SCHEDULE_CALL_ERRORS.too_many_emails;

    return undefined;
  });
  const whenError = $derived(
    reason === "missing_time" || reason === "past_time" ? SCHEDULE_CALL_ERRORS[reason] : undefined,
  );

  let draftPostId = $state(createId());

  const targetPostId = $derived(postId ?? draftPostId);

  const captureMutationFailure = () => {
    if (teamId === undefined) return;

    analytics.capture("call_schedule_failed", {
      post_id: targetPostId,
      target_circle_id: teamId,
      reason: "mutation",
    });
  };

  const closeScheduled = () => {
    open = false;
    draftPostId = createId();
  };

  const schedule = useZeroMutation(() => ({
    mutator: mutators.calls.create,
    errorMessage: m.calls_schedule_failed(),
    onSuccess: closeScheduled,
    onError: captureMutationFailure,
  }));
  const scheduleInChat = useZeroMutation(() => ({
    mutator: mutators.circleChat.startCall,
    errorMessage: m.calls_schedule_failed(),
    onSuccess: closeScheduled,
    onError: captureMutationFailure,
  }));
  const scheduleDm = useZeroMutation(() => ({
    mutator: mutators.calls.scheduleDm,
    errorMessage: m.calls_schedule_dm_failed(),
    onSuccess: closeScheduled,
  }));
  const pending = $derived(schedule.isPending || scheduleInChat.isPending || scheduleDm.isPending);

  const submitDm = (target: DmScheduleTarget, scheduledFor: number) => {
    const callTitle = normalizeCallTitle(title);

    void scheduleDm.mutate({
      callId: createId(),
      partnerMemberId: target.partnerMemberId,
      callerParticipantId: createId(),
      partnerParticipantId: createId(),
      messageId: createId(),
      conversationId: createId(),
      reverseConversationId: createId(),
      scheduledFor,
      durationMinutes,
      timeZone,
      ...(callTitle === undefined ? {} : { title: callTitle }),
    });
  };

  const submit = () => {
    if (emailInput.trim() !== "" && chips.stageTokens(emailInput)) emailInput = "";

    attempted = true;

    const invalid = validateScheduleCall({
      date,
      time,
      timeZone,
      inviteEmailCount: inviteEmails.length,
      nowMs: Date.now(),
    });

    if ((invalid === "missing_time" || invalid === "past_time") && teamId !== undefined)
      analytics.capture("call_schedule_failed", {
        post_id: targetPostId,
        target_circle_id: teamId,
        reason: invalid,
      });

    if (invalid !== undefined || chips.hasFieldError) return;
    if (date === undefined || time === undefined) return;
    if (dm) return submitDm(dm, scheduledStartMs({ date, time, timeZone }));
    if (teamId === undefined) return;

    const trimmedNote = note.trim();

    const call: typeof CreateCallArgsSchema.Encoded = {
      callId: createId(),
      postId: targetPostId,
      teamId,
      mode: "scheduled",
      scheduledFor: scheduledStartMs({ date, time, timeZone }),
      durationMinutes,
      timeZone,
      title: normalizeCallTitle(title),
      note: trimmedNote === "" ? undefined : trimmedNote,
      invitees: [...selectedMembers.keys()].map((memberId) => ({
        participantId: createId(),
        memberId,
      })),
      inviteEmails,
    };

    if (postId !== undefined) {
      void schedule.mutate(call);
      return;
    }

    const createdAt = Date.now();

    void scheduleInChat.mutate({ teamId, entryId: createUlid(createdAt), createdAt, call });
  };
</script>

<ResponsiveDialog.Root bind:open drawerRepositionInputs={false}>
  <ResponsiveDialog.Content
    dialogHideClose
    class="flex max-h-[90dvh] flex-col gap-0 overflow-clip p-0 sm:max-w-[34rem] sm:rounded-xl"
    drawerClass="max-h-[92dvh]"
  >
    <ResponsiveDialog.Header class="shrink-0 space-y-1.5 p-5 pb-4 text-left" dialogClass="pr-12">
      <ResponsiveDialog.Title class="text-base">
        {dm ? m.calls_schedule_dm_title() : m.calls_schedule_title()}
      </ResponsiveDialog.Title>
      <ResponsiveDialog.Description class="text-sm">
        {dm
          ? m.calls_schedule_dm_description({ name: dm.partnerName })
          : m.calls_schedule_description()}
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
      <div class="flex flex-col gap-1.5">
        <Label for="{id}-title" class="text-xs font-medium text-muted-foreground">
          {dm ? m.calls_schedule_dm_name_label() : m.calls_schedule_name_label()}
        </Label>
        <Input
          id="{id}-title"
          bind:value={title}
          maxlength={CALL_TITLE_MAX_LENGTH}
          placeholder={conversationTitle}
          autocomplete="off"
        />
      </div>

      <div class="flex flex-col gap-1.5">
        <ScheduleCallWhen
          bind:date
          bind:time
          bind:durationMinutes
          {minDate}
          {timeZone}
          invalid={whenError !== undefined}
        />
        {#if whenError}
          <p class="text-xs text-destructive" role="alert">{whenError}</p>
        {/if}
      </div>

      {#if teamSlug !== undefined && teamId !== undefined}
        <ScheduleCallInvitees {teamSlug} active={open} {selectedMembers} {chips} bind:emailInput>
          {#snippet history()}
            <ScheduleGuestHistory
              {teamId}
              emails={inviteEmails}
              enabled={open && memoryExtras.current}
              source={relationships}
            />
          {/snippet}
        </ScheduleCallInvitees>
        {#if emailError}
          <p class="-mt-3 text-xs text-destructive" role="alert">{emailError}</p>
        {/if}

        <div class="flex flex-col gap-1.5">
          <Label for="{id}-note" class="text-xs font-medium text-muted-foreground">
            {m.calls_schedule_note_label()}
          </Label>
          <Textarea
            id="{id}-note"
            bind:value={note}
            maxlength={CALL_NOTE_MAX_LENGTH}
            rows={2}
            placeholder={m.calls_schedule_note_placeholder()}
            class="resize-none"
          />
        </div>
      {/if}
    </div>

    <ResponsiveDialog.Footer
      class="shrink-0 items-center gap-2 p-5 pt-4 sm:justify-between"
      drawerClass="pb-[max(1.25rem,env(safe-area-inset-bottom))]"
    >
      <p class="text-xs text-muted-foreground">
        {m.calls_schedule_time_zone_note({ zone: zoneName })}
      </p>
      <div class="flex items-center gap-2">
        {#if !isPhone.current}
          <Button variant="ghost" onclick={() => (open = false)} disabled={pending}>
            {m.common_actions_cancel()}
          </Button>
        {/if}
        <Button
          class="min-h-11 bg-brand-600 text-white hover:bg-brand-700 sm:min-h-10"
          onclick={submit}
          disabled={pending}
          data-testid="scheduleCallSubmit"
        >
          {pending ? m.calls_schedule_submitting() : m.calls_schedule_submit()}
        </Button>
      </div>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
