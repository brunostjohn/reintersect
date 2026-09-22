<script lang="ts">
  import type { GithubReferenceDetails } from "@reintersect/effect/schema";
  import GithubReferenceCard from "./GithubReferenceCard.svelte";

  interface Props {
    details: GithubReferenceDetails;
  }

  const { details }: Props = $props();
</script>

<div class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg">
  <GithubReferenceCard {details} />
</div>
