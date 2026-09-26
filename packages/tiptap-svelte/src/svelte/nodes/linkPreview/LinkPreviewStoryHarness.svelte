<script lang="ts">
  import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
  import { ExternalReferenceNotFound } from "@reintersect/effect/schema";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { Predicate } from "effect";
  import { setContext, untrack } from "svelte";
  import { setExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import {
    connectorRecordOf,
    WEB_DETAILS_HERO,
  } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import { GITHUB_STORY_PR } from "#svelte/nodes/externalReference/GithubStoryFixtures.ts";
  import LinkPreviewHost from "./LinkPreviewHost.svelte";

  interface Props {
    mode: "populated" | "loading" | "error" | "empty";
  }

  const { mode }: Props = $props();

  const rows = [connectorRecordOf(WEB_DETAILS_HERO), connectorRecordOf(GITHUB_STORY_PR)];
  const storyMode = untrack(() => mode);
  let root = $state<HTMLElement | null>(null);

  const recordFor = (args: unknown) =>
    storyMode === "populated" && Predicate.hasProperty(args, "externalRef")
      ? rows.find((row) => row.externalRef === args.externalRef)
      : undefined;

  const resolve = () =>
    storyMode === "loading"
      ? new Promise<ExternalReferenceDetails>(() => undefined)
      : Promise.reject(new ExternalReferenceNotFound({ message: "Fixture never known" }));

  setExternalReferenceAdapter({
    resolve,
    settingsHref: () => "/settings/workspace/integrations",
    accountSettingsHref: () => "/settings/agents/connectors",
    scopeKey: () => `link-preview-story-${storyMode}`,
  });
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "link-preview-story",
    context: { memberId: "member-fixture", orgId: `story-${storyMode}`, userId: "user-fixture" },
    current: { preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }) },
    destroyView: () => undefined,
    materialize: (_query: unknown, _refetch: unknown, _options: unknown, args: unknown) => ({
      current: recordFor(args),
      details: { type: storyMode === "loading" ? "unknown" : "complete" },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<div bind:this={root} class="max-w-prose p-6 text-sm leading-relaxed text-foreground">
  {#if mode === "empty"}
    <p>Nothing to preview here, just a sentence without links.</p>
  {:else}
    <p>
      Read
      <a class="underline" href={WEB_DETAILS_HERO.url}>how links become cards</a>, skim
      <a class="underline" href="https://example.com/never-seen">a page nobody has opened</a>
      and review
      <a class="underline" href={GITHUB_STORY_PR.url}>the header fix</a>.
    </p>
  {/if}
</div>
<LinkPreviewHost {root} />
