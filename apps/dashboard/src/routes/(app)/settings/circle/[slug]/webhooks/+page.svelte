<script lang="ts">
  import type { AppStreamSettingsRowData } from "$lib/components/ui/settings/parts/circle/apps";
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { watch } from "runed";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import {
    CircleSettingsApps,
    CreateAppStreamDialog,
    EditAppStreamDialog,
    RegenerateAppStreamUrlDialog,
    RevokeAppStreamDialog,
  } from "$lib/components/ui/settings/parts/circle/apps";
  import { useZeroQuery } from "$lib/components/zero";
  import { useTitle } from "$lib/hooks";

  type StreamDialog = "edit" | "regenerate" | "revoke";

  const { data }: PageProps = $props();

  useTitle((titleStore) => {
    titleStore.title = m.settings_circle_apps_page_title();
  });

  const circleQuery = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: data.slug }));
  const circle = $derived(
    !circleQuery.stale && circleQuery.current?.slug === data.slug ? circleQuery.current : undefined,
  );
  const circleName = $derived(circle?.name ?? m.circles_this_circle_fallback());

  let createOpen = $state(false);
  let openDialog = $state<StreamDialog | null>(null);
  let target = $state<AppStreamSettingsRowData | null>(null);

  const showDialog = (dialog: StreamDialog) => (stream: AppStreamSettingsRowData) => {
    target = stream;
    openDialog = dialog;
  };

  const dialogOpenChange = (dialog: StreamDialog) => (open: boolean) => {
    openDialog = open ? dialog : null;
  };

  watch(
    () => page.url.searchParams.get("new"),
    (requested) => {
      if (requested !== "1") return;

      createOpen = true;

      const url = new URL(page.url);
      url.searchParams.delete("new");
      void goto(url, { replaceState: true, noScroll: true, keepFocus: true });
    },
  );
</script>

<CircleSettingsApps
  slug={data.slug}
  oncreate={() => {
    createOpen = true;
  }}
  onedit={showDialog("edit")}
  onregenerate={showDialog("regenerate")}
  onrevoke={showDialog("revoke")}
/>

<CreateAppStreamDialog
  open={createOpen}
  slug={data.slug}
  {circleName}
  onOpenChange={(open) => {
    createOpen = open;
  }}
/>

{#if target}
  <EditAppStreamDialog
    open={openDialog === "edit"}
    slug={data.slug}
    stream={target}
    onOpenChange={dialogOpenChange("edit")}
  />

  <RegenerateAppStreamUrlDialog
    open={openDialog === "regenerate"}
    slug={data.slug}
    stream={target}
    onOpenChange={dialogOpenChange("regenerate")}
  />

  <RevokeAppStreamDialog
    open={openDialog === "revoke"}
    stream={target}
    onOpenChange={dialogOpenChange("revoke")}
  />
{/if}
