<script lang="ts">
  import { useRegisterSW } from "virtual:pwa-register/svelte";
  import { m } from "@reintersect/copy/messages";
  import { toast } from "svelte-sonner";
  import { dev } from "$app/environment";
  import { analytics } from "$lib/analytics";
  import { useAppUpdate } from "$lib/updates";

  const appUpdate = useAppUpdate();

  const prompt = { key: "" };
  const problemDescriptions = {
    installing: m.sidebar_chrome_update_problem_installing(),
    "install-failed": m.sidebar_chrome_update_problem_install_failed(),
    timeout: m.sidebar_chrome_update_problem_timeout(),
  };

  useRegisterSW({
    immediate: true,
    onRegisteredSW: (serviceWorkerUrl, registration) => {
      appUpdate.adoptRegistration(registration);
      if (dev) {
        // biome-ignore lint/suspicious/noConsole: PWA dev mode intentionally exposes lifecycle state
        console.info("[service-worker] registered", {
          scope: registration?.scope,
          serviceWorkerUrl,
        });
      }
    },
    onNeedReload: () => {
      appUpdate.completeUpdate();
    },
    onRegisterError: (error) => {
      appUpdate.markUpdateCheckFailed();
      // biome-ignore lint/suspicious/noConsole: registration failures need to be visible
      console.error("Failed to register the service worker", error);
    },
  });

  $effect(() => {
    if (!appUpdate.updateAvailable) {
      prompt.key = "";
      toast.dismiss("update-please");
      return;
    }

    const { severity, problem } = appUpdate;
    const promptKey = `${severity}:${problem ?? "ready"}`;
    if (prompt.key === promptKey) return;

    const blocking = severity === "blocking";
    const description = blocking
      ? m.sidebar_chrome_update_blocking_description()
      : m.sidebar_chrome_update_optional_description();
    const title = blocking
      ? m.sidebar_chrome_update_blocking_title()
      : m.sidebar_chrome_update_optional_title();

    toast(title, {
      id: "update-please",
      description: problem ? problemDescriptions[problem] : description,
      position: "top-right",
      dismissable: !blocking,
      classes: {
        actionButton: "!bg-primary !text-primary-foreground",
      },
      cancel: blocking
        ? undefined
        : {
            label: m.common_actions_dismiss(),
            onClick: () => {
              toast.dismiss("update-please");
            },
          },
      duration: Infinity,
      action: {
        label: blocking ? m.sidebar_chrome_update_now() : m.common_actions_refresh(),
        onClick: () => {
          void appUpdate.applyUpdate("click");
        },
      },
    });

    prompt.key = promptKey;
    analytics.capture("app_update_prompted", {
      severity,
      sw_waiting: appUpdate.swWaiting,
      kit_updated: appUpdate.kitUpdated,
      zero_reason: appUpdate.zeroReason ?? undefined,
    });
  });
</script>
