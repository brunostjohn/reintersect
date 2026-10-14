<script lang="ts">
  import { setContext } from "svelte";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import CirclePeekHint from "./CirclePeekHint.svelte";
  import { STORY_SESSION, storyMembership } from "./circlesStoryFixtures";

  interface Props {
    state?: "peeking" | "joined" | "private" | "loading";
  }

  const { state = "peeking" }: Props = $props();

  const membership = $derived(
    storyMembership({
      slug: "podcast",
      name: "Podcast",
      emoji: "🎧",
      visibility: state === "private" ? "private" : "public",
      joined: state === "joined",
    }),
  );

  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setStoryZero((queryName) => {
    if (queryName !== "circles.myCircles") return { current: undefined, details: COMPLETE };
    if (state === "loading") return { current: undefined, details: UNKNOWN };

    return { current: [membership], details: COMPLETE };
  });
</script>

<div class="w-[32rem] bg-background p-4 text-foreground">
  <div class="rounded-xl border border-border/70 px-4 py-3 text-sm text-muted-foreground">
    <!-- i18n-ignore: stand-in for the chat composer -->
    Composer
  </div>
  <div class="px-4 pt-1.5">
    <CirclePeekHint teamId={membership.teamId} circleName="Podcast" />
  </div>
</div>
