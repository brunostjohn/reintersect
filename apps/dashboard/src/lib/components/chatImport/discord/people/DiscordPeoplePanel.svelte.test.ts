import type { ConfirmDiscordPeopleOptions } from "$lib/components/chatImport/discord/types";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubRowViewport } from "$lib/components/chatImport/circles/workbenchTestHarness";
import DiscordPeoplePanelStory from "./DiscordPeoplePanelStory.svelte";
import {
  STORY_CONFIRM_FAILED,
  STORY_DISCORD_PEOPLE,
  STORY_DISCORD_REVIEWED,
  STORY_DISCORD_SOLO,
  STORY_DISCORD_SUGGESTED,
  STORY_JOIN_TOKEN,
  storyDiscordRow,
} from "./discordPeopleStoryFixtures";

vi.mock("$app/state", () => ({
  page: { url: new URL("https://app.reintersect.com/onboarding/discord?step=people") },
}));

vi.mock("$lib/components/zero", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/components/zero")>()),
  ZeroVirtualList: (await import("./MemberPickerListFixture.test.svelte")).default,
}));

stubRowViewport();

afterEach(cleanup);

const list = () => screen.getByRole("list", { name: "People from Discord" });

const rowOf = (name: string) => {
  const row = within(list()).getAllByText(name)[0]?.closest("li") ?? null;

  if (row === null) throw new Error(`no row for ${name}`);
  return within(row);
};

describe("DiscordPeoplePanel", () => {
  it("lets the recent posters join and says who else is in the server", () => {
    render(DiscordPeoplePanelStory, { people: STORY_DISCORD_PEOPLE });

    expect(screen.getByRole("button", { name: "Let 6 people join" })).not.toBeNull();
    expect(
      screen.getByText("7 people posted in the last 90 days. 4 others are in the server."),
    ).not.toBeNull();
    expect(rowOf("Ada Lovelace").getAllByText("Already here")).not.toHaveLength(0);
    expect(rowOf("Alan Turing").getAllByText("Can join with Discord")).not.toHaveLength(0);
    expect(rowOf("Grace Hopper").getAllByText("grace@hopper.dev")).not.toHaveLength(0);
  });

  it("confirms the picked people and their typed emails", async () => {
    const onConfirm = vi.fn<(options: ConfirmDiscordPeopleOptions) => void>();

    render(DiscordPeoplePanelStory, { people: STORY_DISCORD_PEOPLE, onConfirm });

    await fireEvent.click(screen.getByRole("checkbox", { name: "Let Margaret Hamilton join" }));
    await fireEvent.click(screen.getByRole("button", { name: "Let 5 people join" }));

    expect(onConfirm).toHaveBeenCalledWith({
      importId: "import-story",
      allowPersonIds: ["alan", "grace", "katherine", "linus", "radia"],
      emails: [{ personId: "grace", email: "grace@hopper.dev" }],
      memberMatches: [],
      dismissedSuggestionPersonIds: [],
    });
  });

  it("adds an email from a row's menu and sends it with the confirmation", async () => {
    const onConfirm = vi.fn<(options: ConfirmDiscordPeopleOptions) => void>();

    render(DiscordPeoplePanelStory, { people: STORY_DISCORD_PEOPLE, onConfirm });

    await fireEvent.contextMenu(rowOf("Alan Turing").getByText("Alan Turing"), {
      clientX: 120,
      clientY: 80,
    });

    const menu = await screen.findByRole("menu", { name: "Options for Alan Turing" });

    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent?.trim()),
    ).toEqual(["Already on Reintersect", "Add email"]);

    await fireEvent.click(within(menu).getByRole("menuitem", { name: "Add email" }));

    const field = await screen.findByRole("textbox", { name: "Email" });

    await fireEvent.input(field, { target: { value: "alan@" } });
    await fireEvent.submit(field);

    expect(screen.getByText("Enter a full email address, like name@company.com.")).not.toBeNull();

    await fireEvent.input(field, { target: { value: "alan@bletchley.dev" } });
    await fireEvent.submit(field);
    await vi.waitFor(() =>
      expect(rowOf("Alan Turing").getAllByText("alan@bletchley.dev")).not.toHaveLength(0),
    );

    await fireEvent.click(screen.getByRole("button", { name: "Let 6 people join" }));

    expect(onConfirm.mock.calls[0]?.[0].emails).toEqual([
      { personId: "alan", email: "alan@bletchley.dev" },
      { personId: "grace", email: "grace@hopper.dev" },
    ]);
  });

  it("offers to change or remove an email that is already there", async () => {
    render(DiscordPeoplePanelStory, { people: STORY_DISCORD_PEOPLE });

    await fireEvent.click(screen.getByRole("button", { name: "Options for Grace Hopper" }));

    const menu = await screen.findByRole("menu", { name: "Options for Grace Hopper" });

    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent?.trim()),
    ).toEqual(["Already on Reintersect", "Change email", "Remove email"]);

    await fireEvent.click(within(menu).getByRole("menuitem", { name: "Remove email" }));

    await vi.waitFor(() =>
      expect(rowOf("Grace Hopper").queryByText("grace@hopper.dev")).toBeNull(),
    );
    expect(rowOf("Grace Hopper").getAllByText("Can join with Discord")).not.toHaveLength(0);
  });

  it("pairs someone with a workspace member and sends the pairing with the confirmation", async () => {
    const onConfirm = vi.fn<(options: ConfirmDiscordPeopleOptions) => void>();

    render(DiscordPeoplePanelStory, { people: STORY_DISCORD_PEOPLE, onConfirm });

    await fireEvent.click(screen.getByRole("button", { name: "Options for Grace Hopper" }));
    await fireEvent.click(
      within(await screen.findByRole("menu", { name: "Options for Grace Hopper" })).getByRole(
        "menuitem",
        { name: "Already on Reintersect" },
      ),
    );

    const members = await screen.findByRole("list", { name: "Workspace members" });

    expect(screen.getByText("Who is Grace Hopper on Reintersect?")).not.toBeNull();

    const ada = within(members).getByRole("button", { name: /Ada Lovelace/ });

    expect(ada.hasAttribute("disabled")).toBe(true);
    expect(within(ada).getByText("Already paired")).not.toBeNull();

    await fireEvent.click(within(members).getByRole("button", { name: /Grace Brewster Hopper/ }));
    await vi.waitFor(() =>
      expect(
        rowOf("Grace Hopper").getAllByText("On Reintersect as Grace Brewster Hopper"),
      ).not.toHaveLength(0),
    );

    expect(rowOf("Grace Hopper").getAllByText("Already here")).not.toHaveLength(0);
    expect(rowOf("Grace Hopper").queryByRole("checkbox")).toBeNull();
    expect(rowOf("Grace Hopper").queryByText("grace@hopper.dev")).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Let 5 people join" }));

    expect(onConfirm).toHaveBeenCalledWith({
      importId: "import-story",
      allowPersonIds: ["alan", "katherine", "linus", "margaret", "radia"],
      emails: [],
      memberMatches: [{ personId: "grace", memberId: "m-grace" }],
      dismissedSuggestionPersonIds: [],
    });
  });

  it("clears a pairing with Not this person", async () => {
    render(DiscordPeoplePanelStory, { people: STORY_DISCORD_PEOPLE });

    await fireEvent.click(screen.getByRole("button", { name: "Options for Alan Turing" }));
    await fireEvent.click(
      within(await screen.findByRole("menu", { name: "Options for Alan Turing" })).getByRole(
        "menuitem",
        { name: "Already on Reintersect" },
      ),
    );
    await fireEvent.click(
      within(await screen.findByRole("list", { name: "Workspace members" })).getByRole("button", {
        name: /Alan Turing/,
      }),
    );
    await vi.waitFor(() =>
      expect(rowOf("Alan Turing").getAllByText("On Reintersect as Alan Turing")).not.toHaveLength(
        0,
      ),
    );

    await fireEvent.click(screen.getByRole("button", { name: "Options for Alan Turing" }));

    const menu = await screen.findByRole("menu", { name: "Options for Alan Turing" });

    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent?.trim()),
    ).toEqual(["Not this person"]);

    await fireEvent.click(within(menu).getByRole("menuitem", { name: "Not this person" }));

    await vi.waitFor(() =>
      expect(rowOf("Alan Turing").queryAllByText("On Reintersect as Alan Turing")).toHaveLength(0),
    );
    expect(rowOf("Alan Turing").getAllByText("Can join with Discord")).not.toHaveLength(0);
  });

  it("offers to show matches hiding behind the other filter", async () => {
    render(DiscordPeoplePanelStory, { people: STORY_DISCORD_PEOPLE });

    await fireEvent.input(screen.getByRole("searchbox"), { target: { value: "hedy" } });
    await fireEvent.click(screen.getByRole("button", { name: "See 1 match in Everyone else" }));

    expect(rowOf("Hedy Lamarr").getAllByText("Not coming")).not.toHaveLength(0);
  });

  it("marks email invites that did not send", () => {
    render(DiscordPeoplePanelStory, { people: STORY_DISCORD_PEOPLE, result: STORY_CONFIRM_FAILED });

    expect(rowOf("Grace Hopper").getAllByText("Invite didn't send")).not.toHaveLength(0);
    expect(
      screen.getByText("1 email invite didn't send. They can still join with Discord."),
    ).not.toBeNull();
  });

  it("stays calm when nobody else needs to join", () => {
    render(DiscordPeoplePanelStory, { people: STORY_DISCORD_SOLO });

    expect(
      screen.getByText(
        "Nobody else from Hopper Labs to bring over. You can add people later from Settings.",
      ),
    ).not.toBeNull();
    expect(screen.getByRole("button", { name: "Continue" })).not.toBeNull();
  });

  it("shows the join link and who can join while reviewing", () => {
    render(DiscordPeoplePanelStory, {
      people: STORY_DISCORD_REVIEWED,
      reviewing: true,
      row: storyDiscordRow({ wizardStep: "announce", joinToken: STORY_JOIN_TOKEN }),
    });

    expect(screen.getByText(new RegExp(`/auth/join/${STORY_JOIN_TOKEN}$`))).not.toBeNull();
    expect(screen.getByRole("button", { name: "Copy link" })).not.toBeNull();
    expect(
      screen.getByText(
        "5 people can join with Discord. 1 also got an email invite. 1 is already here.",
      ),
    ).not.toBeNull();
    expect(within(list()).queryByText("Barbara Liskov")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("offers a retry and a way back when people fail to load", () => {
    render(DiscordPeoplePanelStory, { state: "error" });

    expect(screen.getByRole("alert").textContent).toContain(
      "We couldn't load the people from your server.",
    );
    expect(screen.getByRole("button", { name: "Try again" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Back" })).not.toBeNull();
  });

  it("lets the picker retry and locks its search when members fail to load", async () => {
    render(DiscordPeoplePanelStory, { people: STORY_DISCORD_PEOPLE, membersState: "error" });

    await fireEvent.click(screen.getByRole("button", { name: "Options for Alan Turing" }));
    await fireEvent.click(
      within(await screen.findByRole("menu", { name: "Options for Alan Turing" })).getByRole(
        "menuitem",
        { name: "Already on Reintersect" },
      ),
    );

    expect(
      (await screen.findByRole("searchbox", { name: "Search by name or email" })).hasAttribute(
        "disabled",
      ),
    ).toBe(true);
    expect(screen.getByRole("button", { name: "Try again" })).not.toBeNull();
  });

  it("says who can join once the link is back on while it is off", () => {
    render(DiscordPeoplePanelStory, {
      people: STORY_DISCORD_REVIEWED,
      reviewing: true,
      row: storyDiscordRow({ wizardStep: "announce", joinLinkDisabledAt: 1 }),
    });

    expect(rowOf("Alan Turing").getAllByText("Can join once the link is on")).not.toHaveLength(0);
    expect(within(list()).queryByText("Can join with Discord")).toBeNull();
    expect(
      screen.getByText(
        "5 people can join with Discord once the link is back on. 1 also got an email invite. 1 is already here.",
      ),
    ).not.toBeNull();
  });

  it("sends accepted suggestions as pairings and rejected ones as dismissals", async () => {
    const onConfirm = vi.fn<(options: ConfirmDiscordPeopleOptions) => void>();

    render(DiscordPeoplePanelStory, { people: STORY_DISCORD_SUGGESTED, onConfirm });

    expect(screen.getByText("5 people look like they're already on Reintersect.")).not.toBeNull();
    expect(rowOf("Grace Hopper").getAllByText("Looks like Grace Brewster Hopper")).not.toHaveLength(
      0,
    );

    await fireEvent.click(
      screen.getByRole("button", { name: "Accept that Grace Hopper is Grace Brewster Hopper" }),
    );
    await fireEvent.click(
      screen.getByRole("button", { name: "Not this person, Alan Turing isn't Alan Turing" }),
    );

    await vi.waitFor(() =>
      expect(
        rowOf("Grace Hopper").getAllByText("On Reintersect as Grace Brewster Hopper"),
      ).not.toHaveLength(0),
    );
    expect(rowOf("Alan Turing").queryByText("Looks like Alan Turing")).toBeNull();
    expect(screen.getByText("3 people look like they're already on Reintersect.")).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Let 5 people join" }));

    expect(onConfirm).toHaveBeenCalledWith({
      importId: "import-story",
      allowPersonIds: ["alan", "katherine", "linus", "margaret", "radia"],
      emails: [],
      memberMatches: [{ personId: "grace", memberId: "m-grace" }],
      dismissedSuggestionPersonIds: ["alan"],
    });
  });

  it("accepts every suggestion from the bar and leaves the rest to confirm", async () => {
    const onConfirm = vi.fn<(options: ConfirmDiscordPeopleOptions) => void>();

    render(DiscordPeoplePanelStory, { people: STORY_DISCORD_SUGGESTED, onConfirm });

    await fireEvent.click(screen.getByRole("button", { name: "Review" }));

    expect(
      within(list())
        .getAllByRole("listitem")
        .map((item) => item.textContent?.includes("Looks like")),
    ).toEqual([true, true, true, true, true]);
    expect(screen.queryByRole("button", { name: "Review" })).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Accept all" }));

    await vi.waitFor(() =>
      expect(screen.queryByText(/look like they're already on Reintersect/)).toBeNull(),
    );

    await fireEvent.click(screen.getByRole("button", { name: "Let 2 people join" }));

    expect(onConfirm.mock.calls[0]?.[0].memberMatches).toEqual([
      { personId: "alan", memberId: "m-alan" },
      { personId: "grace", memberId: "m-grace" },
      { personId: "linus", memberId: "m-linus" },
      { personId: "margaret", memberId: "m-margaret" },
      { personId: "barbara", memberId: "m-barbara" },
    ]);
    expect(onConfirm.mock.calls[0]?.[0].dismissedSuggestionPersonIds).toEqual([]);
  });

  it("offers a suggestion's actions in the row menu", async () => {
    render(DiscordPeoplePanelStory, { people: STORY_DISCORD_SUGGESTED });

    await fireEvent.click(screen.getByRole("button", { name: "Options for Grace Hopper" }));

    const menu = await screen.findByRole("menu", { name: "Options for Grace Hopper" });

    expect(within(menu).getByText("Looks like Grace Brewster Hopper")).not.toBeNull();
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent?.trim()),
    ).toEqual([
      "Accept",
      "Not this person",
      "Already on Reintersect",
      "Change email",
      "Remove email",
    ]);

    await fireEvent.click(within(menu).getByRole("menuitem", { name: "Accept" }));

    await vi.waitFor(() =>
      expect(
        rowOf("Grace Hopper").getAllByText("On Reintersect as Grace Brewster Hopper"),
      ).not.toHaveLength(0),
    );
    expect(rowOf("Grace Hopper").queryByRole("checkbox")).toBeNull();
  });
});
