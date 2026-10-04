<script lang="ts">
  import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
  import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
  import type { ConnectorResourceRow } from "#svelte/nodes/externalReference/connectorRow.ts";
  import { ExternalReferenceNotFound } from "@reintersect/effect/schema";
  import { Predicate } from "effect";
  import { untrack } from "svelte";
  import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
  import { setExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import {
    connectorRecordOf,
    FIXTURE_IMAGE_URLS,
    WEB_DETAILS_HERO,
  } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import { setReferenceDataAdapter } from "#svelte/nodes/externalReference/dataAdapter.ts";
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
  const LOADING: ReactiveQuery<ConnectorResourceRow> = {
    current: undefined,
    status: "loading",
    stale: false,
    error: undefined,
    details: { source: "static" },
  };

  setReferenceDataAdapter({
    scope: `story-${storyMode}`,
    useConnectorResource: (args) =>
      storyMode === "loading" ? LOADING : settledQuery(recordFor(args())),
    imageUrls: FIXTURE_IMAGE_URLS,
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
