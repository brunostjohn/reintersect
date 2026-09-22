<script lang="ts">
  import type { GithubPreviewMode } from "./githubPreviewFixtures";
  import { parseGithubReferenceUrl } from "@reintersect/effect/schema/externalReferences";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy } from "svelte";
  import { setExternalReferenceAdapter } from "./adapter";
  import ExternalReferenceNode from "./ExternalReferenceNode.svelte";
  import { GITHUB_STORY_RUN } from "./GithubStoryFixtures";
  import { createGithubPreviewAdapter } from "./githubPreviewFixtures";
  import Preview from "./Preview.svelte";

  interface Props {
    mode: GithubPreviewMode;
  }
  const { mode }: Props = $props();

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const adapter = $derived(createGithubPreviewAdapter(mode));
  const target = parseGithubReferenceUrl(GITHUB_STORY_RUN.url);

  setExternalReferenceAdapter({
    queryOptions: (value) => adapter.queryOptions(value),
    resolve: (value) => adapter.resolve(value),
    scopeKey: () => adapter.scopeKey(),
    githubWorkspaceSettingsHref: "/settings/workspace/integrations",
  });
  onDestroy(() => client.clear());
</script>

<QueryClientProvider {client}>
  <div class="flex max-w-full flex-col gap-8 p-4 text-foreground">
    <p>
      Deploy went through:
      <ExternalReferenceNode
        provider="github"
        identifier={GITHUB_STORY_RUN.identifier}
        url={GITHUB_STORY_RUN.url}
        title="Deploy dashboard #4821"
      />
    </p>
    <div
      class="w-[440px] max-w-full rounded-xl border border-card-foreground/15 bg-primary-foreground shadow-lg"
    >
      {#if target}
        <Preview {target} {adapter} />
      {/if}
    </div>
  </div>
</QueryClientProvider>
