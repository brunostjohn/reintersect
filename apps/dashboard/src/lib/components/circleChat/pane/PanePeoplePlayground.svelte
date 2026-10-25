<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { PanePerson } from "./paneRows";
  import { Array } from "effect";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { PANE_CARDS } from "$lib/components/circleChat/corrections/correctionStoryFixtures";
  import { externalWaitAuthor } from "$lib/components/persons/personCardView";
  import {
    personViewFor,
    STORY_AUDIENCE,
    STORY_PROBABLE_SEAT_WAIT,
    STORY_PROCUREMENT_WAIT,
    STORY_SEAT_WAIT,
  } from "$lib/components/persons/personStoryFixtures";
  import PanePeople from "./PanePeople.svelte";
  import { panePeople, withWaitingAuthors } from "./paneRows";

  interface Props {
    probable?: boolean;
    longNames?: boolean;
    theme?: StoryTheme;
  }

  const { probable = false, longNames = false, theme }: Props = $props();

  const LONG_PROCUREMENT_WAIT = { ...STORY_PROCUREMENT_WAIT, name: "Dana Whitfield-Montgomery" };
  const LONG_STARTER_NAME = "Mira Castellanos-Okonkwo";

  const lengthenStarter = (person: PanePerson) =>
    person.started ? { ...person, author: { ...person.author, name: LONG_STARTER_NAME } } : person;

  const waits = $derived([
    probable ? STORY_PROBABLE_SEAT_WAIT : STORY_SEAT_WAIT,
    longNames ? LONG_PROCUREMENT_WAIT : STORY_PROCUREMENT_WAIT,
  ]);
  const members = $derived(
    longNames
      ? Array.map(panePeople(PANE_CARDS.doing), lengthenStarter)
      : panePeople(PANE_CARDS.doing),
  );
  const people = $derived(withWaitingAuthors(members, Array.map(waits, externalWaitAuthor)));
</script>

<ChatStoryProvider viewFor={personViewFor("ready")} {theme} width="column">
  <div class="flex w-full max-w-md min-w-0 justify-end px-4 py-6">
    <PanePeople {people} context={{ audience: STORY_AUDIENCE, waits }} />
  </div>
</ChatStoryProvider>
