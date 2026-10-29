<script lang="ts">
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { provideStoryOpenPrefetch } from "./storyOpenPrefetch.svelte";

  interface PreloadRequest {
    readonly query: { readonly queryName: string };
    readonly args: unknown;
  }

  interface Props {
    preloaded: Array<string>;
  }

  const { preloaded }: Props = $props();

  setQueryClientContext(new QueryClient());
  setContext(AUTH_CTX_KEY, { memberId: "member-a" });
  setContext(ZERO_CONTEXT_KEY, {
    current: {
      preload: (request: PreloadRequest) => {
        preloaded.push(`${request.query.queryName}:${JSON.stringify(request.args)}`);

        return { cleanup: () => undefined, complete: Promise.resolve() };
      },
    },
  });

  const intent = provideStoryOpenPrefetch();
</script>

<a href="/stories/story-a" {@attach intent.attach("story-a")}>Story A</a>
<a href="/stories/story-b" {@attach intent.attach("story-b")}>Story B</a>
