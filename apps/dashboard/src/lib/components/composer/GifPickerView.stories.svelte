<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import GifPickerView from "./GifPickerView.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Composer/GIF results",
    component: GifPickerView,
    parameters: { layout: "centered" },
  });
</script>

<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";

  const sample = {
    id: 8_041_071_659_142_944,
    slug: "hello-hi-662",
    title: "Hello",
    type: "gif" as const,
    file: {
      hd: {
        gif: {
          url: "https://static.klipy.com/ii/935d7ab9d8c6202580a668421940ec81/14/af/um0L4dFH.gif",
          width: 498,
          height: 498,
        },
      },
      sm: {
        gif: {
          url: "https://static.klipy.com/ii/935d7ab9d8c6202580a668421940ec81/14/af/um0L4dFH.gif",
          width: 498,
          height: 498,
        },
      },
    },
  };
  const results = Array.from({ length: 80 }, (_, index) => ({
    ...sample,
    id: sample.id + index,
    title: `GIF ${index + 1}`,
  }));
  const noop = () => {};
</script>

{#snippet picker(props: Partial<ComponentProps<typeof GifPickerView>>)}
  <Tooltip.Provider>
    <div class="w-[21.5rem] rounded-md border bg-background text-foreground">
      <GifPickerView items={[]} onRetry={noop} onMore={noop} onPick={noop} {...props} />
    </div>
  </Tooltip.Provider>
{/snippet}

<Story asChild name="Populated">{@render picker({ items: [sample], hasMore: true })}</Story>
<Story asChild name="Large result set">{@render picker({ items: results })}</Story>
<Story asChild name="Loading">{@render picker({ loading: true })}</Story>
<Story asChild name="Empty">{@render picker({ search: "no match" })}</Story>
<Story asChild name="Error">{@render picker({ failed: true })}</Story>
<Story asChild name="Next page error">{@render picker({ items: [sample], failed: true })}</Story>
<Story asChild name="Unavailable">{@render picker({ unavailable: true })}</Story>
