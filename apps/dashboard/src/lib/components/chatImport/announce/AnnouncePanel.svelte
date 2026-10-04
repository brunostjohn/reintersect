<script module lang="ts">
  import type { ChatImportChannelRow } from "$lib/components/chatImport/types";
  import { AnnounceChatImportSuccess } from "@reintersect/backend/client";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option, Schema } from "effect";
  import { DASHBOARD_URL } from "$lib/constants";

  type AnnounceOutcome = "not_in_channel" | "is_archived" | "restricted" | "failed";

  interface ChannelPick {
    readonly id: string;
    readonly after: number;
  }

  const CHANNEL_OUTCOMES: ReadonlyArray<AnnounceOutcome> = [
    "not_in_channel",
    "is_archived",
    "restricted",
  ];

  const ERROR_LINE_CLASS = "text-pretty text-[13px] leading-5 text-destructive dark:text-red-400";

  const INVITE_URL = new URL("/", DASHBOARD_URL).toString();

  const isAnnounceResult = Schema.is(AnnounceChatImportSuccess);

  const isBotMissingFailure = Schema.is(
    Schema.TaggedStruct("EffectQueryFailure", {
      failure: Schema.TaggedStruct("SlackBotMissingError", {}),
    }),
  );

  const OUTCOME_LINES: Record<AnnounceOutcome, (channel: string) => string> = {
    not_in_channel: (channel) => m.chat_import_announce_not_in_channel({ channel }),
    is_archived: (channel) => m.chat_import_announce_is_archived({ channel }),
    restricted: (channel) => m.chat_import_announce_restricted({ channel }),
    failed: (channel) => m.chat_import_announce_failed({ channel }),
  };

  const defaultChannelId = (channels: ReadonlyArray<ChatImportChannelRow>) =>
    Array.findFirst(channels, (channel) => channel.isGeneral).pipe(
      Option.orElse(() => Array.head(channels)),
      Option.map((channel) => channel.id),
      Option.getOrUndefined,
    );
</script>

<script lang="ts">
  import type { ChatImportReviewableStepPanelProps } from "$lib/components/chatImport/types";
  import { Label, ReintersectMarkAvatar, Select, Switch } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useMutationState } from "@tanstack/svelte-query";
  import { SvelteSet } from "svelte/reactivity";
  import { page } from "$app/state";
  import SlackMessagePreview from "$lib/components/chatImport/announce/preview/SlackMessagePreview.svelte";
  import { channelLabel } from "$lib/components/chatImport/format";
  import StatusLine from "$lib/components/chatImport/StatusLine.svelte";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { ANNOUNCE_CTA, defaultAnnouncement } from "./announceCopy";
  import PartnerInvites from "./PartnerInvites.svelte";
  import { inviteChannelIds, partnerInvites } from "./partnerInvites";

  interface Props extends ChatImportReviewableStepPanelProps {}

  const { importState, actions, reviewing, onBack, onContinue }: Props = $props();

  const org = useZeroQuery(() => queries.orgs.current());
  const announceAttempts = useMutationState({
    filters: { mutationKey: ["chatImport", "announce"] },
    select: ({ state }) => ({ data: state.data, error: state.error }),
  });

  const skippedInvites = new SvelteSet<string>();

  const row = $derived(importState.current);
  const publicChannels = $derived(
    Array.flatMap(importState.groups, (group) =>
      group.confirmed
        ? Array.filter(
            group.channels,
            (channel) => !channel.isPrivate && channel.sharedWithTeamIds.length === 0,
          )
        : [],
    ),
  );
  const connected = $derived(Boolean(row?.connectedAt));
  const canSend = $derived(connected && publicChannels.length > 0);
  const lastAttempt = $derived(Array.last(announceAttempts));
  const botRefused = $derived(
    Option.exists(lastAttempt, ({ error }) => isBotMissingFailure(error)),
  );
  const needsReconnect = $derived(canSend && (!row?.slackBotConnected || botRefused));
  const blockedLine = $derived(
    connected ? m.chat_import_announce_no_channel() : m.chat_import_announce_not_connected(),
  );
  const invites = $derived(row && connected ? partnerInvites(row) : []);
  const partnerChannelIds = $derived(inviteChannelIds(invites, skippedInvites));
  const partnerLabels = $derived(
    new Map(Array.map(invites, ({ id, name }) => [id, channelLabel(name)] as const)),
  );
  const workspace = $derived(
    org.current?.name || row?.sourceWorkspaceName || m.chat_import_people_team_fallback(),
  );

  let enabledChoice = $state<boolean | undefined>(undefined);
  let pick = $state<ChannelPick>();

  const enabled = $derived(canSend && (enabledChoice ?? true));
  const sending = $derived(enabled || partnerChannelIds.length > 0);
  const lastResults = $derived(
    lastAttempt.pipe(
      Option.map(({ data }) => data),
      Option.filter(isAnnounceResult),
      Option.map(({ results }) => results),
      Option.getOrElse(() => []),
    ),
  );
  const failure = $derived(
    Array.findFirst(lastResults, ({ channelId: id }) => !partnerLabels.has(id)).pipe(
      Option.flatMap(({ channelId: failedId, outcome }) =>
        outcome === "posted" ? Option.none() : Option.some({ failedId, outcome }),
      ),
    ),
  );
  const unavailableChannelId = $derived(
    failure.pipe(
      Option.filter(({ outcome }) => Array.contains(CHANNEL_OUTCOMES, outcome)),
      Option.map(({ failedId }) => failedId),
      Option.getOrUndefined,
    ),
  );
  const candidateId = $derived(pick?.id ?? defaultChannelId(publicChannels));
  const channelId = $derived(
    pick?.after === announceAttempts.length || candidateId !== unavailableChannelId
      ? candidateId
      : undefined,
  );
  const announcement = $derived(
    defaultAnnouncement({
      invitedCount: row?.invitedCount ?? 0,
      emailDomain: org.current?.emailDomain || null,
    }),
  );
  const selectedChannel = $derived(
    Array.findFirst(publicChannels, (channel) => channel.id === channelId),
  );
  const selectedChannelName = $derived(
    Option.getOrUndefined(Option.map(selectedChannel, (channel) => channel.name)),
  );
  const valid = $derived(!enabled || Option.isSome(selectedChannel));
  const pending = $derived(actions.isPending("announce"));
  const failureLine = $derived(
    failure.pipe(
      Option.map(({ failedId, outcome }) =>
        OUTCOME_LINES[outcome](
          Array.findFirst(importState.channels, (channel) => channel.id === failedId).pipe(
            Option.match({
              onNone: () => m.chat_import_announce_fallback_channel(),
              onSome: (channel) => channelLabel(channel.name),
            }),
          ),
        ),
      ),
      Option.getOrUndefined,
    ),
  );
  const partnerFailureLines = $derived(
    Array.some(lastResults, ({ outcome }) => outcome === "posted")
      ? []
      : Array.filterMap(lastResults, ({ channelId: failedId, outcome }) =>
          Option.fromNullable(partnerLabels.get(failedId)).pipe(
            Option.filter(() => outcome !== "posted"),
            Option.map((channel) => m.chat_import_announce_partner_failed({ channel })),
          ),
        ),
  );
  const channelError = $derived(
    unavailableChannelId !== undefined && channelId === undefined ? failureLine : undefined,
  );

  const submit = (channelIds: ReadonlyArray<string>, partnerIds: ReadonlyArray<string>) => {
    if (!row) return;

    actions.announce(row.id, {
      channelIds,
      partnerChannelIds: partnerIds,
      partnerLabels,
      text: announcement,
    });
  };

  const send = () =>
    submit(
      enabled
        ? Option.match(selectedChannel, { onNone: () => [], onSome: (channel) => [channel.id] })
        : [],
      partnerChannelIds,
    );

  const toggleInvite = (id: string, checked: boolean) => {
    if (checked) skippedInvites.delete(id);
    else skippedInvites.add(id);
  };

  const reconnect = () =>
    actions.begin({ method: "oauth", returnTo: `${page.url.pathname}${page.url.search}` });
</script>

{#if row && reviewing}
  <ul
    class="flex flex-col gap-1 rounded-xl border border-border/70 px-4 py-4 text-[13px] leading-5 sm:px-5"
  >
    {#if row.announcedAt}
      <StatusLine status="done">{m.chat_import_handoff_announced()}</StatusLine>
    {:else}
      <StatusLine status="skipped">{m.chat_import_handoff_no_announcement()}</StatusLine>
    {/if}

    {#each invites as invite (invite.id)}
      {@const channel = channelLabel(invite.name)}
      {#if invite.invitePostedAt === null}
        <StatusLine status="skipped">
          {m.chat_import_announce_review_partner_skipped({ channel })}
        </StatusLine>
      {:else}
        <StatusLine status="done">
          {m.chat_import_announce_review_partner_posted({ channel })}
        </StatusLine>
      {/if}
    {/each}
  </ul>

  <StepActions
    primaryLabel={m.common_actions_continue()}
    onPrimary={onContinue}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{:else if row && needsReconnect}
  <div
    class="flex items-center gap-3 rounded-xl border border-border/70 px-4 py-4 sm:px-5"
    role="status"
  >
    <ReintersectMarkAvatar class="size-8 shrink-0 rounded-lg bg-[#9068F7] text-white" />
    <p class="text-pretty text-[13px] leading-5">{m.chat_import_announce_reconnect_line()}</p>
  </div>

  <StepActions
    primaryLabel={m.chat_import_reconnect_cta()}
    onPrimary={reconnect}
    primaryLoading={actions.isPending("begin")}
    skippable
    skipLabel={m.chat_import_announce_skip()}
    onSkip={() => submit([], [])}
  />
{:else if row}
  <div class="flex flex-col gap-4">
    <div class="rounded-xl border border-border/70">
      <div class="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
        <Label for="slack-announce-toggle" class="text-[13px] font-medium"
          >{m.chat_import_announce_toggle_label()}</Label
        >
        <Switch
          id="slack-announce-toggle"
          bind:checked={() => enabled, (checked) => (enabledChoice = checked)}
          disabled={!canSend || pending}
        />
      </div>

      {#if enabled}
        <div class="flex flex-col gap-4 border-t border-border/70 px-4 py-4 sm:px-5">
          <div class="flex flex-col gap-1.5">
            <Label for="slack-announce-channel" class="text-[13px]">
              {m.chat_import_announce_channel_label()}
            </Label>
            <Select.Root
              type="single"
              value={channelId ?? ""}
              onValueChange={(value) => (pick = { id: value, after: announceAttempts.length })}
              disabled={pending}
            >
              <Select.Trigger
                id="slack-announce-channel"
                class="h-9 rounded-md text-[13px] aria-[invalid=true]:border-destructive/60"
                aria-invalid={channelError ? true : undefined}
                aria-describedby={channelError ? "slack-announce-channel-error" : undefined}
              >
                {Option.match(selectedChannel, {
                  onNone: () => m.chat_import_announce_channel_label(),
                  onSome: (channel) => channelLabel(channel.name),
                })}
              </Select.Trigger>
              <Select.Content>
                {#each publicChannels as channel (channel.id)}
                  <Select.Item value={channel.id} class="text-[13px]">
                    {channelLabel(channel.name)}
                  </Select.Item>
                {/each}
              </Select.Content>
            </Select.Root>
            {#if channelError}
              <p id="slack-announce-channel-error" class={ERROR_LINE_CLASS} role="alert">
                {channelError}
              </p>
            {/if}
          </div>

          <SlackMessagePreview
            text={announcement}
            inviteUrl={INVITE_URL}
            channelName={selectedChannelName}
          />
        </div>
      {/if}
    </div>

    {#if !canSend}
      <p class="text-pretty text-[13px] leading-5 text-muted-foreground">{blockedLine}</p>
    {/if}

    {#if invites.length > 0}
      <PartnerInvites
        {invites}
        {workspace}
        skipped={skippedInvites}
        locked={pending}
        onToggle={toggleInvite}
      />
    {/if}

    {#if failureLine && unavailableChannelId === undefined}
      <p class={ERROR_LINE_CLASS} role="alert">{failureLine}</p>
    {/if}

    {#each partnerFailureLines as line, index (index)}
      <p class={ERROR_LINE_CLASS} role="alert">{line}</p>
    {/each}
  </div>

  <StepActions
    primaryLabel={sending ? ANNOUNCE_CTA : m.common_actions_continue()}
    onPrimary={send}
    primaryDisabled={!valid}
    primaryLoading={pending}
    skippable={sending}
    skipLabel={m.chat_import_announce_skip()}
    onSkip={() => submit([], [])}
  />
{/if}
