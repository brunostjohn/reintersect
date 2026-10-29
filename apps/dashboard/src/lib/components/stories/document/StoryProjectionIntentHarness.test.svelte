<script lang="ts">
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { useStoryProjectionIntent } from "./storyProjectionIntent";

  setQueryClientContext(new QueryClient());
  setContext(AUTH_CTX_KEY, { memberId: "member-a" });

  const intent = useStoryProjectionIntent();
</script>

<a href="/stories/story-a" {@attach intent("story-a")}>Story</a>
