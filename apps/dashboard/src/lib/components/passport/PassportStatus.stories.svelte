<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { PassportStoryFrame } from "@reintersect/passport-svelte/stories";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PassportStatus from "./PassportStatus.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Status",
    component: PassportStatus,
    parameters: { layout: "fullscreen" },
  });

  type Status = ComponentProps<typeof PassportStatus>["status"];

  const noop = () => undefined;
</script>

{#snippet status(value: Status, phone = false)}
  <PassportStoryFrame {phone}>
    <PassportStatus status={value} onRetry={noop} onClose={noop} />
  </PassportStoryFrame>
{/snippet}

<Story asChild name="Loading">{@render status("loading")}</Story>

<Story asChild name="Error">{@render status("error")}</Story>

<Story asChild name="Not ready yet">{@render status("unavailable")}</Story>

<Story asChild name="Phone 390, loading">{@render status("loading", true)}</Story>

<Story asChild name="Phone 390, error">{@render status("error", true)}</Story>

<Story asChild name="Phone 390, not ready yet">{@render status("unavailable", true)}</Story>
