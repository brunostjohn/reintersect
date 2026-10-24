<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import CircleGeneralPlayground from "./CircleGeneralPlayground.svelte";
  import CircleSettingsGeneral from "./CircleSettingsGeneral.svelte";
  import CircleSettingsSkeleton from "./CircleSettingsSkeleton.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle general",
    component: CircleSettingsGeneral,
    parameters: { layout: "fullscreen" },
  });

  const CHAT_CIRCLE = {
    kind: "chat",
    external: false,
    visibility: "public",
    joinPolicy: "open",
  } as const;

  const phone = { viewport: { value: "mobile1", isRotated: false } };
  const light = { darkMode: { current: "light" } };

  const pickEmoji = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);

    await userEvent.click(
      await canvas.findByRole("button", { name: m.settings_circle_general_emoji_change() }),
    );
    await userEvent.click(await page.findByRole("button", { name: "😀" }, { timeout: 3000 }));
  };

  const changesEmoji = async (context: { canvasElement: HTMLElement }) => {
    await pickEmoji(context);
    await expect(
      await within(context.canvasElement).findByRole("button", {
        name: m.settings_circle_general_emoji_change_label(),
      }),
    ).toHaveTextContent("😀");
  };

  const showsSubscriptionGap = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(
      await within(canvasElement).findByText(m.circle_agent_notepad_level_needs_subscription()),
    ).toBeVisible();
  };

  const MANY_NOTES = 10;

  const noteRows = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll("[data-circle-agent-settings] [data-notepad-note]");

  const capsNotesAtFive = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(noteRows(canvasElement)).toHaveLength(5));
    await expect(
      canvas.getByRole("heading", { name: m.circle_agent_notepad_section_label() }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: m.circle_agent_notepad_see_all() }),
    ).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.queryByRole("link", { name: m.circle_agent_notepad_see_all() })).toBeNull();
    await expect(
      canvas.getAllByRole("button", { name: m.circle_agent_notepad_note_options() })[0],
    ).toBeVisible();
  };

  const expandsInPlace = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(noteRows(canvasElement)).toHaveLength(5));

    const toggle = canvas.getByRole("button", { name: m.circle_agent_notepad_see_all() });
    const list = canvasElement.ownerDocument.getElementById(
      toggle.getAttribute("aria-controls") ?? "",
    );

    await expect(list?.tagName).toBe("UL");
    await userEvent.click(toggle);
    await waitFor(() => expect(noteRows(canvasElement)).toHaveLength(MANY_NOTES));
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toHaveTextContent(m.common_actions_show_fewer());
    await userEvent.click(toggle);
    await waitFor(() => expect(noteRows(canvasElement)).toHaveLength(5));
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveTextContent(m.circle_agent_notepad_see_all());
  };

  const showsAFewNotes = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => expect(noteRows(canvasElement)).toHaveLength(3));
    await expect(
      within(canvasElement).queryByRole("button", { name: m.circle_agent_notepad_see_all() }),
    ).toBeNull();
  };

  const showsNoNotesYet = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.circle_agent_notepad_notes_empty())).toBeVisible();
    await expect(canvas.getByText(m.circle_agent_notepad_level_label())).toBeVisible();
  };

  const waitsForNotes = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelector('[data-testid="circle-settings-skeleton-emoji"]'),
      ).not.toBeNull(),
    );
    await expect(canvasElement.querySelector("[data-circle-agent-settings]")).toBeNull();
  };

  const showsNotesFailure = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.circle_agent_notepad_notes_load_failed())).toBeVisible();
    await expect(canvas.getByText(m.circle_agent_notepad_level_label())).toBeVisible();
  };

  const readsOnlyCircleNotes = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => expect(noteRows(canvasElement)).toHaveLength(5));
    await expect(canvasElement.querySelector('[data-notepad-note="cstorynotedate"]')).toBeNull();
  };

  const deletesANote = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const body = within(canvasElement.ownerDocument.body);

    await waitFor(() => expect(noteRows(canvasElement)).toHaveLength(3));
    await userEvent.click(
      within(canvasElement).getAllByRole("button", {
        name: m.circle_agent_notepad_note_options(),
      })[0],
    );
    await userEvent.click(
      await body.findByRole("menuitem", { name: m.circle_agent_notepad_note_delete() }),
    );
    await waitFor(() => expect(noteRows(canvasElement)).toHaveLength(2));
  };

  const failsToChangeEmoji = async (context: { canvasElement: HTMLElement }) => {
    await pickEmoji(context);
    await expect(
      await within(context.canvasElement).findByText(
        m.settings_circle_general_emoji_failed(),
        undefined,
        { timeout: 3000 },
      ),
    ).toBeVisible();
  };
</script>

<Story name="Populated" asChild play={capsNotesAtFive}>
  <CircleGeneralPlayground bannerImage="storybook/banners/design-systems.png" notes="many">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Populated, light" asChild parameters={light} play={capsNotesAtFive}>
  <CircleGeneralPlayground bannerImage="storybook/banners/design-systems.png" notes="many">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Reintersect notes, See all expands in place" asChild play={expandsInPlace}>
  <CircleGeneralPlayground notes="many">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story
  name="Reintersect notes, See all expands in place, light"
  asChild
  parameters={light}
  play={expandsInPlace}
>
  <CircleGeneralPlayground notes="many">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Reintersect notes, a few" asChild play={showsAFewNotes}>
  <CircleGeneralPlayground notes="few">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Reintersect notes, none yet" asChild play={showsNoNotesYet}>
  <CircleGeneralPlayground notes="none">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Reintersect notes, none yet, light" asChild parameters={light} play={showsNoNotesYet}>
  <CircleGeneralPlayground notes="none">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Reintersect notes still loading" asChild play={waitsForNotes}>
  <CircleGeneralPlayground notes="loading">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Reintersect notes failed to load" asChild play={showsNotesFailure}>
  <CircleGeneralPlayground notes="error">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Reintersect notes, deletes without confirming" asChild play={deletesANote}>
  <CircleGeneralPlayground notes="few">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Connected circle shows only its own notes" asChild play={readsOnlyCircleNotes}>
  <CircleGeneralPlayground external connection="slack" connectedPeer notes="many">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Empty" asChild>
  <CircleGeneralPlayground description={null}>
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Image error" asChild>
  <CircleGeneralPlayground bannerImage="storybook/banners/missing.png">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Conversations only" asChild>
  <CircleGeneralPlayground kind="posts" bannerImage="storybook/banners/design-systems.png">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Circle chat off" asChild>
  <CircleGeneralPlayground kind="off" bannerImage="storybook/banners/design-systems.png">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="External circle" asChild>
  <CircleGeneralPlayground external>
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Connected to a Discord forum" asChild>
  <CircleGeneralPlayground external kind="posts" connection="forum">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Connected to a Slack channel" asChild>
  <CircleGeneralPlayground external connection="slack">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Connection ended" asChild>
  <CircleGeneralPlayground external connection="ended">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Reintersect needs a workspace subscription" asChild play={showsSubscriptionGap}>
  <CircleGeneralPlayground level="medium" pool="missing">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Emoji changed" asChild play={changesEmoji}>
  <CircleGeneralPlayground>
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Emoji change failed" asChild play={failsToChangeEmoji}>
  <CircleGeneralPlayground emojiFails>
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Phone" asChild globals={phone}>
  <CircleGeneralPlayground bannerImage="storybook/banners/design-systems.png" notes="many">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Loading" asChild>
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="general" />
  </div>
</Story>

<Story name="Loading in a chat circle" asChild>
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="general" chatEnabled circle={CHAT_CIRCLE} />
  </div>
</Story>

<Story name="Loading an external circle" asChild>
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton
      variant="general"
      chatEnabled
      circle={{ ...CHAT_CIRCLE, external: true }}
    />
  </div>
</Story>

<Story name="Loading on a phone" asChild globals={phone}>
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="general" chatEnabled circle={CHAT_CIRCLE} />
  </div>
</Story>
