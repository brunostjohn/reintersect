<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import SettingsMobileBackButton from "$lib/components/ui/settings/SettingsMobileBackButton.svelte";

  const isSettingsIndexRoute = $derived(page.url.pathname === "/settings");
  const circleSettingsRoute = $derived(
    /^\/settings\/circle\/([^/]+)(?:\/(access|general|members|emoji|memory|notifications))?$/.exec(
      page.url.pathname,
    ),
  );
  const isCircleSettingsLeafRoute = $derived(Boolean(circleSettingsRoute?.[2]));
  const ariaLabel = $derived.by(() => {
    if (isSettingsIndexRoute) return m.common_actions_back_to_app();
    if (isCircleSettingsLeafRoute) return m.settings_user_mobile_back_to_circle_settings();
    return m.settings_user_mobile_back_to_settings();
  });

  const navigateBack = () => {
    if (isSettingsIndexRoute) {
      void (page.state.settingsReturnMeToUrl
        ? goto(page.state.settingsReturnMeToUrl)
        : goto(resolve("/")));
      return;
    }

    const state = { ...page.state };
    const circleSlug = circleSettingsRoute?.[1];

    if (isCircleSettingsLeafRoute && circleSlug) {
      void goto(`/settings/circle/${circleSlug}`, { state });
      return;
    }

    void goto(resolve("/settings"), { state });
  };
</script>

<SettingsMobileBackButton
  onclick={navigateBack}
  {ariaLabel}
  circleSlug={isCircleSettingsLeafRoute ? circleSettingsRoute?.[1] : undefined}
  label={isSettingsIndexRoute ? m.common_actions_back() : m.common_labels_settings()}
/>
