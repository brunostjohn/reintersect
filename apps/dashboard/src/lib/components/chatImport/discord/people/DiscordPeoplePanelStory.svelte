<script lang="ts">
  import type { ConfirmDiscordPeopleOptions } from "$lib/components/chatImport/discord/types";
  import type { ChatImportPersonRow, ChatImportRow } from "$lib/components/chatImport/types";
  import type { ConfirmDiscordPeopleResult, PickableMember } from "./types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { Option, Predicate } from "effect";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import DiscordPeoplePanel from "./DiscordPeoplePanel.svelte";
  import { discordPeopleHeading } from "./discordPeopleCopy";
  import { STORY_WORKSPACE_MEMBERS, storyDiscordRow } from "./discordPeopleStoryFixtures";

  type StoryQueryState = "loading" | "error" | "populated";

  interface Props {
    people?: readonly ChatImportPersonRow[];
    row?: ChatImportRow;
    state?: StoryQueryState;
    members?: readonly PickableMember[];
    membersState?: StoryQueryState;
    reviewing?: boolean;
    result?: ConfirmDiscordPeopleResult;
    pending?: boolean;
    onConfirm?: (options: ConfirmDiscordPeopleOptions) => void;
  }

  const {
    people = [],
    row = storyDiscordRow(),
    state = "populated",
    members = STORY_WORKSPACE_MEMBERS,
    membersState = "populated",
    reviewing = false,
    result,
    pending = false,
    onConfirm,
  }: Props = $props();

  const viewOf = (queryState: StoryQueryState, rows: readonly unknown[]) => {
    if (queryState === "loading") return { current: [], details: UNKNOWN };
    if (queryState === "error") return { current: [], details: ERRORED };

    return { current: rows, details: COMPLETE };
  };

  const NO_MEMBERS: readonly PickableMember[] = [];

  const firstPage = (args: unknown) => Predicate.hasProperty(args, "start") && args.start === null;

  setStoryZero((queryName, args) => {
    if (queryName === "chatImports.people") return viewOf(state, people);
    if (queryName === "orgs.memberPage")
      return viewOf(membersState, firstPage(args) ? members : NO_MEMBERS);

    return { current: undefined, details: COMPLETE };
  });

  setContext("onboardingFlow", { canAdvance: true });
  setIsPhoneContext();

  const actions = untrack(() => ({
    confirmDiscordPeople: (options: ConfirmDiscordPeopleOptions) => onConfirm?.(options),
    discordPeopleResult: Option.fromNullable(result),
    isPending: () => pending,
  }));
  const heading = $derived(
    discordPeopleHeading({
      source: row.source,
      reviewing,
      joinLinkOff: row.joinLinkDisabledAt !== null,
    }),
  );
</script>

<div class="w-full max-w-2xl bg-background p-4 text-foreground">
  <div class="mb-8 flex flex-col gap-2">
    <h1 class="text-balance text-2xl font-semibold leading-tight tracking-[-0.02em]">
      {heading.title}
    </h1>
    <p class="text-pretty text-sm leading-relaxed text-muted-foreground">{heading.description}</p>
  </div>

  <DiscordPeoplePanel
    {row}
    {actions}
    {reviewing}
    onBack={() => undefined}
    onContinue={() => undefined}
  />
</div>
