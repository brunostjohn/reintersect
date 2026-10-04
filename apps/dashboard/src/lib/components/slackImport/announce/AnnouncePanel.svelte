<script module lang="ts">
  import type { SlackImportChannelRow } from "$lib/components/slackImport/types";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option } from "effect";

  type AnnounceOutcome = "not_in_channel" | "is_archived" | "restricted" | "failed";

  interface AnnounceResultLine {
    readonly channelId: string;
    readonly outcome: AnnounceOutcome | "posted";
  }

  const OUTCOME_LINES: Record<AnnounceOutcome, (channel: string) => string> = {
    not_in_channel: (channel) => m.slack_import_announce_not_in_channel({ channel }),
    is_archived: (channel) => m.slack_import_announce_is_archived({ channel }),
    restricted: (channel) => m.slack_import_announce_restricted({ channel }),
    failed: (channel) => m.slack_import_announce_failed({ channel }),
  };

  const defaultChannelId = (channels: ReadonlyArray<SlackImportChannelRow>) =>
    Array.findFirst(channels, (channel) => channel.isGeneral).pipe(
      Option.orElse(() => Array.head(channels)),
      Option.map((channel) => channel.id),
      Option.getOrUndefined,
    );
</script>

<script lang="ts">
  import type { SlackReviewableStepPanelProps } from "$lib/components/slackImport/types";
  import { Label, Select, Switch } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { SvelteSet } from "svelte/reactivity";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { ANNOUNCE_CTA, defaultAnnouncement } from "$lib/components/slackImport/copy";
  import { channelLabel } from "$lib/components/slackImport/format";
  import StatusLine from "$lib/components/slackImport/StatusLine.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import PartnerInvites from "./PartnerInvites.svelte";
  import { inviteChannelIds, partnerInvites } from "./partnerInvites";

  interface Props extends SlackReviewableStepPanelProps {}

  const { importState, actions, reviewing, onBack, onContinue }: Props = $props();

  const org = useZeroQuery(() => queries.orgs.current());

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
  const blockedLine = $derived(
    connected ? m.slack_import_announce_no_channel() : m.slack_import_announce_not_connected(),
  );
  const invites = $derived(row && connected ? partnerInvites(row) : []);
  const partnerChannelIds = $derived(inviteChannelIds(invites, skippedInvites));
  const partnerLabels = $derived(
    new Map(Array.map(invites, ({ id, name }) => [id, channelLabel(name)] as const)),
  );
  const workspace = $derived(
    org.current?.name || row?.slackTeamName || m.slack_import_people_team_fallback(),
  );

  let enabledChoice = $state<boolean | undefined>(undefined);
  let pickedChannelId = $state<string | undefined>(undefined);

  const enabled = $derived(canSend && (enabledChoice ?? true));
  const sending = $derived(enabled || partnerChannelIds.length > 0);
  const channelId = $derived(pickedChannelId ?? defaultChannelId(publicChannels));
  const announcement = $derived(
    defaultAnnouncement({
      invitedCount: row?.invitedCount ?? 0,
      emailDomain: org.current?.emailDomain || null,
    }),
  );
  const selectedChannel = $derived(
    Array.findFirst(publicChannels, (channel) => channel.id === channelId),
  );
  const valid = $derived(!enabled || Option.isSome(selectedChannel));
  const pending = $derived(actions.isPending("announce"));

  const failureLine = ({ channelId: failedId, outcome }: AnnounceResultLine) => {
    if (outcome === "posted") return Option.none();

    const channel = Array.findFirst(importState.channels, ({ id }) => id === failedId).pipe(
      Option.match({
        onNone: () => m.slack_import_announce_fallback_channel(),
        onSome: ({ name }) => channelLabel(name),
      }),
    );

    return Option.some(
      partnerLabels.has(failedId)
        ? m.slack_import_announce_partner_failed({ channel })
        : OUTCOME_LINES[outcome](channel),
    );
  };

  const failureLines = $derived(
    Option.match(actions.announceResult, {
      onNone: () => [],
      onSome: ({ results }) =>
        Array.some(results, ({ outcome }) => outcome === "posted")
          ? []
          : Array.filterMap(results, failureLine),
    }),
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
</script>

{#if row && reviewing}
  <ul
    class="flex flex-col gap-1 rounded-xl border border-border/70 px-4 py-4 text-[13px] leading-5 sm:px-5"
  >
    {#if row.announcedAt}
      <StatusLine status="done">{m.slack_import_handoff_announced()}</StatusLine>
    {:else}
      <StatusLine status="skipped">{m.slack_import_handoff_no_announcement()}</StatusLine>
    {/if}

    {#each invites as invite (invite.id)}
      {@const channel = channelLabel(invite.name)}
      {#if invite.invitePostedAt === null}
        <StatusLine status="skipped">
          {m.slack_import_announce_review_partner_skipped({ channel })}
        </StatusLine>
      {:else}
        <StatusLine status="done">
          {m.slack_import_announce_review_partner_posted({ channel })}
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
{:else if row}
  <div class="flex flex-col gap-4">
    <div class="rounded-xl border border-border/70">
      <div class="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
        <Label for="slack-announce-toggle" class="text-[13px] font-medium"
          >{m.slack_import_announce_toggle_label()}</Label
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
              {m.slack_import_announce_channel_label()}
            </Label>
            <Select.Root
              type="single"
              value={channelId ?? ""}
              onValueChange={(value) => (pickedChannelId = value)}
              disabled={pending}
            >
              <Select.Trigger id="slack-announce-channel" class="h-9 rounded-md text-[13px]">
                {Option.match(selectedChannel, {
                  onNone: () => m.slack_import_announce_channel_label(),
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
          </div>

          <figure class="flex flex-col gap-1.5">
            <figcaption class="text-[13px] font-medium">
              {m.slack_import_announce_message_label()}
            </figcaption>
            <p
              class="text-pretty rounded-md bg-muted/50 px-3 py-2.5 text-[13px] leading-5 text-muted-foreground"
            >
              {announcement}
            </p>
            <p class="text-xs text-muted-foreground">
              {m.slack_import_announce_invite_link_note()}
            </p>
          </figure>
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

    {#each failureLines as line, index (index)}
      <p class="text-pretty text-[13px] leading-5 text-foreground" role="alert">{line}</p>
    {/each}
  </div>

  <StepActions
    primaryLabel={sending ? ANNOUNCE_CTA : m.common_actions_continue()}
    onPrimary={send}
    primaryDisabled={!valid}
    primaryLoading={pending}
    skippable={sending}
    skipLabel={m.slack_import_announce_skip()}
    onSkip={() => submit([], [])}
  />
{/if}
