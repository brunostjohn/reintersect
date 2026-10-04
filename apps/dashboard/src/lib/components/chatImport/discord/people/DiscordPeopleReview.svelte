<script lang="ts">
  import type { ChatImportPersonRow } from "$lib/components/chatImport/types";
  import type { DiscordPersonStatus, DiscordReviewEntry } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Array, HashSet, Option } from "effect";
  import { personEmail } from "$lib/components/chatImport/people/personStatus";
  import DiscordPersonRow from "./DiscordPersonRow.svelte";
  import { matchedMemberName, reviewStatus } from "./discordPeople";
  import { discordReviewSummary } from "./discordPeopleCopy";
  import JoinLink from "./JoinLink.svelte";
  import PeopleVirtualList from "./PeopleVirtualList.svelte";

  interface Props {
    people: readonly ChatImportPersonRow[];
    failedIds: HashSet.HashSet<string>;
    joinUrl: Option.Option<string>;
    joinLinkOff: boolean;
  }

  const { people, failedIds, joinUrl, joinLinkOff }: Props = $props();

  const JOINING = ["canJoin", "waitingForLink", "emailed", "failed"] as const;

  const statusOf = (person: ChatImportPersonRow): DiscordPersonStatus => {
    const base = reviewStatus(person);

    if (base === "emailed" && HashSet.has(failedIds, person.id)) return "failed";
    if (base === "canJoin" && joinLinkOff) return "waitingForLink";

    return base;
  };

  const entries = $derived(
    Array.filter(
      Array.map(
        people,
        (person): DiscordReviewEntry => ({
          person,
          status: statusOf(person),
          email: personEmail(person),
          memberName: matchedMemberName(person),
        }),
      ),
      (entry) => entry.status !== "notComing",
    ),
  );
  const summary = $derived(
    discordReviewSummary({
      canJoin: Array.filter(entries, ({ status }) => Array.contains(JOINING, status)).length,
      emailed: Array.filter(entries, ({ status }) => status === "emailed").length,
      here: Array.filter(entries, ({ status }) => status === "alreadyHere").length,
      linkOff: joinLinkOff,
    }),
  );
</script>

<div class="flex flex-col gap-5">
  {#if joinLinkOff}
    <p class="text-[13px] text-muted-foreground">{m.chat_import_discord_people_join_link_off()}</p>
  {:else if Option.isSome(joinUrl)}
    <JoinLink url={joinUrl.value} />
  {/if}

  <div class="flex flex-col gap-3">
    {#if entries.length > 0}
      <div class="overflow-hidden rounded-xl border border-border/70">
        <PeopleVirtualList
          rows={entries}
          keyOf={(entry) => entry.person.id}
          label={m.chat_import_discord_people_list_label()}
        >
          {#snippet row(entry)}
            <DiscordPersonRow
              person={entry.person}
              status={entry.status}
              email={entry.email}
              memberName={entry.memberName}
            />
          {/snippet}
        </PeopleVirtualList>
      </div>
    {/if}

    <p class="text-[13px] text-muted-foreground tabular-nums">{summary}</p>
  </div>
</div>
