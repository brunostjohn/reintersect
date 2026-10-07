import type { CirclesDraft } from "./circlesDraft.svelte";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import CirclesWorkbenchStory from "./CirclesWorkbenchStory.svelte";
import {
  DISCORD_ENGINEERING,
  DISCORD_EXPORT_SOURCE,
  DISCORD_THREADS_SOURCE,
} from "./discordCirclesFixtures";
import { CUSTOMERS, GENERAL, mountWorkbench, nav, stubRowViewport } from "./workbenchTestHarness";

vi.mock("$app/state", () => ({
  page: { url: new URL("https://app.reintersect.com/onboarding/slack?step=circles") },
}));

const LEGAL = "cchlegalprivate0000000001";

const dialog = () => within(screen.getByRole("alertdialog"));

const header = () => screen.getByRole("heading", { level: 2 }).closest("header");

stubRowViewport();

afterEach(cleanup);

describe("private circles in the workbench", () => {
  it("names the private channel and widens only after the confirm", async () => {
    mountWorkbench({ initial: { view: CUSTOMERS } });

    expect(header()?.textContent).toContain("#legal is private in Slack.");
    expect(header()?.textContent).toContain("Private");

    await fireEvent.click(screen.getByRole("button", { name: "Make public" }));

    expect(dialog().getByRole("heading", { name: "Make Customers public?" })).not.toBeNull();
    expect(
      dialog()
        .getAllByRole("listitem")
        .map((item) => item.textContent?.trim()),
    ).toEqual(["#legal"]);

    await fireEvent.click(dialog().getByRole("button", { name: "Keep private" }));
    await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(header()?.textContent).toContain("#legal is private in Slack.");

    await fireEvent.click(screen.getByRole("button", { name: "Make public" }));
    await fireEvent.click(dialog().getByRole("button", { name: "Make public" }));

    await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(header()?.textContent).not.toContain("is private in Slack");
    expect(screen.getByRole("button", { name: "Make private" })).not.toBeNull();
  });

  it("asks before Create when General holds a private channel", async () => {
    const held: { draft?: CirclesDraft } = {};

    render(CirclesWorkbenchStory, {
      prepare: (draft: CirclesDraft) => {
        held.draft = draft;
        draft.moveChannels([LEGAL], GENERAL.key);
      },
    });

    await fireEvent.click(screen.getByRole("button", { name: /^Create \d circles$/ }));

    expect(
      dialog().getByRole("heading", { name: "Open these channels to everyone?" }),
    ).not.toBeNull();

    await fireEvent.click(dialog().getByRole("button", { name: "Open to everyone" }));

    expect(Option.isNone(held.draft?.overview.generalToWiden ?? Option.some(null))).toBe(true);
    expect(
      held.draft?.overview.confirmation.groups.find(({ groupId }) => groupId === GENERAL.key)
        ?.widenedChannelIds,
    ).toEqual([LEGAL]);
  });

  it("labels channels from an export as visibility unknown", () => {
    render(CirclesWorkbenchStory, {
      source: DISCORD_EXPORT_SOURCE,
      provider: "discord",
      method: "export",
      initial: { view: DISCORD_ENGINEERING },
    });

    expect(header()?.textContent).toContain("Discord exports don't show who could see");
    expect(screen.getAllByText("Visibility unknown, kept private").length).toBeGreaterThan(0);
  });
});

describe("private threads in the workbench", () => {
  it("lists private threads as left out and brings one over as its own private circle", async () => {
    render(CirclesWorkbenchStory, { source: DISCORD_THREADS_SOURCE, provider: "discord" });

    await fireEvent.click(within(nav()).getByRole("option", { name: /^Private threads/ }));

    expect(screen.getByRole("heading", { name: /^Private threads/ })).not.toBeNull();

    const list = within(screen.getByRole("list", { name: "Private threads" }));

    expect(list.getByText("Q4 hiring plan")).not.toBeNull();
    expect(list.getAllByText(/Left out to keep it private/).length).toBe(4);

    await fireEvent.click(
      list.getByRole("button", { name: "Bring Q4 hiring plan over as a private circle" }),
    );

    expect(
      list.getByText(/Private circle for you and up to 3 people from this thread on Reintersect/),
    ).not.toBeNull();
    expect(list.getByRole("button", { name: "Leave Q4 hiring plan out" })).not.toBeNull();
    expect(screen.getByRole("button", { name: /^Create \d circles$/ }).textContent).toContain("4");

    await fireEvent.click(screen.getByRole("button", { name: "Undo" }));

    expect(list.getAllByText(/Left out to keep it private/).length).toBe(4);
  });

  it("keeps threads out of the circles and channel lists", () => {
    render(CirclesWorkbenchStory, {
      source: DISCORD_THREADS_SOURCE,
      provider: "discord",
      initial: { view: { kind: "staying" } },
    });

    expect(screen.queryByText("Q4 hiring plan")).toBeNull();
  });
});
