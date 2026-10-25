<script module lang="ts">
  import type { Component } from "svelte";
  import ClaudeIcon from "@reintersect/ui/components/ClaudeIcon";
  import OpenAIIcon from "@reintersect/ui/components/OpenAIIcon";
  import GranolaGlyph from "$lib/components/integrations/GranolaGlyph.svelte";
  import LinearGlyph from "$lib/components/integrations/LinearGlyph.svelte";
  import DiscordGlyph from "$lib/components/replica/base/DiscordGlyph.svelte";
  import SlackGlyph from "$lib/components/replica/base/SlackGlyph.svelte";
  import GithubGlyph from "./GithubGlyph.svelte";

  const MARKS: readonly { id: string; glyph: Component<{ class?: string }> }[] = [
    { id: "slack", glyph: SlackGlyph },
    { id: "discord", glyph: DiscordGlyph },
    { id: "github", glyph: GithubGlyph },
    { id: "linear", glyph: LinearGlyph },
    { id: "granola", glyph: GranolaGlyph },
    { id: "claude", glyph: ClaudeIcon },
    { id: "codex", glyph: OpenAIIcon },
  ];
</script>

<script lang="ts">
  import LogoWithText from "$lib/components/LogoWithText.svelte";
  import ChatView from "$lib/components/replica/chat/ChatView.svelte";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";
  import {
    PRODUCT_COMPOSER,
    REMEMBERS_HISTORY,
  } from "$lib/components/scenes/decision/product-chat";
  import { INTEGRATIONS_COPY } from "$lib/copy/integrations";
  import "./og-card.css";
  import "./og-integrations.css";
</script>

<section class="og-card og-integrations">
  <div class="og-brand"><LogoWithText /></div>
  <h1 class="og-integrations-heading">{INTEGRATIONS_COPY.heading}</h1>
  <ul class="og-integrations-marks" aria-hidden="true">
    {#each MARKS as mark (mark.id)}
      <li><mark.glyph class="og-integrations-mark" /></li>
    {/each}
  </ul>
  <div class="og-integrations-frame">
    <div class="og-integrations-clip" inert aria-hidden="true">
      <div class="og-integrations-canvas">
        <ReplicaRoot compact={false}>
          <ChatView
            entries={REMEMBERS_HISTORY.full}
            composer={PRODUCT_COMPOSER}
            compact={false}
            elapsedMs={0}
          />
        </ReplicaRoot>
      </div>
    </div>
  </div>
</section>
