<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import SlackPanelStoryProvider from "$lib/components/slackImport/story/SlackPanelStoryProvider.svelte";
  import PartnersPanel from "./PartnersPanel.svelte";
  import { partnersRow } from "./partnersStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Partners panel",
    component: PartnersPanel,
    parameters: {
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
    },
  });

  const PHONE_390 = { viewport: { value: "phone390", isRotated: false } } as const;

  const POPULATED_ROW = partnersRow();

  const CREATING_ROW = partnersRow({ creating: true });

  const SINGLE_ROW = partnersRow({ offered: 1, withUnavailable: false });

  const CREATION_FAILED_ROW = {
    ...partnersRow({ creating: true }),
    status: "failed",
    failedStage: "circles",
    failureCode: "internal",
    circlesStatus: "failed",
  } as const;

  const EMPTY_ROW = partnersRow({ offered: 0, withUnavailable: false });

  const REVIEW_ROW = partnersRow({
    wizardStep: "people",
    connected: ["ext-globex-launch", "ext-hooli-billing"],
  });

  const noop = () => undefined;

  const queueContinue = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: "Connect 3 channels" }),
    );
  };
</script>

<Story asChild name="Loading">
  <SlackPanelStoryProvider zero="loading">
    {#snippet children(importState, actions)}
      <PartnersPanel
        {importState}
        {actions}
        reviewing={false}
        connect
        onBack={noop}
        onContinue={noop}
      />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Error">
  <SlackPanelStoryProvider zero="error">
    {#snippet children(importState, actions)}
      <PartnersPanel
        {importState}
        {actions}
        reviewing={false}
        connect
        onBack={noop}
        onContinue={noop}
      />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Nothing to connect">
  <SlackPanelStoryProvider row={EMPTY_ROW}>
    {#snippet children(importState, actions)}
      <PartnersPanel
        {importState}
        {actions}
        reviewing={false}
        connect
        onBack={noop}
        onContinue={noop}
      />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Populated">
  <SlackPanelStoryProvider row={POPULATED_ROW}>
    {#snippet children(importState, actions)}
      <PartnersPanel
        {importState}
        {actions}
        reviewing={false}
        connect
        onBack={noop}
        onContinue={noop}
      />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="One partner">
  <SlackPanelStoryProvider row={SINGLE_ROW}>
    {#snippet children(importState, actions)}
      <PartnersPanel
        {importState}
        {actions}
        reviewing={false}
        connect
        onBack={noop}
        onContinue={noop}
      />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Circles still being created">
  <SlackPanelStoryProvider row={CREATING_ROW}>
    {#snippet children(importState, actions)}
      <PartnersPanel
        {importState}
        {actions}
        reviewing={false}
        connect
        onBack={noop}
        onContinue={noop}
      />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Waiting for circles after Continue" play={queueContinue}>
  <SlackPanelStoryProvider row={CREATING_ROW}>
    {#snippet children(importState, actions)}
      <PartnersPanel
        {importState}
        {actions}
        reviewing={false}
        connect
        onBack={noop}
        onContinue={noop}
      />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Circle creation failed">
  <SlackPanelStoryProvider row={CREATION_FAILED_ROW}>
    {#snippet children(importState, actions)}
      <PartnersPanel
        {importState}
        {actions}
        reviewing={false}
        connect
        onBack={noop}
        onContinue={noop}
      />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Circle creation failed at phone width" globals={PHONE_390}>
  <SlackPanelStoryProvider row={CREATION_FAILED_ROW}>
    {#snippet children(importState, actions)}
      <PartnersPanel
        {importState}
        {actions}
        reviewing={false}
        connect
        onBack={noop}
        onContinue={noop}
      />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Reviewing">
  <SlackPanelStoryProvider row={REVIEW_ROW}>
    {#snippet children(importState, actions)}
      <PartnersPanel {importState} {actions} reviewing connect onBack={noop} onContinue={noop} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Phone width" globals={PHONE_390}>
  <SlackPanelStoryProvider row={POPULATED_ROW}>
    {#snippet children(importState, actions)}
      <PartnersPanel
        {importState}
        {actions}
        reviewing={false}
        connect
        onBack={noop}
        onContinue={noop}
      />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>
