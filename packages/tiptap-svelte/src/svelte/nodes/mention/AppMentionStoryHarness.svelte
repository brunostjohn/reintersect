<script lang="ts">
  import { setAppMentionAdapter } from "./appMentionAdapter";
  import StaticMention from "./StaticMention.svelte";

  const ICONS: Record<string, string> = {
    "install-deploys": "https://avatars.githubusercontent.com/u/9919?s=64",
  };

  setAppMentionAdapter({
    appOf: (installId) =>
      installId in ICONS ? { name: "Acme Deploys", iconUrl: ICONS[installId] } : undefined,
  });
</script>

<main class="flex min-h-40 flex-col gap-4 bg-background p-6 text-sm text-foreground">
  <p>
    Asking <StaticMention id="install-deploys" text="Acme Deploys" itemType="app" /> to roll back
    the canary.
  </p>
  <p>
    <StaticMention id="install-tracker" text="Tracker" itemType="app" />
    files the bug once we agree.
  </p>
</main>
