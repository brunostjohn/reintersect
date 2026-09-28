<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ExportPartRow from "./ExportPartRow.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Export part row",
    component: ExportPartRow,
  });

  const NAME = "Acme Slack export Jun 24 2026 - Sep 24 2026.zip";
  const SIZE = 486_000_000;
  const noop = () => undefined;
</script>

<Story asChild name="Queued">
  <ul class="w-[560px]">
    <ExportPartRow fileName={NAME} sizeBytes={SIZE} status="queued" />
  </ul>
</Story>

<Story asChild name="Uploading">
  <ul class="w-[560px]">
    <ExportPartRow fileName={NAME} sizeBytes={SIZE} status="uploading" progress={42} />
  </ul>
</Story>

<Story asChild name="Uploaded">
  <ul class="w-[560px]">
    <ExportPartRow fileName={NAME} sizeBytes={2_100_000_000} status="uploaded" />
  </ul>
</Story>

<Story asChild name="Stopped">
  <ul class="w-[560px]">
    <ExportPartRow
      fileName={NAME}
      sizeBytes={SIZE}
      status="stopped"
      detail={m.slack_import_upload_stopped()}
    />
  </ul>
</Story>

<Story asChild name="Failed">
  <ul class="w-[343px]">
    <ExportPartRow
      fileName={NAME}
      sizeBytes={SIZE}
      status="failed"
      detail={m.slack_import_upload_rejected_upload()}
      onRetry={noop}
      onRemove={noop}
    />
  </ul>
</Story>
