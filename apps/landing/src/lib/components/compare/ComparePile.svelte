<script lang="ts">
  import BrainCard from "$lib/components/compare/pile/BrainCard.svelte";
  import ClaudeCodeCard from "$lib/components/compare/pile/ClaudeCodeCard.svelte";
  import ClaudeSearchCard from "$lib/components/compare/pile/ClaudeSearchCard.svelte";
  import FilesCard from "$lib/components/compare/pile/FilesCard.svelte";
  import GranolaCard from "$lib/components/compare/pile/GranolaCard.svelte";
  import LinearCard from "$lib/components/compare/pile/LinearCard.svelte";
  import MeetingCard from "$lib/components/compare/pile/MeetingCard.svelte";
  import NotionCard from "$lib/components/compare/pile/NotionCard.svelte";
  import ReminderCard from "$lib/components/compare/pile/ReminderCard.svelte";
  import ReviewCard from "$lib/components/compare/pile/ReviewCard.svelte";
  import StandupCard from "$lib/components/compare/pile/StandupCard.svelte";
  import ThreadCard from "$lib/components/compare/pile/ThreadCard.svelte";
</script>

<div class="compare-pile">
  <div class="compare-pile-column">
    <ClaudeSearchCard index={0} />
    <ClaudeCodeCard index={1} />
    <FilesCard index={3} />
    <NotionCard index={4} />
    <MeetingCard index={9} />
    <StandupCard index={10} />
  </div>
  <div class="compare-pile-column">
    <ReviewCard index={2} />
    <LinearCard index={5} />
    <GranolaCard index={6} />
    <ReminderCard index={7} />
    <BrainCard index={8} />
    <ThreadCard index={11} />
  </div>
</div>
