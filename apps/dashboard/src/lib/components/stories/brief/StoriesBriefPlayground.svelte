<script lang="ts">
  import StoriesBrief from "./StoriesBrief.svelte";
  import { useStoriesBrief } from "./storiesBriefData.svelte";

  const brief = useStoriesBrief();
</script>

<div class="p-8" data-brief-ready={brief.ready}>
  {#if brief.ready}
    <StoriesBrief sentences={brief.sentences} mentions={brief.mentions} written={brief.written} />
  {/if}
</div>
