<script module lang="ts">
  import type { ConversationKind } from "$lib/components/circleChat/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import KindGlyph from "./KindGlyph.svelte";
  import PrimitiveStoryFrame, { type StoryTheme } from "./PrimitiveStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Primitives/Kind glyph",
    component: KindGlyph,
    parameters: { layout: "fullscreen" },
  });

  const KINDS: ReadonlyArray<{ kind: ConversationKind; title: string }> = [
    { kind: "message", title: "Typing indicators acting weird" },
    { kind: "call", title: "Northwind contract" },
    { kind: "agentRun", title: "Onboarding checklist rewrite" },
    { kind: "pullRequest", title: "SAML for the Hexclave pilot" },
    { kind: "decision", title: "Second designer in Q4" },
    { kind: "writeUp", title: "SSO doc for Hexclave" },
    { kind: "video", title: "Desktop update walkthrough" },
    { kind: "screenshots", title: "New pricing table, before and after" },
  ];
</script>

{#snippet sheet(theme: StoryTheme | undefined)}
  <PrimitiveStoryFrame {theme} class="px-4">
    <div class="flex flex-col gap-1">
      {#each KINDS as row (row.kind)}
        <span class="flex h-7 items-center gap-2.5 text-[13px]">
          <KindGlyph kind={row.kind} labelled />
          <span class="w-28 shrink-0 text-xs text-muted-foreground">{row.kind}</span>
          <span class="truncate">{row.title}</span>
        </span>
      {/each}
    </div>

    <div class="flex items-center gap-4">
      {#each KINDS as row (row.kind)}
        <KindGlyph kind={row.kind} class="size-4" />
      {/each}
    </div>
  </PrimitiveStoryFrame>
{/snippet}

<Story asChild name="Every kind">{@render sheet(undefined)}</Story>

<Story asChild name="Every kind, dark">{@render sheet("dark")}</Story>

<Story asChild name="Every kind, light">{@render sheet("light")}</Story>
