<script module lang="ts">
  import type { SlackImportChannelRow } from "$lib/components/slackImport/types";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option } from "effect";

  type AnnounceOutcome = "not_in_channel" | "is_archived" | "restricted" | "failed";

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
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { ANNOUNCE_CTA, defaultAnnouncement } from "$lib/components/slackImport/copy";
  import { channelLabel } from "$lib/components/slackImport/format";
  import StatusLine from "$lib/components/slackImport/StatusLine.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props extends SlackReviewableStepPanelProps {}

  const { importState, actions, reviewing, onBack, onContinue }: Props = $props();

  const org = useZeroQuery(() => queries.orgs.current());

  const row = $derived(importState.current);
  const publicChannels = $derived(
    Array.flatMap(importState.groups, (group) =>
      group.confirmed ? Array.filter(group.channels, (channel) => !channel.isPrivate) : [],
    ),
  );
  const connected = $derived(Boolean(row?.connectedAt));
  const canSend = $derived(connected && publicChannels.length > 0);
  const blockedLine = $derived(
    connected ? m.slack_import_announce_no_channel() : m.slack_import_announce_not_connected(),
  );

  let enabledChoice = $state<boolean | undefined>(undefined);
  let pickedChannelId = $state<string | undefined>(undefined);

  const enabled = $derived(canSend && (enabledChoice ?? true));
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
  const failedOutcome = $derived(
    actions.announceResult.pipe(
      Option.flatMap(({ results }) => Array.head(results)),
      Option.flatMap(({ channelId: failedId, outcome }) =>
        outcome === "posted" ? Option.none() : Option.some({ failedId, outcome }),
      ),
      Option.map(({ failedId, outcome }) =>
        OUTCOME_LINES[outcome](
          Array.findFirst(importState.channels, (channel) => channel.id === failedId).pipe(
            Option.match({
              onNone: () => m.slack_import_announce_fallback_channel(),
              onSome: (channel) => channelLabel(channel.name),
            }),
          ),
        ),
      ),
    ),
  );

  const submit = (channelIds: ReadonlyArray<string>) => {
    if (!row) return;

    actions.announce(row.id, { channelIds, text: announcement });
  };

  const send = () =>
    submit(
      enabled
        ? Option.match(selectedChannel, { onNone: () => [], onSome: (channel) => [channel.id] })
        : [],
    );
</script>

{#if row && reviewing}
  <ul
    class="flex flex-col rounded-xl border border-border/70 px-4 py-4 text-[13px] leading-5 sm:px-5"
  >
    {#if row.announcedAt}
      <StatusLine status="done">{m.slack_import_handoff_announced()}</StatusLine>
    {:else}
      <StatusLine status="skipped">{m.slack_import_handoff_no_announcement()}</StatusLine>
    {/if}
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

    {#if Option.isSome(failedOutcome)}
      <p class="text-pretty text-[13px] leading-5 text-foreground" role="alert">
        {failedOutcome.value}
      </p>
    {/if}
  </div>

  <StepActions
    primaryLabel={enabled ? ANNOUNCE_CTA : m.common_actions_continue()}
    onPrimary={send}
    primaryDisabled={!valid}
    primaryLoading={pending}
    skippable={enabled}
    skipLabel={m.slack_import_announce_skip()}
    onSkip={() => submit([])}
  />
{/if}
