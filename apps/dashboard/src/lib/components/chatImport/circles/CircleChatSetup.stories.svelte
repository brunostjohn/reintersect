<script module lang="ts">
  import type { CirclesDraft } from "./circlesDraft.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Option } from "effect";
  import { userEvent, within } from "storybook/test";
  import CirclesWorkbenchStory from "./CirclesWorkbenchStory.svelte";
  import {
    CHAT_ANNOUNCEMENTS,
    CHAT_CUSTOMERS,
    CHAT_DESIGN,
    CHAT_ENGINEERING,
    CHAT_EXISTING_CIRCLES,
    CHAT_LEADERSHIP_ID,
    CHAT_RELEASES,
    CHAT_RESEARCH_ID,
    CHAT_STORY_SOURCE,
    intoExisting,
  } from "./chatCirclesFixtures";
  import { STORY_CHANNELS, STORY_GROUPS, STORY_WINDOW_DAYS } from "./circlesStoryFixtures";

  const ARCHIVE_SOURCE = {
    groups: STORY_GROUPS,
    channels: STORY_CHANNELS,
    windowDays: STORY_WINDOW_DAYS,
  };

  const sendInto = (key: string, teamId: string) => (draft: CirclesDraft) => {
    draft.setDestination(key, Option.fromNullable(intoExisting(teamId)));
  };

  const makeConversationsOnly = (draft: CirclesDraft) => {
    draft.setKind(CHAT_ENGINEERING.key, "posts");
  };

  const openDestinations = async (canvasElement: HTMLElement) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: /^Where .+ goes$/ }),
    );
  };

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Circle chat setup",
    component: CirclesWorkbenchStory,
    args: { source: CHAT_STORY_SOURCE, existingCircles: CHAT_EXISTING_CIRCLES },
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: {
        state: {
          page: { url: new URL("https://app.reintersect.com/onboarding/slack?step=circles") },
        },
      },
    },
  });
</script>

<Story name="Chat circle" args={{ initial: { view: CHAT_ENGINEERING } }} />

<Story name="Conversations only" args={{ initial: { view: CHAT_ANNOUNCEMENTS } }} />

<Story
  name="Changed to conversations only"
  args={{ initial: { view: CHAT_ENGINEERING }, prepare: makeConversationsOnly }}
/>

<Story name="Into an existing chat circle" args={{ initial: { view: CHAT_DESIGN } }} />

<Story name="Into an existing conversations circle" args={{ initial: { view: CHAT_RELEASES } }} />

<Story name="Existing circle passed over" args={{ initial: { view: CHAT_CUSTOMERS } }} />

<Story
  name="Into a private circle"
  args={{
    initial: { view: CHAT_CUSTOMERS },
    prepare: sendInto(CHAT_CUSTOMERS.key, CHAT_LEADERSHIP_ID),
  }}
/>

<Story
  name="Into a circle you are not in"
  args={{
    initial: { view: CHAT_ENGINEERING },
    prepare: sendInto(CHAT_ENGINEERING.key, CHAT_RESEARCH_ID),
  }}
/>

<Story
  name="Private channel into a public circle"
  args={{
    initial: { view: CHAT_CUSTOMERS },
    prepare: sendInto(CHAT_CUSTOMERS.key, CHAT_RESEARCH_ID),
  }}
/>

<Story
  name="Picking a circle"
  args={{ initial: { view: CHAT_ENGINEERING } }}
  play={({ canvasElement }) => openDestinations(canvasElement)}
/>

<Story
  name="No circles to pick"
  args={{ initial: { view: CHAT_ENGINEERING }, existingCircles: [] }}
  play={({ canvasElement }) => openDestinations(canvasElement)}
/>

<Story name="Read only once created" args={{ initial: { view: CHAT_DESIGN }, editable: false }} />

<Story name="Import without chat" args={{ source: ARCHIVE_SOURCE, existingCircles: [] }} />
