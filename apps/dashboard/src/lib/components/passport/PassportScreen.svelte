<script lang="ts">
  import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
  import type {
    PassportCapture,
    PassportStorySource,
    PassportTheme,
    StoryMode,
  } from "@reintersect/passport-svelte";
  import type { PassportState } from "$lib/components/passport/data/types";
  import { PassportStage } from "@reintersect/passport-svelte";
  import { analytics } from "$lib/analytics";
  import PublicLinkDialog from "$lib/components/publicLinks/PublicLinkDialog.svelte";
  import { usePublicLink } from "$lib/components/publicLinks/usePublicLink.svelte";
  import PassportStatus from "./PassportStatus.svelte";

  interface Props {
    state: PassportState;
    source: PassportStorySource;
    onRetry: () => void;
    onClose: () => void;
    reducedMotion?: boolean;
    initialMode?: StoryMode;
    theme?: PassportTheme;
  }

  const {
    state: passport,
    source,
    onRetry,
    onClose,
    reducedMotion,
    initialMode,
    theme,
  }: Props = $props();

  const capture: PassportCapture = (event, properties) => analytics.capture(event, properties);

  let shareOpen = $state(false);

  const shareSource = $derived<PublicLinkSource | undefined>(
    passport.status === "ready"
      ? {
          kind: "passport",
          memberId: passport.scene.bearer.memberId,
          nodeCount: passport.scene.count,
        }
      : undefined,
  );
  const publicLink = usePublicLink(() => shareSource);

  const openShare = () => {
    shareOpen = true;
  };

  const onShare = $derived(publicLink.shareable ? openShare : undefined);
</script>

{#if passport.status === "ready"}
  <PassportStage
    scene={passport.scene}
    {source}
    {capture}
    {reducedMotion}
    {initialMode}
    {theme}
    {onClose}
    {onShare}
  />
{:else}
  <PassportStatus status={passport.status} {onRetry} {onClose} />
{/if}

{#if shareSource}
  <PublicLinkDialog bind:open={shareOpen} source={shareSource} entry="passport_chrome" />
{/if}
