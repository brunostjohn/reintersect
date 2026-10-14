<script module lang="ts">
  import type { DirectMessageSearchResult } from "$lib/search/types";
  import type { DirectMessageStoryPerson } from "./DirectMessageRowStoryFrame.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { fn } from "storybook/test";
  import { resultKey } from "$lib/search/types";
  import DirectMessageRow from "./DirectMessageRow.svelte";
  import DirectMessageRowStoryFrame from "./DirectMessageRowStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Palette/Direct message row",
    component: DirectMessageRow,
    parameters: { layout: "fullscreen" },
  });

  const onSelect = fn();

  const person = (id: string, firstName: string, lastName: string): DirectMessageStoryPerson => ({
    id,
    user: { firstName, lastName, image: null, imageTransformedAt: null },
  });

  const ALEX = person("member-alex", "Alex", "Morgan");

  const PRIYA = person("member-priya", "Priya", "Natarajan");

  const PEOPLE = [ALEX, PRIYA];

  const FROM_ALEX: DirectMessageSearchResult = {
    key: resultKey("directMessage", "dm-contract"),
    kind: "directMessage",
    id: "dm-contract",
    title: "Venue sent the contract back with our changes.",
    context: "Alex Morgan",
    partnerId: ALEX.id,
    mine: false,
    createdAt: Date.UTC(2026, 9, 9),
    snippet: [
      { text: "Venue sent the ", highlighted: false },
      { text: "contract", highlighted: true },
      { text: " back with our changes.", highlighted: false },
    ],
  };

  const FROM_YOU: DirectMessageSearchResult = {
    key: resultKey("directMessage", "dm-signed"),
    kind: "directMessage",
    id: "dm-signed",
    title: "I'll sign the contract tonight and send it over first thing tomorrow.",
    context: "Sam Rivera",
    partnerId: PRIYA.id,
    mine: true,
    createdAt: Date.UTC(2025, 10, 4),
    snippet: [
      { text: "I'll sign the ", highlighted: false },
      { text: "contract", highlighted: true },
      { text: " tonight and send it over first thing tomorrow.", highlighted: false },
    ],
  };

  const LONG: DirectMessageSearchResult = {
    ...FROM_ALEX,
    key: resultKey("directMessage", "dm-long"),
    id: "dm-long",
    title:
      "Following up on the launch checklist: the pricing page is live, invite emails land in the inbox again, and the contract is with legal.",
    snippet: [
      {
        text: "… the pricing page is live, invite emails land in the inbox again, and the ",
        highlighted: false,
      },
      { text: "contract", highlighted: true },
      { text: " is with legal.", highlighted: false },
    ],
  };

  const UNKNOWN_PERSON: DirectMessageSearchResult = {
    ...FROM_YOU,
    key: resultKey("directMessage", "dm-gone"),
    id: "dm-gone",
    partnerId: "member-gone",
    snippet: undefined,
  };
</script>

<Story asChild name="From the other person">
  <DirectMessageRowStoryFrame people={PEOPLE}>
    <DirectMessageRow result={FROM_ALEX} {onSelect} />
  </DirectMessageRowStoryFrame>
</Story>

<Story asChild name="From you">
  <DirectMessageRowStoryFrame people={PEOPLE}>
    <DirectMessageRow result={FROM_YOU} {onSelect} />
  </DirectMessageRowStoryFrame>
</Story>

<Story asChild name="Both directions and a long message">
  <DirectMessageRowStoryFrame people={PEOPLE}>
    <DirectMessageRow result={FROM_ALEX} {onSelect} />
    <DirectMessageRow result={FROM_YOU} {onSelect} />
    <DirectMessageRow result={LONG} {onSelect} />
  </DirectMessageRowStoryFrame>
</Story>

<Story asChild name="Person no longer in the workspace">
  <DirectMessageRowStoryFrame people={PEOPLE}>
    <DirectMessageRow result={UNKNOWN_PERSON} {onSelect} />
  </DirectMessageRowStoryFrame>
</Story>

<Story asChild name="On a phone">
  <div class="w-[375px]">
    <DirectMessageRowStoryFrame people={PEOPLE}>
      <DirectMessageRow result={FROM_ALEX} {onSelect} />
      <DirectMessageRow result={FROM_YOU} {onSelect} />
      <DirectMessageRow result={LONG} {onSelect} />
    </DirectMessageRowStoryFrame>
  </div>
</Story>
