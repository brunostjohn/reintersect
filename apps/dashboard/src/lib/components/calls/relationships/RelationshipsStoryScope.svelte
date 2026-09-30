<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CallRelationships } from "./types";
  import { provideCallRelationships } from "./callRelationships.svelte";
  import { STORY_VIEWER_MEMBER_ID } from "./relationshipFixtures";

  interface Props {
    relationships?: CallRelationships | "loading";
    children: Snippet;
  }

  const { relationships, children }: Props = $props();

  const pending = () => new Promise<CallRelationships>(() => undefined);

  provideCallRelationships({
    callId: () => "call-story",
    viewerMemberId: () => STORY_VIEWER_MEMBER_ID,
    enabled: () => relationships !== undefined,
    source: () =>
      relationships === undefined || relationships === "loading"
        ? pending()
        : Promise.resolve(relationships),
  });
</script>

{@render children()}
