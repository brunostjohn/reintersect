<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import DiscordPeoplePanelStory from "./DiscordPeoplePanelStory.svelte";
  import {
    STORY_CONFIRM_FAILED,
    STORY_CONFIRMED,
    STORY_DISCORD_LARGE,
    STORY_DISCORD_LARGE_CHANNELS,
    STORY_DISCORD_PEOPLE,
    STORY_DISCORD_REVIEWED,
    STORY_DISCORD_SOLO,
    STORY_DISCORD_SUGGESTED,
    STORY_JOIN_TOKEN,
    storyDiscordRow,
  } from "./discordPeopleStoryFixtures";

  const PHONE = { viewport: { value: "mobile2", isRotated: false } } as const;

  const PICKER_TIMEOUT = 3000;

  const overlays = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body);

  const settleFocus = (canvasElement: HTMLElement) => {
    const active = canvasElement.ownerDocument.activeElement;

    if (active instanceof HTMLElement) active.blur();
  };

  const openMenu = async (canvasElement: HTMLElement, name: string) =>
    userEvent.click(
      await within(canvasElement).findByRole("button", { name: `Options for ${name}` }),
    );

  const showFilter = async (canvasElement: HTMLElement, filter: string) => {
    await userEvent.click(await within(canvasElement).findByText(filter, { selector: "button" }));
    settleFocus(canvasElement);
  };

  const search = async (canvasElement: HTMLElement, query: string) =>
    userEvent.type(await within(canvasElement).findByRole("searchbox"), query);

  const openPicker = async (canvasElement: HTMLElement, name: string) => {
    await openMenu(canvasElement, name);
    await userEvent.click(await overlays(canvasElement).findByText("Already on Reintersect"));
    await overlays(canvasElement).findByText(
      `Who is ${name} on Reintersect?`,
      {},
      { timeout: PICKER_TIMEOUT },
    );
  };

  const matchMember = async (canvasElement: HTMLElement, name: string, member: string) => {
    await openPicker(canvasElement, name);

    const members = await overlays(canvasElement).findByRole("list", {
      name: "Workspace members",
    });

    await userEvent.click(within(members).getByRole("button", { name: new RegExp(member) }));
  };

  const press = async (canvasElement: HTMLElement, name: string) => {
    await userEvent.click(await within(canvasElement).findByRole("button", { name }));
    settleFocus(canvasElement);
  };

  const pickFromDrawer = async (canvasElement: HTMLElement, name: string, action: string) => {
    await openMenu(canvasElement, name);

    const drawer = await overlays(canvasElement).findByRole("dialog", {
      name: `Options for ${name}`,
    });

    await userEvent.click(within(drawer).getByRole("button", { name: action }));
  };

  const reviewMixed = async (canvasElement: HTMLElement) => {
    await press(canvasElement, "Accept that Grace Hopper is Grace Brewster Hopper");
    await press(canvasElement, "Not this person, [TTV] linus ✦ isn't Linus Park");
  };

  const reviewMixedOnPhone = async (canvasElement: HTMLElement) => {
    await pickFromDrawer(canvasElement, "Grace Hopper", "Accept");
    await pickFromDrawer(canvasElement, "[TTV] linus ✦", "Not this person");
    settleFocus(canvasElement);
  };

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/People panel",
    component: DiscordPeoplePanelStory,
  });
</script>

<Story
  name="Populated"
  args={{ people: STORY_DISCORD_PEOPLE }}
  play={async ({ canvasElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("checkbox", { name: "Let Margaret Hamilton join" }),
    );
    settleFocus(canvasElement);
  }}
/>

<Story name="Posted recently" args={{ people: STORY_DISCORD_PEOPLE }} />

<Story
  name="Everyone else"
  args={{ people: STORY_DISCORD_PEOPLE }}
  play={({ canvasElement }) => showFilter(canvasElement, "Everyone else")}
/>

<Story
  name="Bulk select everyone else"
  args={{ people: STORY_DISCORD_PEOPLE }}
  play={async ({ canvasElement }) => {
    await showFilter(canvasElement, "Everyone else");
    await userEvent.click(
      await within(canvasElement).findByRole("checkbox", { name: "Select everyone shown" }),
    );
    settleFocus(canvasElement);
  }}
/>

<Story
  name="Search with no results"
  args={{ people: STORY_DISCORD_PEOPLE }}
  play={({ canvasElement }) => search(canvasElement, "quarterly")}
/>

<Story
  name="Search matches elsewhere"
  args={{ people: STORY_DISCORD_PEOPLE }}
  play={({ canvasElement }) => search(canvasElement, "hedy")}
/>

<Story
  name="Row menu open"
  args={{ people: STORY_DISCORD_PEOPLE }}
  play={({ canvasElement }) => openMenu(canvasElement, "Alan Turing")}
/>

<Story
  name="Row menu with email"
  args={{ people: STORY_DISCORD_PEOPLE }}
  play={({ canvasElement }) => openMenu(canvasElement, "Grace Hopper")}
/>

<Story
  name="Add email dialog"
  args={{ people: STORY_DISCORD_PEOPLE }}
  play={async ({ canvasElement }) => {
    await openMenu(canvasElement, "Alan Turing");
    await userEvent.click(
      await overlays(canvasElement).findByRole("menuitem", { name: "Add email" }),
    );
  }}
/>

<Story
  name="Email added"
  args={{ people: STORY_DISCORD_PEOPLE }}
  play={async ({ canvasElement }) => {
    await openMenu(canvasElement, "Alan Turing");
    await userEvent.click(
      await overlays(canvasElement).findByRole("menuitem", { name: "Add email" }),
    );
    await userEvent.type(
      await overlays(canvasElement).findByRole("textbox", { name: "Email" }),
      "alan@bletchley.dev{Enter}",
    );
  }}
/>

<Story name="Nobody else" args={{ people: STORY_DISCORD_SOLO }} />

<Story name="Loading" args={{ state: "loading" }} />

<Story name="Load failed" args={{ state: "error" }} />

<Story name="Confirming" args={{ people: STORY_DISCORD_PEOPLE, pending: true }} />

<Story
  name="Confirm failure"
  args={{ people: STORY_DISCORD_PEOPLE, result: STORY_CONFIRM_FAILED }}
/>

<Story
  name="Reviewing with join link"
  args={{
    people: STORY_DISCORD_REVIEWED,
    reviewing: true,
    result: STORY_CONFIRMED,
    row: storyDiscordRow({ wizardStep: "announce", peopleConfirmedAt: 1 }),
  }}
/>

<Story
  name="Reviewing with the link off"
  args={{
    people: STORY_DISCORD_REVIEWED,
    reviewing: true,
    row: storyDiscordRow({
      wizardStep: "announce",
      peopleConfirmedAt: 1,
      joinToken: STORY_JOIN_TOKEN,
      joinLinkDisabledAt: 1,
    }),
  }}
/>

<Story
  name="Archive import"
  args={{ people: STORY_DISCORD_PEOPLE, row: storyDiscordRow({ source: "export" }) }}
/>

<Story
  name="Five thousand people"
  args={{
    people: STORY_DISCORD_LARGE,
    row: storyDiscordRow({ personCount: STORY_DISCORD_LARGE.length, channels: STORY_DISCORD_LARGE_CHANNELS }),
  }}
/>

<Story name="Phone width" args={{ people: STORY_DISCORD_PEOPLE }} globals={PHONE} />

<Story
  name="Phone row drawer"
  args={{ people: STORY_DISCORD_PEOPLE }}
  globals={PHONE}
  play={({ canvasElement }) => openMenu(canvasElement, "Grace Hopper")}
/>

<Story
  name="Phone reviewing"
  args={{
    people: STORY_DISCORD_REVIEWED,
    reviewing: true,
    result: STORY_CONFIRMED,
    row: storyDiscordRow({ wizardStep: "announce", peopleConfirmedAt: 1 }),
  }}
  globals={PHONE}
/>

<Story
  name="Already on Reintersect picker"
  args={{ people: STORY_DISCORD_PEOPLE }}
  play={({ canvasElement }) => openPicker(canvasElement, "Alan Turing")}
/>

<Story
  name="Matched by admin"
  args={{ people: STORY_DISCORD_PEOPLE }}
  play={async ({ canvasElement }) => {
    await matchMember(canvasElement, "Alan Turing", "Alan Turing");
    settleFocus(canvasElement);
  }}
/>

<Story
  name="Matched row menu"
  args={{ people: STORY_DISCORD_PEOPLE }}
  play={async ({ canvasElement }) => {
    await matchMember(canvasElement, "Grace Hopper", "Grace Brewster Hopper");
    await openMenu(canvasElement, "Grace Hopper");
  }}
/>

<Story
  name="Picker loading"
  args={{ people: STORY_DISCORD_PEOPLE, membersState: "loading" }}
  play={({ canvasElement }) => openPicker(canvasElement, "Alan Turing")}
/>

<Story
  name="Picker load failed"
  args={{ people: STORY_DISCORD_PEOPLE, membersState: "error" }}
  play={({ canvasElement }) => openPicker(canvasElement, "Alan Turing")}
/>

<Story
  name="Phone picker"
  args={{ people: STORY_DISCORD_PEOPLE }}
  globals={PHONE}
  play={({ canvasElement }) => openPicker(canvasElement, "Alan Turing")}
/>

<Story name="Suggestions pending" args={{ people: STORY_DISCORD_SUGGESTED }} />

<Story
  name="Suggestions accepted"
  args={{ people: STORY_DISCORD_SUGGESTED }}
  play={({ canvasElement }) => press(canvasElement, "Accept all")}
/>

<Story
  name="Suggestions mixed"
  args={{ people: STORY_DISCORD_SUGGESTED }}
  play={({ canvasElement }) => reviewMixed(canvasElement)}
/>

<Story
  name="Suggested filter"
  args={{ people: STORY_DISCORD_SUGGESTED }}
  play={async ({ canvasElement }) => {
    await reviewMixed(canvasElement);
    await press(canvasElement, "Review");
  }}
/>

<Story
  name="Suggestion row menu"
  args={{ people: STORY_DISCORD_SUGGESTED }}
  play={({ canvasElement }) => openMenu(canvasElement, "Grace Hopper")}
/>

<Story
  name="Accepted suggestion row menu"
  args={{ people: STORY_DISCORD_SUGGESTED }}
  play={async ({ canvasElement }) => {
    await press(canvasElement, "Accept that Grace Hopper is Grace Brewster Hopper");
    await openMenu(canvasElement, "Grace Hopper");
  }}
/>

<Story
  name="Phone suggestions pending"
  args={{ people: STORY_DISCORD_SUGGESTED }}
  globals={PHONE}
/>

<Story
  name="Phone suggestions accepted"
  args={{ people: STORY_DISCORD_SUGGESTED }}
  globals={PHONE}
  play={({ canvasElement }) => press(canvasElement, "Accept all")}
/>

<Story
  name="Phone suggestions mixed"
  args={{ people: STORY_DISCORD_SUGGESTED }}
  globals={PHONE}
  play={({ canvasElement }) => reviewMixedOnPhone(canvasElement)}
/>

<Story
  name="Phone suggested filter"
  args={{ people: STORY_DISCORD_SUGGESTED }}
  globals={PHONE}
  play={({ canvasElement }) => press(canvasElement, "Review")}
/>

<Story
  name="Phone suggestion drawer"
  args={{ people: STORY_DISCORD_SUGGESTED }}
  globals={PHONE}
  play={({ canvasElement }) => openMenu(canvasElement, "Grace Hopper")}
/>
