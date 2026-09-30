<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MemorySourceMeta from "./MemorySourceMeta.svelte";

  const RECAP =
    "/circles/product/conversation/post-1/call/call-1/summary?source=citation&segment=14";

  const { Story } = defineMeta({
    title: "Dashboard/Memory/Source meta",
    component: MemorySourceMeta,
  });
</script>

<Story
  name="Call linked"
  args={{ kind: "call", label: "Call · Weekly sync · 1:23", href: RECAP }}
/>
<Story name="Call unlinked" args={{ kind: "call", label: "Call · Launch checklist" }} />
<Story
  name="Conversation"
  args={{ kind: "conversation", label: "Search rewrite timeline", href: "/circles/product" }}
/>
<Story
  name="Long label"
  args={{
    kind: "call",
    label:
      "Call · Quarterly planning for the search rewrite, the billing rollout and the partner brief · 1:02:05",
    href: RECAP,
    class: "w-64",
  }}
/>
