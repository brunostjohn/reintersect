<script lang="ts">
  import CopySegments from "$lib/components/CopySegments.svelte";
  import BrainCard from "$lib/components/compare/pile/BrainCard.svelte";
  import ClaudeCodeCard from "$lib/components/compare/pile/ClaudeCodeCard.svelte";
  import ClaudeSearchCard from "$lib/components/compare/pile/ClaudeSearchCard.svelte";
  import { dropIn } from "$lib/components/compare/pile/drop-in";
  import FilesCard from "$lib/components/compare/pile/FilesCard.svelte";
  import GranolaCard from "$lib/components/compare/pile/GranolaCard.svelte";
  import LinearCard from "$lib/components/compare/pile/LinearCard.svelte";
  import MeetingCard from "$lib/components/compare/pile/MeetingCard.svelte";
  import NotionCard from "$lib/components/compare/pile/NotionCard.svelte";
  import ReminderCard from "$lib/components/compare/pile/ReminderCard.svelte";
  import ReviewCard from "$lib/components/compare/pile/ReviewCard.svelte";
  import StandupCard from "$lib/components/compare/pile/StandupCard.svelte";
  import ThreadCard from "$lib/components/compare/pile/ThreadCard.svelte";
  import { PILE_COPY } from "$lib/copy/home";
  import "$lib/components/compare/compare-pile.css";
  import "$lib/components/scenes/decision/section.css";
  import "./pile.css";
</script>

<section class="story-scene" aria-labelledby="pile-title">
  <div class="story-scene-copy">
    <h2 id="pile-title">{PILE_COPY.heading}</h2>
    <p class="story-scene-line"><CopySegments text={PILE_COPY.line} surface="pile" /></p>
  </div>
  <p class="sr-only">{PILE_COPY.narration}</p>

  <div {@attach dropIn} class="pile-heap" aria-hidden="true" inert data-nosnippet>
    <ClaudeSearchCard index={0} />
    <ClaudeCodeCard index={1} />
    <ReviewCard index={2} />
    <FilesCard index={3} />
    <NotionCard index={4} />
    <LinearCard index={5} />
    <GranolaCard index={6} />
    <ReminderCard index={7} />
    <BrainCard index={8} />
    <MeetingCard index={9} />
    <StandupCard index={10} />
    <ThreadCard index={11} />
  </div>
</section>
