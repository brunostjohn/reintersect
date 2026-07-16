<script lang="ts">
  import Featurebase, {
    clearConfig,
    destroyChangelog,
    initChangelog,
    shutdown,
  } from "featurebase-js";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { PUBLIC_FEATUREBASE_APP_ID } from "$env/static/public";

  const auth = useAuthContext();
  const isPlaywright = !!import.meta.env.VITE_PLAYWRIGHT;
  const featurebaseToken = $derived(isPlaywright ? undefined : auth.featurebaseToken);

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
        theme: {
          borderColor: "#27272a",
          backgroundColor: "#09090b",
          titleColor: "#FAFAFA",
          descriptionColor: "#A1A1AA",
          borderRadius: 16,
        },
      },
      popup: {
        enabled: true,
      },
      theme: "dark",
      locale: "en",
    });

    return () => {
      destroyChangelog();
      shutdown();
      clearConfig();
    };
  });
</script>
