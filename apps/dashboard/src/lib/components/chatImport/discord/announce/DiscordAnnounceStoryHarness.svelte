<script module lang="ts">
  import type { AnnounceDiscordOptions } from "$lib/components/chatImport/discord/types";
  import { DiscordAnnounceMissingAccessError } from "@reintersect/backend/client";
  import { Option } from "effect";

  export type StoryChannelsState = "loading" | "error" | "ready";

  export type StorySendResponse = "sent" | "missingAccess" | "failed";

  const STORY_PACE_MS = 900;

  const paced = () => new Promise((resolve) => setTimeout(resolve, STORY_PACE_MS));

  const respondTo = (response: StorySendResponse, { channelId }: AnnounceDiscordOptions) =>
    paced().then(() => {
      if (response === "sent") {
        return { messageUrl: Option.some(`https://discord.com/channels/1100/${channelId}/1300`) };
      }

      if (response === "missingAccess") {
        throw Object.assign(new Error("Story announcement failure"), {
          _tag: "EffectQueryFailure",
          failure: new DiscordAnnounceMissingAccessError(),
        });
      }

      throw new Error("Discord could not post the announcement");
    });
</script>

<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import type { ChatImportRow } from "$lib/components/chatImport/types";
  import type { DiscordAnnounceActions, DiscordAnnounceChannelRow } from "./types";
  import { createMutation, QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import {
    DISCORD_ANNOUNCE_MUTATION_KEY,
    DISCORD_SKIP_ANNOUNCEMENT_MUTATION_KEY,
  } from "./announceOutcome";
  import DiscordAnnouncePanel from "./DiscordAnnouncePanel.svelte";

  interface Props {
    row: ChatImportRow;
    reviewing?: boolean;
    channels?: ReadonlyArray<DiscordAnnounceChannelRow>;
    channelsState?: StoryChannelsState;
    workspaceName?: string | null;
    response?: StorySendResponse;
    seed?: (client: QueryClient) => void;
    actions?: DiscordAnnounceActions;
    onContinue?: () => void;
    onBack?: () => void;
  }

  const {
    row,
    reviewing = false,
    channels = [],
    channelsState = "ready",
    workspaceName = "Acme",
    response = "sent",
    seed,
    actions,
    onContinue = () => undefined,
    onBack = () => undefined,
  }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });

  const channelsView = () => {
    if (channelsState === "loading") return { current: [], details: UNKNOWN };
    if (channelsState === "error") return { current: [], details: ERRORED };

    return { current: channels, details: COMPLETE };
  };

  setQueryClientContext(queryClient);
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext("onboardingFlow", {
    canAdvance: true,
    fromSettings: false,
    continue: () => Promise.resolve(),
    skip: () => Promise.resolve(),
    back: () => undefined,
  });
  setStoryZero((queryName) => {
    if (queryName === "chatImports.discordChannelsForAnnounce") return channelsView();
    if (queryName === "orgs.current")
      return { current: { name: workspaceName }, details: COMPLETE };

    return { current: undefined, details: COMPLETE };
  });
  untrack(() => seed?.(queryClient));

  const announce = createMutation(
    () => ({
      mutationKey: DISCORD_ANNOUNCE_MUTATION_KEY,
      mutationFn: (options: AnnounceDiscordOptions) => respondTo(response, options),
    }),
    () => queryClient,
  );
  const skipAnnouncement = createMutation(
    () => ({
      mutationKey: DISCORD_SKIP_ANNOUNCEMENT_MUTATION_KEY,
      mutationFn: (importId: string) => paced().then(() => ({ importId })),
    }),
    () => queryClient,
  );

  const scripted: DiscordAnnounceActions = {
    announceDiscord: (options) => announce.mutate(options),
    skipDiscordAnnouncement: (importId) => skipAnnouncement.mutate(importId),
  };
</script>

<div class="w-full max-w-xl bg-background p-4 text-foreground">
  <DiscordAnnouncePanel {row} actions={actions ?? scripted} {reviewing} {onContinue} {onBack} />
</div>
