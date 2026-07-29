<script lang="ts">
  import Featurebase, {
    clearConfig,
    destroyChangelog,
    initChangelog,
    shutdown,
  } from "featurebase-js";
  import { mode } from "mode-watcher";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { PUBLIC_FEATUREBASE_APP_ID } from "$env/static/public";

  const auth = useAuthContext();
  const isPlaywright = !!import.meta.env.VITE_PLAYWRIGHT;
  const featurebaseToken = $derived(isPlaywright ? undefined : auth.featurebaseToken);
  const isDark = $derived(mode.current !== "light");

  // Hex literals rather than tokens because the widget renders in its own iframe and
  // cannot read our CSS variables. These are the resolved --border/--background/
  // --foreground/--muted-foreground values from config/tailwind-config/styles.css.
  const DARK_CARD_THEME = {
    borderColor: "#27272a",
    backgroundColor: "#09090b",
    titleColor: "#FAFAFA",
    descriptionColor: "#A1A1AA",
    borderRadius: 16,
  };
  const LIGHT_CARD_THEME = {
    borderColor: "#E4E4E7",
    backgroundColor: "#FFFFFF",
    titleColor: "#09090B",
    descriptionColor: "#71717A",
    borderRadius: 16,
  };

  $effect(() => {
    Featurebase({
      appId: PUBLIC_FEATUREBASE_APP_ID,
      featurebaseJwt: featurebaseToken,
    });

    initChangelog({
      dropdown: {
        enabled: false,
        placement: "right",
      },
      changelogCard: {
        enabled: !isPlaywright,
        layout: { position: "bottom-right" },
        theme: isDark ? DARK_CARD_THEME : LIGHT_CARD_THEME,
      },
      popup: {
        enabled: true,
      },
      theme: isDark ? "dark" : "light",
      locale: "en",
    });

    return () => {
      destroyChangelog();
      shutdown();
      clearConfig();
    };
  });
</script>
