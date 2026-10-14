<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { usePushNotifications } from "$lib/pushNotifications";
  import DndCallsRingSetting from "./DndCallsRingSetting.svelte";
  import PushNotifications from "./PushNotifications.svelte";

  const pushNotifications = usePushNotifications();
</script>

<SettingsPageShell
  title={m.common_labels_notifications()}
  description={m.settings_user_notifications_description()}
>
  <section class="mb-10" aria-labelledby="notifications-device-heading">
    <h2 id="notifications-device-heading" class="text-[15px] font-medium">
      {pushNotifications.isDesktop
        ? m.settings_user_notifications_this_computer()
        : m.settings_user_notifications_this_browser()}
    </h2>
    <p class="mt-px mb-3 text-[13px] text-muted-foreground">
      {m.settings_user_notifications_device_hint()}
    </p>
    <PushNotifications />
  </section>

  <DndCallsRingSetting />
</SettingsPageShell>
