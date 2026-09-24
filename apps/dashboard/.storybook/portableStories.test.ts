import { composeStories, type composeStory } from "@storybook/sveltekit";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as conversationMobileTopbar from "$lib/components/agents/conversation/ConversationMobileTopbar.stories.svelte";
import * as conversationTopbar from "$lib/components/agents/conversation/ConversationTopbar.stories.svelte";
import * as mdxGallery from "$lib/components/agents/mdx/components/MdxGallery.stories.svelte";
import * as mdxImage from "$lib/components/agents/mdx/components/MdxImage.stories.svelte";
import * as messageAttachments from "$lib/components/agents/messages/MessageAttachments.stories.svelte";
import * as conversationPanel from "$lib/components/agents/panel/ConversationPanel.stories.svelte";
import * as conversationPanelDrawer from "$lib/components/agents/panel/ConversationPanelDrawer.stories.svelte";
import * as panelTabStrip from "$lib/components/agents/panel/PanelTabStrip.stories.svelte";
import * as terminalKeyBar from "$lib/components/agents/panel/terminal/TerminalKeyBar.stories.svelte";
import * as terminalTab from "$lib/components/agents/panel/terminal/TerminalTab.stories.svelte";
import * as shareConversationPopover from "$lib/components/agents/sharing/ShareConversationPopover.stories.svelte";
import * as sharedAccessDialog from "$lib/components/agents/sharing/SharedAccessDialog.stories.svelte";
import * as commandPalette from "$lib/components/palette/CommandPalette.stories.svelte";
import * as fileThumb from "$lib/components/palette/FileThumb.stories.svelte";
import * as paletteRow from "$lib/components/palette/PaletteRow.stories.svelte";
import * as reactionChip from "$lib/components/reactions/ReactionChip.stories.svelte";
import * as circleDialog from "$lib/components/teams/addMembersDialog/CircleAddMembersDialog.stories.svelte";
import * as existingMembers from "$lib/components/teams/addMembersDialog/ExistingMembersList.stories.svelte";
import * as memberSearch from "$lib/components/teams/addMembersDialog/MemberSearchInput.stories.svelte";
import * as circleActions from "$lib/components/teams/CircleActions.stories.svelte";
import * as circleBanner from "$lib/components/teams/CircleBanner.stories.svelte";
import * as inviteTrigger from "$lib/components/teams/InviteTrigger.stories.svelte";
import * as memberDrawer from "$lib/components/teams/membersTable/MemberDrawer.stories.svelte";
import * as mobileMembers from "$lib/components/teams/membersTable/MembersTableMobile.stories.svelte";
import * as teamSidebar from "$lib/components/teams/TeamSidebar.stories.svelte";
import * as avatarWrapper from "$lib/components/ui/AvatarWrapper.stories.svelte";
import * as orgAvatarWrapper from "$lib/components/ui/OrgAvatarWrapper.stories.svelte";
import * as rowAvatar from "$lib/components/ui/RowAvatar.stories.svelte";
import * as userRow from "$lib/components/ui/settings/parts/organisation/membersTable/userRow.stories.svelte";
import * as orgPicker from "$lib/components/ui/sidebar/OrgPickerHeader.stories.svelte";

vi.mock("$app/navigation", () => ({ goto: vi.fn(), preloadCode: vi.fn() }));
vi.mock("$app/paths", () => ({ base: "", resolve: (path: string) => path }));
vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/"), state: {} } }));
vi.mock("$lib/components/Head.svelte", () => ({ default: () => undefined }));
vi.mock("$lib/components/UpdatePlease.svelte", () => ({ default: () => undefined }));
vi.mock("$lib/posthog", () => ({
  posthog: {
    _isIdentified: () => false,
    getFeatureFlagResult: () => undefined,
    onFeatureFlags: () => () => undefined,
  },
}));

const { networkRequest } = vi.hoisted(() => {
  const fetchRequest = vi.fn(() => Promise.reject(new Error("Unexpected story network request")));
  vi.stubGlobal("fetch", fetchRequest);
  Element.prototype.scrollTo = () => undefined;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );

  return { networkRequest: fetchRequest };
});

const modules = {
  conversationTopbar,
  conversationMobileTopbar,
  conversationPanel,
  conversationPanelDrawer,
  panelTabStrip,
  terminalKeyBar,
  terminalTab,
  mdxImage,
  mdxGallery,
  messageAttachments,
  sharedAccessDialog,
  shareConversationPopover,
  reactionChip,
  commandPalette,
  paletteRow,
  fileThumb,
  circleActions,
  circleBanner,
  inviteTrigger,
  teamSidebar,
  circleDialog,
  existingMembers,
  memberSearch,
  memberDrawer,
  mobileMembers,
  userRow,
  orgPicker,
  avatarWrapper,
  orgAvatarWrapper,
  rowAvatar,
} as unknown as Record<string, Parameters<typeof composeStories>[0]>;

const composed = Object.fromEntries(
  Object.entries(modules).map(([name, stories]) => [name, composeStories(stories)]),
) as Record<string, Record<string, ReturnType<typeof composeStory>>>;
const cases = Object.entries(composed).flatMap(([group, stories]) =>
  Object.entries(stories).map(([name, story]) => ({ name: `${group}/${name}`, story })),
);

beforeEach(() => {
  vi.stubGlobal("fetch", networkRequest);
});

afterEach(() => {
  cleanup();
  expect(networkRequest).not.toHaveBeenCalled();
});

describe("portable Svelte CSF stories", () => {
  it("extracts at least one story from every fixture module", () => {
    for (const stories of Object.values(composed)) {
      expect(Object.keys(stories).length).toBeGreaterThan(0);
    }
  });

  it.each(cases)("renders $name with its real fixture providers", async ({ story }) => {
    render(story.Component, { props: story.props });
    await tick();
  });

  it("renders joined avatars in member search results when the popover opens", async () => {
    const story = composed.memberSearch.SearchResults;
    render(story.Component, { props: story.props });
    await tick();

    const input = screen.getByPlaceholderText("Search for a teammate...");
    await fireEvent.input(input, { target: { value: "br" } });

    expect(await screen.findByText("Bruno St John")).not.toBeNull();
  });

  it("renders the populated menu through the CSF wrapper", async () => {
    const story = composed.circleActions.Populated;
    render(story.Component, { props: story.props });
    await tick();

    expect(await screen.findByText("Add members")).not.toBeNull();
    expect(screen.getByText("Add to favorites")).not.toBeNull();
  });

  it("toggles the reaction in the composed story", async () => {
    const story = composed.reactionChip.Populated;
    render(story.Component, { props: story.props });
    await tick();

    await fireEvent.click(
      screen.getByRole("button", { name: "Add 🎉 reaction. 1 person has reacted." }),
    );
    const reacted = screen.getByRole("button", {
      name: "Remove 🎉 reaction. 2 people have reacted.",
    });
    expect(reacted.getAttribute("aria-pressed")).toBe("true");

    await fireEvent.click(reacted);
    expect(
      screen
        .getByRole("button", { name: "Add 🎉 reaction. 1 person has reacted." })
        .getAttribute("aria-pressed"),
    ).toBe("false");
  });

  it("selects and confirms a member through the composed dialog", async () => {
    const story = composed.circleDialog.Populated;
    render(story.Component, { props: story.props });
    await tick();

    await fireEvent.input(screen.getByPlaceholderText("Search for a teammate..."), {
      target: { value: "br" },
    });
    await fireEvent.click(await screen.findByRole("option", { name: "Bruno St John" }));

    expect(screen.getByText("Bruno St John")).not.toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Invite" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("changes a role and removes a member through the composed existing-members story", async () => {
    const story = composed.existingMembers.Populated;
    render(story.Component, { props: story.props });
    await tick();

    const roleTrigger = screen.getByRole("button", { name: "Member" });
    await fireEvent.keyDown(roleTrigger, { key: "Enter" });
    expect(await screen.findByRole("option", { name: "Admin" })).not.toBeNull();
    await fireEvent.keyDown(roleTrigger, { key: "Home" });
    await fireEvent.keyDown(roleTrigger, { key: "Enter" });

    expect(screen.getByRole("button", { name: "Admin" })).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Remove member" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Continue" }));

    await waitFor(() => expect(screen.queryByText("Fabia Becaus")).toBeNull());
  });
});
