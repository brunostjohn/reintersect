<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SettingsMobileBackButton from "./SettingsMobileBackButton.svelte";
  import SettingsMobileBackButtonPlayground from "./SettingsMobileBackButtonPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Mobile back button",
    component: SettingsMobileBackButton,
    parameters: { layout: "fullscreen" },
  });
</script>

<script lang="ts">
  import { m } from "@reintersect/copy/messages";

  const ariaLabel = m.settings_user_mobile_back_to_circle_settings();
</script>

<Story name="Populated" asChild>
  <SettingsMobileBackButtonPlayground state="populated">
    <SettingsMobileBackButton
      {ariaLabel}
      circleSlug="design-systems"
      label={ariaLabel}
      onclick={() => undefined}
    />
  </SettingsMobileBackButtonPlayground>
</Story>

<Story name="Loading" asChild>
  <SettingsMobileBackButtonPlayground state="loading">
    <SettingsMobileBackButton
      {ariaLabel}
      circleSlug="design-systems"
      label={ariaLabel}
      onclick={() => undefined}
    />
  </SettingsMobileBackButtonPlayground>
</Story>

<Story name="Error" asChild>
  <SettingsMobileBackButtonPlayground state="error">
    <SettingsMobileBackButton
      {ariaLabel}
      circleSlug="design-systems"
      label={ariaLabel}
      onclick={() => undefined}
    />
  </SettingsMobileBackButtonPlayground>
</Story>

<Story name="Empty" asChild>
  <SettingsMobileBackButtonPlayground state="empty">
    <SettingsMobileBackButton
      {ariaLabel}
      circleSlug="design-systems"
      label={ariaLabel}
      onclick={() => undefined}
    />
  </SettingsMobileBackButtonPlayground>
</Story>
