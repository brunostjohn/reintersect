<script lang="ts">
  import type { GuestCallRecap, RecapImages, RecapSummaryView } from "./types";
  import TooltipProvider from "@reintersect/ui/components/TooltipProvider";
  import { setIsPhoneContext } from "@reintersect/ui/isMobile";
  import GuestRecapFrame from "./GuestRecapFrame.svelte";
  import RecapAttribution from "./RecapAttribution.svelte";
  import RecapDocument from "./RecapDocument.svelte";
  import RecapFaceSprite from "./RecapFaceSprite.svelte";
  import { provideRecapFaces, recapFaceSeeds } from "./recapFaces";
  import { provideRecapHydrated } from "./recapHydrated";
  import { PLAIN_RECAP_IMAGES } from "./recapImages";
  import { guestRecapCall, guestRecapWorkspace } from "./recapModel";
  import { RecapMounted } from "./recapMounted.svelte";

  const NO_CITE_TIMES: ReadonlyMap<number, number> = new Map();

  interface Props {
    recap: GuestCallRecap;
    images?: RecapImages;
    view?: RecapSummaryView;
    onViewChange?: (view: RecapSummaryView) => void;
  }

  const { recap, images = PLAIN_RECAP_IMAGES, view, onViewChange }: Props = $props();

  const mounted = new RecapMounted();
  const uid = $props.id();

  const call = $derived(guestRecapCall({ recap, images }));
  const faces = $derived(recapFaceSeeds({ people: call.people, prefix: `rf-${uid}` }));
  const faceIds = $derived(new Map(faces.map(({ seed, id }) => [seed, id] as const)));
  const workspace = $derived(guestRecapWorkspace({ recap, images }));

  setIsPhoneContext();
  provideRecapHydrated(() => mounted.current);
  provideRecapFaces((seed) => faceIds.get(seed));
</script>

<TooltipProvider delayDuration={700}>
  <GuestRecapFrame column>
    {#snippet children(pageScroller)}
      <RecapDocument
        {call}
        citeTimes={NO_CITE_TIMES}
        {workspace}
        noun="meeting"
        {view}
        {pageScroller}
        {onViewChange}
      >
        {#snippet footer()}
          <RecapAttribution />
        {/snippet}
      </RecapDocument>
    {/snippet}
  </GuestRecapFrame>
  <RecapFaceSprite {faces} />
</TooltipProvider>
