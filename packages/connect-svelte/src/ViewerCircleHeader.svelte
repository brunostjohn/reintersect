<script lang="ts">
  import type { ViewCircle } from "./types";
  import { m } from "@reintersect/copy/messages";
  import CircleHeaderIdentity from "./CircleHeaderIdentity.svelte";
  import MobileCircleDescription from "./MobileCircleDescription.svelte";
  import ViewerBanner from "./ViewerBanner.svelte";
  import ViewerMembers from "./ViewerMembers.svelte";
  import { useViewerContent } from "./viewerContentStore.svelte";
  import { viewerConnection } from "./viewerIdentity";

  interface Props {
    circle: ViewCircle;
  }

  const { circle }: Props = $props();

  const viewer = useViewerContent();

  const connection = $derived(viewerConnection(circle));
  const bannerUrl = $derived(viewer?.resolveUrl(circle.bannerUrl) ?? circle.bannerUrl);
</script>

<header data-testid="connect-viewer-header">
  <div
    class="relative aspect-[3_/_1] h-fit w-full overflow-hidden rounded-t-lg [mask-image:linear-gradient(to_bottom,black_45%,transparent_95%)] sm:aspect-[44_/_9]"
  >
    <ViewerBanner url={bannerUrl} seed={circle.bannerSeed} />
  </div>

  <div class="relative z-10 -mt-[1.6667%] pt-0.5 sm:-mt-[1.0227%]">
    <CircleHeaderIdentity
      slug={circle.bannerSeed}
      emoji={circle.circleEmoji ?? ""}
      name={circle.circleName}
      external
      {connection}
      connectionSettled
      class="min-w-0 pl-2 sm:pl-3"
    />

    {#if circle.circleDescription !== null}
      <MobileCircleDescription description={circle.circleDescription} />
      <p
        class="hidden max-w-[520px] pl-3 pt-1.5 text-[13px] leading-[1.6] text-muted-foreground [text-wrap:pretty] sm:line-clamp-2"
      >
        {circle.circleDescription}
      </p>
    {/if}

    <div
      class="flex flex-wrap items-center gap-x-2 gap-y-1 pl-2 pt-3 text-[13px] leading-5 text-muted-foreground sm:pl-3"
    >
      <ViewerMembers members={circle.members} count={circle.memberCount} />
      <span aria-hidden="true">·</span>
      <span>{m.connect_viewer_conversation_count({ count: circle.conversationCount })}</span>
      {#if circle.decisionCount > 0}
        <span aria-hidden="true">·</span>
        <span>{m.connect_viewer_decision_count({ count: circle.decisionCount })}</span>
      {/if}
    </div>
  </div>
</header>
