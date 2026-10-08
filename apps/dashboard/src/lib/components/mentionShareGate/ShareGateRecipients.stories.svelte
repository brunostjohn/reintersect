<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ShareGateRecipients from "./ShareGateRecipients.svelte";
  import { memberRecipient } from "./shareGate";

  const people = [
    memberRecipient("fabia", { name: "Fabia Becaus" }),
    memberRecipient("bruno", { name: "Bruno St John" }),
    memberRecipient("austin", { name: "Austin Powers" }),
    memberRecipient("ada", { name: "Ada Lovelace" }),
    memberRecipient("grace", { name: "Grace Hopper" }),
  ];

  const { Story } = defineMeta({
    title: "Dashboard/Mentions/Share recipients",
    component: ShareGateRecipients,
    parameters: { layout: "centered" },
    args: {
      label: m.sidebar_chrome_share_gate_people_needing_access(),
      recipients: people,
    },
  });
</script>

<Story name="Multiple people" />
<Story name="Single person" args={{ recipients: people.slice(0, 1) }} />
<Story name="Empty" args={{ recipients: [] }} />
<Story name="Unavailable person" args={{ recipients: [memberRecipient("missing", undefined)] }} />
<Story
  name="Single circle"
  args={{ label: m.sidebar_chrome_share_gate_circles_needing_access(), recipients: [{ kind: "circle", id: "product", name: "Product", emoji: "🎨" }] }}
/>
<Story
  name="Multiple circles and long names"
  args={{
    label: m.sidebar_chrome_share_gate_circles_needing_access(),
    recipients: [
      { kind: "circle", id: "product", name: "Product strategy and customer research", emoji: "🎨" },
      { kind: "circle", id: "engineering", name: "Engineering", emoji: "🛠️" },
      { kind: "circle", id: "design", name: "Design", emoji: "✏️" },
      { kind: "circle", id: "growth", name: "Growth", emoji: "🌱" },
    ],
  }}
/>
