<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Pencil from "@lucide/svelte/icons/pencil";
  import { m } from "@reintersect/copy/messages";
  import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
  import { Avatar, ImageCropper } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import CircleAgentSettingsSection from "$lib/components/circleAgentNotepad/CircleAgentSettingsSection.svelte";
  import { useCircleAgentNotes } from "$lib/components/circleAgentNotepad/circleAgentNotes.svelte";
  import { useSubscriptionGap } from "$lib/components/circleAgentNotepad/subscriptionGap.svelte";
  import { CircleKindSection, useCircleChatSettings } from "$lib/components/circleChat/settings";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import CircleBanner from "$lib/components/teams/CircleBanner.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { APIClient, eq } from "$lib/effect";
  import { useCirclePermissions, useFeatureFlag } from "$lib/hooks";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
  import { evictFailedGeneratedBanner } from "$lib/pwa/generatedBannerCache";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";
  import { dev, getRedirectUrl } from "$lib/utils";
  import CircleDescriptionForm from "./CircleDescriptionForm.svelte";
  import CircleEmojiRow from "./CircleEmojiRow.svelte";
  import CircleSettingsPage from "./CircleSettingsPage.svelte";
  import CircleSettingsSkeleton from "./CircleSettingsSkeleton.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const CARD_CLASS = "@container overflow-hidden rounded-xl border border-muted-foreground/20";

  const circleQuery = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: slug }));
  const circleChat = useCircleChatSettings(() => slug);
  const circle = $derived(
    !circleQuery.stale && circleQuery.current?.slug === slug ? circleQuery.current : undefined,
  );
  const bannerImage = $derived(circle?.image);
  const bannerUrl = $derived(
    bannerImage ? getRedirectUrl("banner", bannerImage) : `https://avatar.vercel.sh/${slug}`,
  );
  let failedBanner = $state<string | null>(null);

  const circleAgentFlag = useFeatureFlag(
    () => CIRCLE_AGENT_FLAG,
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const circleChatFlag = useCircleChatFlag();
  const permissions = useCirclePermissions(() => ({ slug }));
  const connection = useCircleConnection(() => circle?.id);
  const subscriptionGap = useSubscriptionGap(
    () => circle !== undefined && circleAgentFlag.flagValue === true,
  );
  const agentNotes = useCircleAgentNotes(() => ({
    teamId: circleAgentFlag.flagValue === true ? circle?.id : undefined,
    connected: connection.identity !== undefined,
  }));
  const membershipKnown = $derived(
    !permissions.query.stale && (permissions.query.complete || permissions.member !== undefined),
  );
  const agentLevel = $derived(
    circle &&
      circleAgentFlag.flagValue === true &&
      connection.complete &&
      subscriptionGap.settled &&
      membershipKnown
      ? {
          stored: circle.agentLevel ?? null,
          visibility: circle.visibility,
          external: circle.external,
          connected: connection.identity !== undefined,
        }
      : undefined,
  );
  const agentPending = $derived(
    circleAgentFlag.flagValue === true && (agentLevel === undefined || !agentNotes.settled),
  );

  useAppStartupReady(() => !agentPending, "settings.circle.general");

  const teamMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (banner: File) {
        const client = yield* APIClient;

        const payload = new FormData();
        payload.append("banner", banner);

        return yield* client.Teams.updateTeam({
          payload,
          path: { slug },
          withResponse: true,
        });
      }),
      onError: (error) => {
        toast.error(m.settings_circle_general_banner_update_failed(), {
          description: dev ? JSON.stringify(error) : undefined,
        });
      },
    }),
  );

  const onCropped = (blob: Blob) => {
    teamMutation.mutate(new File([blob], "banner.png", { type: blob.type }));
  };
</script>

{#if circle && agentPending}
  <CircleSettingsSkeleton
    variant="general"
    chatEnabled={circleChatFlag.flagValue === true}
    {circle}
  />
{:else if circle}
  <CircleSettingsPage
    {slug}
    title={m.common_labels_general()}
    description={m.settings_circle_general_description()}
  >
    <div class="space-y-4">
      {#if !circle.external}
        <div class={CARD_CLASS}>
          <CircleEmojiRow circleId={circle.id} emoji={circle.emoji} />
        </div>
      {/if}

      <div class={CARD_CLASS}>
        {#key teamMutation.isError}
          <ImageCropper.Root
            {onCropped}
            src={bannerUrl}
            maxOutputSize={2560}
            disabled={teamMutation.isPending}
          >
            <div class="px-4 py-4 @sm:px-5">
              <div class="min-w-0">
                <p class="text-sm font-medium">{m.settings_circle_general_banner_title()}</p>
                <p class="mt-px text-[13px] text-muted-foreground">
                  {circleChat.state === "chat"
                    ? m.settings_circle_general_banner_description_chat()
                    : m.settings_circle_general_banner_description()}
                </p>
              </div>

              <ImageCropper.UploadTrigger
                role="button"
                tabindex={teamMutation.isPending ? -1 : 0}
                aria-disabled={teamMutation.isPending}
                aria-label={teamMutation.isPending
                  ? m.settings_circle_general_banner_uploading()
                  : m.settings_circle_general_banner_upload()}
                aria-busy={teamMutation.isPending}
                class={`group relative mt-3 block w-full overflow-hidden rounded-lg border bg-muted text-left outline-none transition-colors hover:border-muted-foreground/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${teamMutation.isPending ? "cursor-wait" : "cursor-pointer"}`}
              >
                <ImageCropper.Preview>
                  {#snippet child({ src })}
                    <Avatar.Root
                      onLoadingStatusChange={(status) => {
                        if (status === "error" && src) Effect.runFork(evictFailedGeneratedBanner(src));
                      }}
                      class="aspect-[3_/_1] h-auto w-full rounded-none bg-gradient-to-br from-primary/10 via-primary/20 to-primary/40 @sm:aspect-[44_/_9]"
                    >
                      {#if bannerImage && src === bannerUrl}
                        {#if failedBanner === bannerImage}
                          <span class="flex size-full items-center justify-center bg-transparent">
                            <span class="sr-only">{m.settings_circle_general_banner_empty()}</span>
                          </span>
                        {:else}
                          <CircleBanner
                            image={bannerImage}
                            {slug}
                            alt={m.settings_circle_general_banner_alt()}
                            onFallbackError={() => (failedBanner = bannerImage)}
                          />
                        {/if}
                      {:else}
                        <Avatar.Image
                          {src}
                          alt={m.settings_circle_general_banner_alt()}
                          class="object-cover"
                        />
                        <Avatar.Fallback class="rounded-none bg-transparent">
                          <span class="sr-only">{m.settings_circle_general_banner_empty()}</span>
                        </Avatar.Fallback>
                      {/if}
                    </Avatar.Root>
                  {/snippet}
                </ImageCropper.Preview>
                <span
                  class="pointer-events-none absolute right-2 top-2 inline-flex size-8 items-center justify-center rounded-md border border-white/20 bg-black/60 text-white shadow-sm backdrop-blur-sm transition-colors group-hover:bg-black/75"
                  aria-hidden="true"
                >
                  {#if teamMutation.isPending}
                    <LoaderCircle class="size-3.5 animate-spin" />
                  {:else}
                    <Pencil class="size-3.5" strokeWidth={1.75} />
                  {/if}
                </span>
              </ImageCropper.UploadTrigger>
              <p class="mt-2 text-xs text-muted-foreground/70">
                {m.settings_circle_general_banner_recommended_size()}
              </p>
            </div>
            <ImageCropper.Dialog>
              <ImageCropper.Cropper aspect={44 / 9} cropShape="rect" />
              <ImageCropper.Controls>
                <ImageCropper.Crop />
                <ImageCropper.Cancel />
              </ImageCropper.Controls>
            </ImageCropper.Dialog>
          </ImageCropper.Root>
        {/key}
      </div>

      <div class={CARD_CLASS}>
        <CircleDescriptionForm circleId={circle.id} description={circle.description} />
      </div>
    </div>

    {#if circleChat.kindEditable && circleChat.kind}
      <CircleKindSection
        class="mt-8"
        teamId={circle.id}
        circleName={circle.name}
        kind={circleChat.kind}
        lockedKind={circleChat.kindLock}
      />
    {/if}

    {#if agentLevel}
      <CircleAgentSettingsSection
        class="mt-8"
        teamId={circle.id}
        level={agentLevel}
        canEdit={permissions.hasRole(["owner", "admin"])}
        needsSubscription={subscriptionGap.missing}
        notes={agentNotes}
      />
    {/if}
  </CircleSettingsPage>
{/if}
