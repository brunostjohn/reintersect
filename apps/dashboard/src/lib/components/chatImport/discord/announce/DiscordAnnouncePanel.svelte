<script module lang="ts">
  import type { DiscordAnnounceFailure } from "$lib/components/chatImport/discord/types";
  import type { DiscordAnnounceOutcome } from "./types";
  import { m } from "@reintersect/copy/messages";

  const FAILURE_LINES: Record<DiscordAnnounceFailure, (channel: string) => string> = {
    missingAccess: (channel) => m.chat_import_announce_discord_missing_access({ channel }),
    channelGone: (channel) => m.chat_import_announce_discord_channel_gone({ channel }),
    failed: (channel) => m.chat_import_announce_discord_failed({ channel }),
  };

  const isFailure = (kind: DiscordAnnounceOutcome["kind"]): kind is DiscordAnnounceFailure =>
    kind in FAILURE_LINES;

  const ERROR_LINE_CLASS = "text-pretty text-[13px] leading-5 text-destructive dark:text-red-400";
</script>

<script lang="ts">
  import type { DiscordAnnouncePanelProps } from "./types";
  import { queries } from "@reintersect/zero";
  import { useMutationState } from "@tanstack/svelte-query";
  import { Array, Option } from "effect";
  import { channelLabel } from "$lib/components/chatImport/format";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import {
    DISCORD_ANNOUNCE_MUTATION_KEY,
    DISCORD_SKIP_ANNOUNCEMENT_MUTATION_KEY,
    discordAnnounceOutcome,
  } from "./announceOutcome";
  import DiscordAnnounceForm from "./DiscordAnnounceForm.svelte";
  import DiscordAnnounceSummary from "./DiscordAnnounceSummary.svelte";
  import DiscordMessagePreview from "./DiscordMessagePreview.svelte";
  import {
    channelOfPermalink,
    defaultDiscordAnnouncement,
    defaultDiscordChannel,
  } from "./discordAnnouncement";

  interface Props extends DiscordAnnouncePanelProps {}

  const { row, actions, reviewing, onContinue, onBack }: Props = $props();

  const org = useZeroQuery(() => queries.orgs.current());
  const channelsQuery = useZeroQuery(() =>
    queries.chatImports.discordChannelsForAnnounce({ importId: row.id }),
  );
  const announceStates = useMutationState({
    filters: { mutationKey: DISCORD_ANNOUNCE_MUTATION_KEY },
    select: ({ state }) => ({
      status: state.status,
      variables: state.variables,
      data: state.data,
      error: state.error,
    }),
  });
  const pendingSkips = useMutationState({
    filters: { mutationKey: DISCORD_SKIP_ANNOUNCEMENT_MUTATION_KEY, status: "pending" },
  });

  let pickedChannelId = $state<string>();
  let draft = $state<string>();

  const channels = $derived(channelsQuery.current ?? []);
  const text = $derived(draft ?? defaultDiscordAnnouncement(org.current?.name));
  const outcome = $derived(
    discordAnnounceOutcome({
      announced: row.announcedAt !== null,
      permalink: row.announcementPermalink,
      latest: Array.last(announceStates),
    }),
  );
  const channelError = $derived(outcome.kind === "missingAccess" || outcome.kind === "channelGone");
  const unavailableChannelId = $derived(
    channelError ? Option.getOrUndefined(outcome.channelId) : undefined,
  );
  const selected = $derived(
    Array.findFirst(channels, (channel) => channel.id === pickedChannelId).pipe(
      Option.orElse(() => defaultDiscordChannel(channels)),
      Option.filter((channel) => channel.id !== unavailableChannelId),
    ),
  );
  const outcomeChannel = $derived(
    outcome.channelId.pipe(
      Option.flatMap((id) => Array.findFirst(channels, (channel) => channel.id === id)),
      Option.orElse(() => channelOfPermalink(channels, row.announcementPermalink)),
      Option.map((channel) => channelLabel(channel.name)),
    ),
  );
  const failureLine = $derived(
    isFailure(outcome.kind)
      ? FAILURE_LINES[outcome.kind](
          Option.getOrElse(outcomeChannel, () => m.chat_import_announce_fallback_channel()),
        )
      : undefined,
  );
  const sending = $derived(outcome.kind === "sending");
  const skipping = $derived(pendingSkips.length > 0);
  const canSend = $derived(Option.isSome(selected) && text.trim().length > 0 && !skipping);
  const sendLabel = $derived(
    Option.match(selected, {
      onNone: () => m.chat_import_announce_discord_send_unpicked(),
      onSome: (channel) =>
        m.chat_import_announce_discord_send({ channel: channelLabel(channel.name) }),
    }),
  );
  const sentLine = $derived(
    Option.match(outcomeChannel, {
      onNone: () => m.chat_import_announce_discord_sent_unknown_channel(),
      onSome: (channel) => m.chat_import_announce_discord_sent({ channel }),
    }),
  );

  const send = () => {
    if (Option.isNone(selected)) return;

    actions.announceDiscord({ importId: row.id, channelId: selected.value.id, text: text.trim() });
  };

  const skip = () => actions.skipDiscordAnnouncement(row.id);
</script>

{#if reviewing}
  <DiscordAnnounceSummary
    status={row.announcedAt === null ? "skipped" : "done"}
    line={row.announcedAt === null ? m.chat_import_handoff_no_announcement() : sentLine}
    messageUrl={Option.fromNullable(row.announcementPermalink)}
  />

  <StepActions
    primaryLabel={m.common_actions_continue()}
    onPrimary={onContinue}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{:else if outcome.kind === "sent"}
  <DiscordAnnounceSummary status="done" line={sentLine} messageUrl={outcome.messageUrl} />

  <StepActions
    primaryLabel={m.common_actions_continue()}
    primaryDisabled={row.wizardStep === "announce"}
    onPrimary={onContinue}
  />
{:else if channelsQuery.error}
  <p class={ERROR_LINE_CLASS} role="alert">{m.chat_import_announce_discord_load_failed()}</p>

  <StepActions
    primaryLabel={m.common_actions_try_again()}
    onPrimary={() => channelsQuery.refetch()}
    primaryDisabled={skipping}
    skippable
    skipLabel={m.chat_import_announce_skip()}
    onSkip={skip}
  />
{:else if channels.length === 0 && !channelsQuery.loading}
  <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
    {m.chat_import_announce_discord_no_channel()}
  </p>

  <StepActions
    primaryLabel={m.common_actions_continue()}
    onPrimary={skip}
    primaryLoading={skipping}
  />
{:else if channels.length > 0}
  <div class="flex flex-col gap-5">
    <DiscordAnnounceForm
      {channels}
      bind:channelId={() => Option.getOrUndefined(selected)?.id, (id) => (pickedChannelId = id)}
      bind:text={() => text, (value) => (draft = value)}
      disabled={sending}
      {unavailableChannelId}
      channelError={channelError && Option.isNone(selected) ? failureLine : undefined}
    />

    <DiscordMessagePreview {text} channel={Option.getOrUndefined(selected)} />

    {#if outcome.kind === "failed"}
      <p class={ERROR_LINE_CLASS} role="alert">{failureLine}</p>
    {/if}
  </div>

  <StepActions
    primaryLabel={sendLabel}
    onPrimary={send}
    primaryDisabled={!canSend}
    primaryLoading={sending}
    skippable
    skipLabel={m.chat_import_announce_skip()}
    onSkip={skip}
  />
{/if}
