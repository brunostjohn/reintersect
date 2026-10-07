import { m } from "@reintersect/copy/messages";
import { fireEvent, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as connectedWelcomeBanner from "$lib/components/connect/ConnectedWelcomeBanner.stories.svelte";
import * as connectionsPage from "$lib/components/connect/ConnectionsPage.stories.svelte";
import * as channelPicker from "$lib/components/connect/join/ChannelPicker.stories.svelte";
import * as createNewPostReplyActions from "$lib/components/teams/postView/CreateNewPostReplyActions.stories.svelte";
import * as externalCollapsible from "$lib/components/ui/sidebar/teams/ExternalCollapsible.stories.svelte";
import { composeModules, renderStory } from "./portableStoriesHelpers";

const composed = composeModules({
  connectedWelcomeBanner,
  connectionsPage,
  channelPicker,
  createNewPostReplyActions,
  externalCollapsible,
});

describe("Reintersect Connect stories", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lists the other peers and opens the connect dialog from the one primary action", async () => {
    await renderStory(composed.connectionsPage.Populated);

    const list = await screen.findByRole("list", { name: m.connect_settings_peers_label() });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(within(list).getByText("Rocicorp")).not.toBeNull();
    expect(within(list).getByText("Acme")).not.toBeNull();
    expect(within(list).getByText("Northwind")).not.toBeNull();

    const actions = screen.getAllByRole("button", { name: m.connect_settings_connect_action() });
    expect(actions).toHaveLength(1);

    await fireEvent.click(actions[0]);

    expect(
      await screen.findByRole("dialog", { name: m.connect_settings_dialog_title() }),
    ).not.toBeNull();
  });

  it("names Slack and Discord on an unconnected circle while Discord is offered", async () => {
    await renderStory(composed.connectionsPage.NotConnected);

    expect(await screen.findByText(m.connect_settings_empty_body_chat())).not.toBeNull();
    expect(screen.getByText(m.connect_settings_description_chat())).not.toBeNull();
    expect(
      screen.getAllByRole("button", { name: m.connect_settings_connect_action_chat() }),
    ).toHaveLength(1);
    expect(screen.queryByRole("button", { name: m.connect_settings_connect_action() })).toBeNull();
  });

  it("filters channels by search and enables confirm once a channel is picked", async () => {
    await renderStory(composed.channelPicker.Populated);

    const confirm = screen.getByRole("button", { name: m.connect_join_picker_confirm() });
    expect(confirm.hasAttribute("disabled")).toBe(true);
    expect(screen.getAllByRole("radio")).toHaveLength(6);

    const search = screen.getByRole("searchbox", {
      name: m.connect_join_picker_search_placeholder(),
    });
    await fireEvent.input(search, { target: { value: "#vendor" } });

    await waitFor(() => expect(screen.getAllByRole("radio")).toHaveLength(1));
    expect(screen.queryByRole("radio", { name: /general/ })).toBeNull();

    await fireEvent.click(screen.getByRole("radio", { name: /vendor-ops/ }));

    await waitFor(() => expect(confirm.hasAttribute("disabled")).toBe(false));

    await fireEvent.input(search, { target: { value: "nothing-matches" } });

    expect(
      await screen.findByText(m.connect_join_picker_no_match({ query: "nothing-matches" })),
    ).not.toBeNull();
  });

  it("toggles the internal reply marker in the connected composer", async () => {
    await renderStory(composed.createNewPostReplyActions.ConnectedCircle);

    const toggle = screen.getByRole("button", { name: m.connect_composer_internal_toggle() });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    await fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-pressed")).toBe("true"));

    await fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-pressed")).toBe("false"));
  });

  it("hides the internal toggle from composers outside a connected circle", async () => {
    await renderStory(composed.createNewPostReplyActions.ReadyToSend);

    expect(screen.queryByRole("button", { name: m.connect_composer_internal_toggle() })).toBeNull();
  });

  it("lists connected circles under the other party's name and collapses", async () => {
    await renderStory(composed.externalCollapsible.SlackDiscordReintersectAndDisconnectedPeers);

    const trigger = screen.getByRole("button", { name: m.connect_sidebar_section_external() });
    const rocicorp = screen.getByRole("link", { name: /Rocicorp/ });
    expect(rocicorp.textContent).toContain("Vendor: Rocicorp");
    expect(screen.getByRole("link", { name: /Hooli/ }).textContent).toContain("Hooli community");
    expect(screen.getByRole("link", { name: /Acme/ })).not.toBeNull();
    expect(screen.getByRole("link", { name: /Northwind/ }).textContent).toContain(
      m.connect_sidebar_disconnected(),
    );

    await fireEvent.click(trigger);

    await waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("false"));
    await waitFor(() => expect(screen.queryByRole("link", { name: /Rocicorp/ })).toBeNull());
    expect(screen.queryByRole("link", { name: /Hooli/ })).toBeNull();

    await fireEvent.click(trigger);

    await waitFor(() => expect(screen.getByRole("link", { name: /Rocicorp/ })).not.toBeNull());
  });

  it("dismisses the connected welcome banner", async () => {
    await renderStory(composed.connectedWelcomeBanner.Populated);

    expect(
      await screen.findByText(m.connect_conversion_welcome({ workspace: "Northwind" })),
    ).not.toBeNull();

    await fireEvent.click(
      screen.getByRole("button", { name: m.connect_conversion_welcome_dismiss() }),
    );

    await waitFor(() => expect(screen.queryByTestId("connect-welcome-banner")).toBeNull());
  });

  it("shows no welcome banner while the connection loads", async () => {
    await renderStory(composed.connectedWelcomeBanner.LoadingShowsNoBanner);

    expect(screen.queryByTestId("connect-welcome-banner")).toBeNull();
  });

  it("renders no External section while the connected circles load", async () => {
    await renderStory(composed.externalCollapsible.LoadingRendersNothing);

    expect(screen.queryByRole("button", { name: m.connect_sidebar_section_external() })).toBeNull();
  });
});
