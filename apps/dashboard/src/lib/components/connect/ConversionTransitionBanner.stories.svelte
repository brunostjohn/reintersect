<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ConversionTransitionPlayground from "./ConversionTransitionPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Conversion transition banner",
    component: ConversionTransitionPlayground,
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile2", isRotated: false } };

  const banner = (canvasElement: HTMLElement) =>
    within(canvasElement).findByTestId("connect-conversion-banner");

  const expectNoBanner = async (canvasElement: HTMLElement) => {
    await expect(within(canvasElement).queryByTestId("connect-conversion-banner")).toBeNull();
  };

  const openChoice = async (canvasElement: HTMLElement, label: string) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(within(await banner(canvasElement)).getByRole("button", { name: label }));

    return body.findByRole("dialog", { name: m.connect_conversion_choice_title() });
  };
</script>

<Story
  name="More than a week left"
  args={{ scenario: "open" }}
  play={async ({ canvasElement }) => {
    const section = await banner(canvasElement);

    await expect(section).toHaveAttribute("data-phase", "open");
    await expect(
      within(section).getByRole("heading", {
        name: m.connect_conversion_transition_title({ channel: "#launch-planning" }),
      }),
    ).toBeVisible();
  }}
/>

<Story
  name="Last week"
  args={{ scenario: "soon" }}
  play={async ({ canvasElement }) => {
    await expect(await banner(canvasElement)).toHaveAttribute("data-phase", "soon");
  }}
/>

<Story
  name="Last day"
  args={{ scenario: "lastDay" }}
  play={async ({ canvasElement }) => {
    await expect(await banner(canvasElement)).toHaveAttribute("data-phase", "lastDay");
  }}
/>

<Story
  name="Dialog: switch to Reintersect"
  args={{ scenario: "open" }}
  play={async ({ canvasElement }) => {
    const dialog = within(
      await openChoice(canvasElement, m.connect_conversion_transition_switch()),
    );

    await expect(
      dialog.getByRole("radio", { name: new RegExp(m.connect_conversion_transition_switch()) }),
    ).toBeChecked();
    await expect(
      dialog.getByRole("button", { name: m.connect_conversion_transition_switch() }),
    ).toBeEnabled();
  }}
/>

<Story
  name="Dialog: stay in Slack"
  args={{ scenario: "soon" }}
  play={async ({ canvasElement }) => {
    const dialog = within(await openChoice(canvasElement, m.connect_conversion_transition_stay()));

    await expect(
      dialog.getByRole("radio", { name: new RegExp(m.connect_conversion_transition_stay()) }),
    ).toBeChecked();
    await expect(
      dialog.getByRole("button", { name: m.connect_conversion_transition_stay() }),
    ).toBeEnabled();
  }}
/>

<Story
  name="Dialog: stay on Discord"
  args={{ scenario: "soon", provider: "discord" }}
  play={async ({ canvasElement }) => {
    const section = await banner(canvasElement);

    await expect(
      within(section).getByRole("heading", {
        name: m.connect_conversion_transition_title_discord({ channel: "#launch-planning" }),
      }),
    ).toBeVisible();

    const dialog = within(
      await openChoice(canvasElement, m.connect_conversion_transition_stay_discord()),
    );

    await expect(
      dialog.getByRole("radio", {
        name: new RegExp(m.connect_conversion_transition_stay_discord()),
      }),
    ).toBeChecked();
  }}
/>

<Story
  name="Discord forum"
  args={{
    scenario: "open",
    provider: "discord",
    channelName: "partner-requests",
    channelKind: "forum",
  }}
  play={async ({ canvasElement }) => {
    const channel = m.connect_conversion_transition_channel_forum({ name: "partner-requests" });
    const section = await banner(canvasElement);

    await expect(
      within(section).getByRole("heading", {
        name: m.connect_conversion_transition_title_discord({ channel }),
      }),
    ).toBeVisible();

    const dialog = within(
      await openChoice(canvasElement, m.connect_conversion_transition_switch()),
    );

    await expect(
      dialog.getByText(m.connect_conversion_choice_switch_body_discord({ channel })),
    ).toBeVisible();
  }}
/>

<Story
  name="Discord media channel"
  args={{ scenario: "soon", provider: "discord", channelName: "screenshots", channelKind: "media" }}
/>

<Story
  name="Discord: switching names the forum"
  args={{
    scenario: "soon",
    provider: "discord",
    channelName: "partner-requests",
    channelKind: "forum",
  }}
  play={async ({ canvasElement }) => {
    const channel = m.connect_conversion_transition_channel_forum({ name: "partner-requests" });
    const dialog = within(
      await openChoice(canvasElement, m.connect_conversion_transition_switch()),
    );

    await userEvent.click(
      dialog.getByRole("button", { name: m.connect_conversion_transition_switch() }),
    );
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(
        m.connect_conversion_chosen_reintersect_discord({ channel }),
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
  }}
/>

<Story
  name="Discord server with a long name and no channel name"
  args={{
    scenario: "lastDay",
    provider: "discord",
    channelName: null,
    workspaceName: "Hooli Developer Relations, Community and Partnerships Server",
  }}
  play={async ({ canvasElement }) => {
    await expect(
      within(await banner(canvasElement)).getByRole("heading", {
        name: m.connect_conversion_transition_title_discord({
          channel: "Hooli Developer Relations, Community and Partnerships Server",
        }),
      }),
    ).toBeVisible();
  }}
/>

<Story
  name="Choosing hides the banner"
  args={{ scenario: "open" }}
  play={async ({ canvasElement }) => {
    const dialog = within(await openChoice(canvasElement, m.connect_conversion_transition_stay()));

    await userEvent.click(
      dialog.getByRole("button", { name: m.connect_conversion_transition_stay() }),
    );
    await waitFor(() => expectNoBanner(canvasElement), { timeout: 5000 });
  }}
/>

<Story
  name="Choice fails"
  args={{ scenario: "open", outcome: "fails" }}
  play={async ({ canvasElement }) => {
    const dialog = within(
      await openChoice(canvasElement, m.connect_conversion_transition_switch()),
    );

    await userEvent.click(
      dialog.getByRole("button", { name: m.connect_conversion_transition_switch() }),
    );
    await expect(await dialog.findByRole("alert", {}, { timeout: 5000 })).toHaveTextContent(
      m.connect_conversion_choice_failed(),
    );
    await expect(await banner(canvasElement)).toBeInTheDocument();
  }}
/>

<Story
  name="Choice already closed"
  args={{ scenario: "lastDay", outcome: "closed" }}
  play={async ({ canvasElement }) => {
    const dialog = within(await openChoice(canvasElement, m.connect_conversion_transition_stay()));

    await userEvent.click(
      dialog.getByRole("button", { name: m.connect_conversion_transition_stay() }),
    );
    await expect(await dialog.findByRole("alert", {}, { timeout: 5000 })).toHaveTextContent(
      m.connect_conversion_choice_closed(),
    );
  }}
/>

<Story
  name="Member sees nothing"
  args={{ scenario: "member" }}
  play={async ({ canvasElement }) => expectNoBanner(canvasElement)}
/>

<Story
  name="Host sees nothing"
  args={{ scenario: "host" }}
  play={async ({ canvasElement }) => expectNoBanner(canvasElement)}
/>

<Story
  name="Loading shows no banner"
  args={{ scenario: "loading" }}
  play={async ({ canvasElement }) => expectNoBanner(canvasElement)}
/>

<Story
  name="Error shows no banner"
  args={{ scenario: "error" }}
  play={async ({ canvasElement }) => expectNoBanner(canvasElement)}
/>

<Story
  name="Not converting shows no banner"
  args={{ scenario: "empty" }}
  play={async ({ canvasElement }) => expectNoBanner(canvasElement)}
/>

<Story name="Phone width" args={{ scenario: "soon" }} globals={phoneViewport} />

<Story
  name="Phone width on Discord"
  args={{ scenario: "lastDay", provider: "discord", channelName: "partner-requests", channelKind: "forum" }}
  globals={phoneViewport}
/>

<Story
  name="Phone drawer"
  args={{ scenario: "lastDay" }}
  globals={phoneViewport}
  play={async ({ canvasElement }) => {
    await openChoice(canvasElement, m.connect_conversion_transition_switch());
  }}
/>
