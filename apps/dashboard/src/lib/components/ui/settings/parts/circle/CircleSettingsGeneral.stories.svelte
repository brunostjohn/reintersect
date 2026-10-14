<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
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

<Story name="Populated" asChild>
  <CircleGeneralPlayground bannerImage="storybook/banners/design-systems.png">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleGeneralPlayground>
</Story>

<Story name="Populated, light" asChild parameters={light}>
  <CircleGeneralPlayground bannerImage="storybook/banners/design-systems.png">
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
  <CircleGeneralPlayground bannerImage="storybook/banners/design-systems.png">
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
