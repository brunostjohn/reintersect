<script lang="ts">
  import type { ChatImportRow } from "$lib/components/chatImport/types";
  import type { DiscordPeopleActions } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Shimmer } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array, HashSet, Option, pipe } from "effect";
  import { watch } from "runed";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { DASHBOARD_URL } from "$lib/constants";
  import DiscordPeopleEditor from "./DiscordPeopleEditor.svelte";
  import DiscordPeopleReview from "./DiscordPeopleReview.svelte";
  import { discordJoinUrl, failedPersonIds } from "./discordPeople";
  import { confirmPeopleLabel, discordPeopleSummary, serverLabel } from "./discordPeopleCopy";
  import { DiscordPeopleDraft } from "./discordPeopleDraft.svelte";

  interface Props {
    row: ChatImportRow;
    actions: DiscordPeopleActions;
    reviewing: boolean;
    onBack: () => void;
    onContinue: () => void;
  }

  const { row, actions, reviewing, onBack, onContinue }: Props = $props();

  const peopleQuery = useZeroQuery(() => queries.chatImports.people({ importId: row.id }));

  const people = $derived(peopleQuery.current ?? []);
  const loading = $derived(peopleQuery.loading);
  const loadFailed = $derived(peopleQuery.error !== undefined);
  const ready = $derived(!(loadFailed || loading));
  const failedIds = $derived(
    HashSet.union(
      HashSet.fromIterable(failedPersonIds(people)),
      HashSet.fromIterable(
        Option.match(actions.discordPeopleResult, {
          onNone: () => [],
          onSome: ({ failures }) => Array.map(failures, ({ personId }) => personId),
        }),
      ),
    ),
  );
  const joinLinkUrl = $derived(
    pipe(
      Option.fromNullable(row.joinToken),
      Option.map((token) => discordJoinUrl({ origin: DASHBOARD_URL, token })),
      Option.orElse(() => Option.map(actions.discordPeopleResult, ({ joinUrl }) => joinUrl)),
    ),
  );

  const draft = new DiscordPeopleDraft({
    people: () => people,
    channels: () => row.channels,
    source: () => row.source,
    failedIds: () => failedIds,
  });

  const server = $derived(serverLabel(row.sourceWorkspaceName));
  const empty = $derived(draft.hereCount === draft.entries.length);
  const failureCount = $derived(
    reviewing
      ? HashSet.size(failedIds)
      : Array.filter(draft.entries, (entry) => draft.statusOf(entry) === "failed").length,
  );
  const loadingLine = $derived(
    row.personCount > 0
      ? m.chat_import_people_loading_count({ count: row.personCount })
      : m.chat_import_people_loading(),
  );
  const summary = $derived(
    discordPeopleSummary({
      recent: draft.recentCount,
      others: draft.othersCount,
      days: row.windowDays,
      source: row.source,
    }),
  );

  watch(() => $state.snapshot(people), draft.seed);

  const confirm = () =>
    actions.confirmDiscordPeople({
      importId: row.id,
      allowPersonIds: draft.allowPersonIds,
      emails: draft.emailInvites,
      memberMatches: draft.matches.pairs,
      dismissedSuggestionPersonIds: draft.matches.dismissedSuggestionPersonIds,
    });
</script>

{#if loadFailed}
  <p class="text-[13px] text-muted-foreground" role="alert">
    {m.chat_import_discord_people_load_failed()}
  </p>

  <StepActions
    primaryLabel={m.common_actions_try_again()}
    onPrimary={() => peopleQuery.refetch()}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{:else if loading}
  <div class="rounded-xl border border-border/70 px-4 py-4 sm:px-5" role="status">
    <Shimmer as="span" class="text-[13px] text-muted-foreground">{loadingLine}</Shimmer>
  </div>
{:else if reviewing}
  <DiscordPeopleReview
    {people}
    {failedIds}
    joinUrl={joinLinkUrl}
    joinLinkOff={row.joinLinkDisabledAt !== null}
  />
{:else if empty}
  <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
    {m.chat_import_discord_people_empty({ server })}
  </p>
{:else}
  <DiscordPeopleEditor {draft} />

  <p class="mt-3 text-pretty text-[13px] text-muted-foreground tabular-nums">{summary}</p>
{/if}

{#if ready && failureCount > 0}
  <p class="mt-3 text-pretty text-[13px] text-muted-foreground" role="status">
    {m.chat_import_discord_people_failures({ count: failureCount })}
  </p>
{/if}

{#if ready && reviewing}
  <StepActions
    primaryLabel={m.common_actions_continue()}
    onPrimary={onContinue}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{:else if ready}
  <StepActions
    primaryLabel={confirmPeopleLabel(draft.selectedCount)}
    onPrimary={confirm}
    primaryLoading={actions.isPending("confirmDiscordPeople")}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{/if}
