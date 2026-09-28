<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import TypingIndicator, { type TypingIndicatorMember } from "./TypingIndicator.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Presence/Typing indicator",
    component: TypingIndicator,
    parameters: { layout: "padded" },
  });
</script>

<script lang="ts">
  const member = (firstName: string, lastName: string): TypingIndicatorMember => ({
    kind: "member",
    firstName,
    lastName,
    fullName: `${firstName} ${lastName}`.trim(),
    id: `${firstName}-${lastName}`,
    image: undefined,
    imageSrcset: undefined,
  });
  const MEMBERS = [member("Bruno", "Silva"), member("Fabia", "Chen"), member("Riley", "Patel")];
  const AGENT: TypingIndicatorMember = {
    kind: "agent",
    id: "reintersect",
    firstName: "Reintersect",
    fullName: "Reintersect",
    lastName: "",
  };
</script>

{#snippet indicator(members: TypingIndicatorMember[], width = 640)}
  <div class="max-w-full resize-x overflow-auto" style:width="{width}px">
    <TypingIndicator
      {members}
      containerClass="w-fit max-w-full rounded-lg border border-border bg-muted/30 px-3 py-1"
    />
  </div>
{/snippet}

<Story asChild name="Empty">{@render indicator([])}</Story>

<Story asChild name="Members loading">
  {@render indicator([])}
  <p class="text-sm text-muted-foreground">
    The indicator remains absent until member profiles resolve.
  </p>
</Story>

<Story asChild name="Members unavailable">
  {@render indicator([])}
  <p class="text-sm text-muted-foreground">
    Presence errors belong to the connection; this indicator has no error state.
  </p>
</Story>

<Story asChild name="One member">{@render indicator(MEMBERS.slice(0, 1))}</Story>

<Story asChild name="Populated">{@render indicator(MEMBERS)}</Story>

<Story asChild name="Narrow resizable slot">{@render indicator(MEMBERS, 270)}</Story>

<Story asChild name="Count in a tight slot">{@render indicator(MEMBERS, 150)}</Story>

<Story asChild name="One avatar and count">{@render indicator(MEMBERS, 112)}</Story>

<Story asChild name="Duplicate first names">
  {@render indicator([member("Bruno", "Silva"), member("Bruno", "Chen"), member("Fabia", "Patel")], 350)}
</Story>

<Story asChild name="Long and compound names">
  {@render indicator([member("Alexandria Catherine", "Montgomery-Worthington"), member("Mary Jane", "Watson, Jr.")], 350)}
</Story>

<Story asChild name="Partial names">
  {@render indicator([member("Cher", ""), member("", "Chen")], 300)}
</Story>

<Story asChild name="Agent alone">{@render indicator([AGENT])}</Story>

<Story asChild name="Agent with one member">{@render indicator([MEMBERS[0], AGENT])}</Story>

<Story asChild name="Agent with three members">{@render indicator([...MEMBERS, AGENT])}</Story>

<Story asChild name="Agent with a member in a tight slot">
  {@render indicator([MEMBERS[0], AGENT], 150)}
</Story>

<Story asChild name="Inline thread layout">
  <div class="w-80 max-w-full">
    <TypingIndicator members={MEMBERS} containerClass="px-2 pb-3 sm:px-4 sm:pb-4" />
  </div>
</Story>
