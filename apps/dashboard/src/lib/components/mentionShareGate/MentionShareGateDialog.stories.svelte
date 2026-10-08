<script module lang="ts">
  import type { GatedConversation, ShareGateCircle } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MentionShareGateDialog from "./MentionShareGateDialog.svelte";
  import { memberRecipient } from "./shareGate";

  const people = [
    memberRecipient("fabia", { name: "Fabia Becaus" }),
    memberRecipient("bruno", { name: "Bruno St John" }),
    memberRecipient("austin", { name: "Austin Powers" }),
    memberRecipient("ada", { name: "Ada Lovelace" }),
    memberRecipient("grace", { name: "Grace Hopper" }),
  ];
  const circles: ReadonlyArray<ShareGateCircle> = [
    { kind: "circle", id: "product", name: "Product", emoji: "🎨" },
    { kind: "circle", id: "engineering", name: "Engineering", emoji: "🛠️" },
    { kind: "circle", id: "design", name: "Design", emoji: "✏️" },
    { kind: "circle", id: "growth", name: "Growth", emoji: "🌱" },
  ];
  const conversation: GatedConversation = {
    id: "pricing",
    title: "Pricing rethink",
    canShare: true,
    missingMembers: [],
    missingCircles: circles.slice(0, 1),
  };

  const { Story } = defineMeta({
    title: "Dashboard/Mentions/Share gate",
    component: MentionShareGateDialog,
    parameters: { layout: "fullscreen" },
    args: {
      open: true,
      canShare: true,
      conversations: [conversation],
      failed: false,
      sharing: false,
      onCancel: () => undefined,
      onShare: () => undefined,
      onSkip: () => undefined,
    },
  });
</script>

<Story name="Populated" />
<Story name="Sharing" args={{ sharing: true }} />
<Story name="Share failed" args={{ failed: true }} />
<Story
  name="Nothing you can share"
  args={{ canShare: false, conversations: [{ ...conversation, canShare: false }] }}
/>
<Story name="Closed" args={{ open: false, conversations: [] }} />
<Story
  name="Missing person access"
  args={{ conversations: [{ ...conversation, missingCircles: [], missingMembers: people.slice(2, 3) }] }}
/>
<Story
  name="Missing circle and person access in a chat"
  args={{ conversations: [{ ...conversation, missingMembers: people.slice(2, 3) }] }}
/>
<Story
  name="Multiple people and circles"
  args={{ conversations: [{ ...conversation, missingMembers: people, missingCircles: circles }] }}
/>
<Story
  name="Multiple conversations"
  args={{ conversations: [conversation, { ...conversation, id: "hiring", title: "Hiring plan", missingMembers: people.slice(2), missingCircles: circles }] }}
/>
