<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { userEvent, within } from "storybook/test";
  import PeoplePanelStory from "./PeoplePanelStory.svelte";
  import {
    STORY_PEOPLE_GUESTS,
    STORY_PEOPLE_LARGE,
    STORY_PEOPLE_MANY,
    STORY_PEOPLE_MIXED,
    STORY_PEOPLE_REVIEWED,
    STORY_PEOPLE_SOLO,
    STORY_PEOPLE_SUGGESTED,
  } from "./peopleStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/People panel",
    component: PeoplePanelStory,
  });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  const PHONE = { viewport: { value: "mobile2", isRotated: false } } as const;

  const settleFocus = (canvasElement: HTMLElement) => {
    const active = canvasElement.ownerDocument.activeElement;

    if (active instanceof HTMLElement) active.blur();
  };

  const press = async (canvasElement: HTMLElement, name: string) => {
    await userEvent.click(await within(canvasElement).findByRole("button", { name }));
    settleFocus(canvasElement);
  };

  const openMenu = async (canvasElement: HTMLElement, name: string) =>
    userEvent.click(
      await within(canvasElement).findByRole("button", { name: `Options for ${name}` }),
    );

  const pickFromDrawer = async (canvasElement: HTMLElement, name: string, action: string) => {
    await openMenu(canvasElement, name);

    const drawer = await within(canvasElement.ownerDocument.body).findByRole("dialog", {
      name: `Options for ${name}`,
    });

    await userEvent.click(within(drawer).getByRole("button", { name: action }));
  };

  const reviewMixed = async (canvasElement: HTMLElement) => {
    await press(canvasElement, "Accept that Grace Hopper is Grace Brewster Hopper");
    await press(canvasElement, "Not this person, Alan Turing isn't Alan Turing");
  };

  const reviewMixedOnPhone = async (canvasElement: HTMLElement) => {
    await pickFromDrawer(canvasElement, "Grace Hopper", "Accept");
    await pickFromDrawer(canvasElement, "Alan Turing", "Not this person");
    settleFocus(canvasElement);
  };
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

<Story asChild name="2,000 people" exportName="TwoThousandPeople">
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_LARGE} />
  </QueryClientProvider>
</Story>

<Story asChild name="Phone 2,000 people" exportName="PhoneTwoThousandPeople" globals={PHONE}>
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_LARGE} />
  </QueryClientProvider>
</Story>

<Story asChild name="Reviewing">
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_REVIEWED} reviewing />
  </QueryClientProvider>
</Story>

<Story asChild name="Suggestions pending">
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_SUGGESTED} />
  </QueryClientProvider>
</Story>

<Story
  asChild
  name="Suggestions accepted"
  play={({ canvasElement }) => press(canvasElement, "Accept all")}
>
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_SUGGESTED} />
  </QueryClientProvider>
</Story>

<Story asChild name="Suggestions mixed" play={({ canvasElement }) => reviewMixed(canvasElement)}>
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_SUGGESTED} />
  </QueryClientProvider>
</Story>

<Story
  asChild
  name="Suggested filter"
  play={async ({ canvasElement }) => {
    await reviewMixed(canvasElement);
    await press(canvasElement, "Review");
  }}
>
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_SUGGESTED} />
  </QueryClientProvider>
</Story>

<Story
  asChild
  name="Accepted row menu"
  play={async ({ canvasElement }) => {
    await press(canvasElement, "Accept that Grace Hopper is Grace Brewster Hopper");
    await openMenu(canvasElement, "Grace Hopper");
  }}
>
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_SUGGESTED} />
  </QueryClientProvider>
</Story>

<Story asChild name="Phone suggestions pending" globals={PHONE}>
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_SUGGESTED} />
  </QueryClientProvider>
</Story>

<Story
  asChild
  name="Phone suggestions accepted"
  globals={PHONE}
  play={({ canvasElement }) => press(canvasElement, "Accept all")}
>
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_SUGGESTED} />
  </QueryClientProvider>
</Story>

<Story
  asChild
  name="Phone suggestions mixed"
  globals={PHONE}
  play={({ canvasElement }) => reviewMixedOnPhone(canvasElement)}
>
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_SUGGESTED} />
  </QueryClientProvider>
</Story>

<Story
  asChild
  name="Phone suggested filter"
  globals={PHONE}
  play={({ canvasElement }) => press(canvasElement, "Review")}
>
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_SUGGESTED} />
  </QueryClientProvider>
</Story>

<Story
  asChild
  name="Phone suggestion drawer"
  globals={PHONE}
  play={({ canvasElement }) => openMenu(canvasElement, "Grace Hopper")}
>
  <QueryClientProvider client={queryClient}>
    <PeoplePanelStory people={STORY_PEOPLE_SUGGESTED} />
  </QueryClientProvider>
</Story>
