<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import PeoplePanelStory from "./PeoplePanelStory.svelte";
  import {
    STORY_PEOPLE_GUESTS,
    STORY_PEOPLE_MANY,
    STORY_PEOPLE_MIXED,
    STORY_PEOPLE_REVIEWED,
    STORY_PEOPLE_SOLO,
  } from "./peopleStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/People panel",
    component: PeoplePanelStory,
  });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
</script>

<Story asChild name="Loading">
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory state="loading" />
  </QueryClientProvider>
</Story>

<Story asChild name="Error">
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory state="error" />
  </QueryClientProvider>
</Story>

<Story asChild name="Empty">
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_SOLO} />
  </QueryClientProvider>
</Story>

<Story asChild name="Mixed">
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_MIXED} />
  </QueryClientProvider>
</Story>

<Story asChild name="Guests">
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_GUESTS} />
  </QueryClientProvider>
</Story>

<Story asChild name="Long list" exportName="LongList">
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_MANY} />
  </QueryClientProvider>
</Story>

<Story asChild name="Reviewing">
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_REVIEWED} reviewing />
  </QueryClientProvider>
</Story>
