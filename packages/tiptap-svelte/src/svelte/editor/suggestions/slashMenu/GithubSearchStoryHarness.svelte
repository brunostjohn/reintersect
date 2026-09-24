<script module lang="ts">
  import type { GithubSearchResults } from "@reintersect/effect/schema";
  import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
  import { ExternalReferenceRateLimited } from "@reintersect/effect/schema";

  export type GithubSearchStoryMode =
    | "results"
    | "empty"
    | "codeUnavailable"
    | "truncated"
    | "cooldown";

  const STORY_RESULTS: GithubSearchResults = {
    repositories: [
      {
        target: {
          provider: "github",
          kind: "repository",
          owner: "reintersect",
          repo: "reintersect",
          identifier: "reintersect/reintersect",
          url: "https://github.com/reintersect/reintersect",
        },
        repository: "reintersect/reintersect",
        title: "reintersect",
        description: "Where conversations become shared understanding.",
        private: true,
        defaultBranch: "dev",
      },
    ],
    issues: [
      {
        target: {
          provider: "github",
          kind: "issue",
          owner: "reintersect",
          repo: "reintersect",
          number: 1791,
          identifier: "reintersect/reintersect#1791",
          url: "https://github.com/reintersect/reintersect/issues/1791",
        },
        repository: "reintersect/reintersect",
        title: "Login form drops the password manager",
        state: "open",
        stateReason: null,
        author: "octocat",
        updatedAt: "2026-09-21T17:00:00Z",
        commentCount: 7,
      },
      {
        target: {
          provider: "github",
          kind: "issue",
          owner: "reintersect",
          repo: "reintersect",
          number: 1604,
          identifier: "reintersect/reintersect#1604",
          url: "https://github.com/reintersect/reintersect/issues/1604",
        },
        repository: "reintersect/reintersect",
        title: "Login rate limit is too aggressive on shared networks",
        state: "closed",
        stateReason: "not_planned",
        author: "hubot",
        updatedAt: "2026-09-12T09:00:00Z",
        commentCount: 2,
      },
    ],
    pullRequests: [
      {
        target: {
          provider: "github",
          kind: "pull_request",
          owner: "reintersect",
          repo: "reintersect",
          number: 1842,
          identifier: "reintersect/reintersect#1842",
          url: "https://github.com/reintersect/reintersect/pull/1842",
        },
        repository: "reintersect/reintersect",
        title: "Rework the login form",
        state: "open",
        draft: false,
        author: "octocat",
        updatedAt: "2026-09-21T17:00:00Z",
      },
    ],
    code: {
      items: [
        {
          target: {
            provider: "github",
            kind: "file",
            owner: "reintersect",
            repo: "reintersect",
            ref: "dev",
            path: "apps/dashboard/src/lib/auth/login.ts",
            identifier: "reintersect/reintersect:apps/dashboard/src/lib/auth/login.ts",
            url: "https://github.com/reintersect/reintersect/blob/dev/apps/dashboard/src/lib/auth/login.ts",
          },
          repository: "reintersect/reintersect",
          title: "login.ts",
          path: "apps/dashboard/src/lib/auth/login.ts",
          ref: "dev",
          language: "TypeScript",
        },
      ],
      unavailable: null,
    },
    truncated: false,
  };

  const EMPTY_RESULTS: GithubSearchResults = {
    repositories: [],
    issues: [],
    pullRequests: [],
    code: { items: [], unavailable: null },
    truncated: false,
  };

  const storyResults = (mode: GithubSearchStoryMode): GithubSearchResults => {
    if (mode === "empty") return EMPTY_RESULTS;
    if (mode === "truncated") return { ...STORY_RESULTS, truncated: true };
    if (mode === "codeUnavailable") {
      return {
        ...STORY_RESULTS,
        code: { items: [], unavailable: "personal_connection_required" },
      };
    }

    return STORY_RESULTS;
  };

  const createGithubStoryAdapter = (mode: GithubSearchStoryMode): ExternalReferenceAdapter => ({
    scopeKey: () => `storybook-github-${mode}`,
    accountSettingsHref: () => "#personal-connectors",
    settingsHref: () => "#workspace-connectors",
    resolve: () => new Promise(() => undefined),
    searchGithubQueryOptions: (query, filter = "all") => ({
      queryKey: ["storybook-github-search", mode, query, filter],
      queryFn: () =>
        mode === "cooldown"
          ? Promise.reject(
              new ExternalReferenceRateLimited({
                message: "Fixture rate limit",
                retryAt: Date.now() + 30_000,
              }),
            )
          : Promise.resolve(storyResults(mode)),
      retry: false,
      gcTime: 0,
    }),
  });
</script>

<script lang="ts">
  import { ExternalReference } from "@reintersect/tiptap/isomorphic";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Editor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { onDestroy, onMount, untrack } from "svelte";
  import GithubSearch from "./GithubSearch.svelte";

  interface Props {
    mode: GithubSearchStoryMode;
    typed?: string;
  }

  const { mode, typed = "login" }: Props = $props();

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const adapter = $derived(createGithubStoryAdapter(mode));
  const opening = untrack(() => typed);
  let editor = $state<Editor>();
  let search = $state<GithubSearch>();
  let query = $state(opening);
  let open = $state(true);

  onMount(() => {
    const instance = new Editor({
      element: document.createElement("div"),
      extensions: [StarterKit, ExternalReference().baseNodeCreate()],
      content: `<p>/github ${opening}</p>`,
      editorProps: {
        attributes: { "aria-label": "GitHub search story composer" },
        handleKeyDown: (_view, event) => open && (search?.onKeyDown({ event }) ?? false),
      },
      onUpdate: ({ editor: current }) => {
        query = current.getText().replace(/^\/github\s?/, "");
      },
    });
    editor = instance;

    return () => instance.destroy();
  });

  onDestroy(() => client.clear());
</script>

<QueryClientProvider {client}>
  {#if editor}
    {@const currentEditor = editor}
    <div class="w-[24rem] max-w-full space-y-2 text-foreground">
      <div
        class="rounded-lg border bg-background p-3 text-sm"
        {@attach (element) => { element.append(currentEditor.view.dom); }}
      ></div>
      {#if open}
        {#key mode}
          <GithubSearch
            bind:this={search}
            editor={currentEditor}
            {adapter}
            {query}
            range={{ from: 1, to: 9 + query.length }}
            dismiss={() => { open = false; }}
          />
        {/key}
      {/if}
    </div>
  {/if}
</QueryClientProvider>
