<script module lang="ts">
  export type CircleMuteStoryStatus = "ready" | "loading" | "muted";
</script>

<script lang="ts">
  import type { NotificationMuteChoice } from "@reintersect/zero/mutations";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { formatWhen } from "$lib/components/time/whenTime";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { STORY_COMPLETE, STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { useCircleNotificationMute } from "$lib/hooks";
  import TeamNotificationSettings from "./TeamNotificationSettings.svelte";

  interface MuteRequest {
    readonly mutator: { readonly mutatorName: string };
    readonly args: NotificationMuteChoice;
  }

  interface Props {
    status?: CircleMuteStoryStatus;
    theme?: StoryTheme;
  }

  const { status = "ready", theme = "dark" }: Props = $props();

  const MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const TEAM_SLUG = "design-systems";
  const HOUR_MS = 60 * 60 * 1000;
  const SETTLED = Promise.resolve({ type: "success" as const });

  const openedAt = Date.now();
  const members = {
    ready: { notificationsMutedAt: null, notificationsMutedUntil: null },
    loading: undefined,
    muted: {
      notificationsMutedAt: openedAt - HOUR_MS,
      notificationsMutedUntil: openedAt + 50 * HOUR_MS,
    },
  };

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  let picked = $state("Nothing picked yet");

  const describeChoice = (choice: NotificationMuteChoice) =>
    choice.preset === "custom"
      ? `Typed: ${formatWhen(choice.until, Date.now())}`
      : `Preset: ${choice.preset ?? "unmute"}`;

  setContext(MUTATION_REPORTER_KEY, () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: {},
    destroyView: () => undefined,
    materialize: () => ({
      current: [],
      details: STORY_COMPLETE,
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
    mutate: ({ mutator, args }: MuteRequest) => {
      if (mutator.mutatorName === "teamMember.setNotificationMute") picked = describeChoice(args);

      return { client: SETTLED, server: SETTLED };
    },
    mutateRaw: () => ({ client: SETTLED, server: SETTLED }),
  });

  const circleMute = useCircleNotificationMute(() => ({
    member: members[status],
    teamSlug: TEAM_SLUG,
  }));
</script>

<QueryClientProvider client={queryClient}>
  <PrimitiveStoryFrame {theme} width="column">
    <div class="flex flex-col gap-3 px-4 py-16" data-circle-mute-story="">
      <div
        class="flex h-12 items-center justify-between gap-3 rounded-md border border-border/70 bg-background px-3"
      >
        <span class="truncate text-sm font-medium">Design systems</span>
        <TeamNotificationSettings
          teamId="team-story"
          teamSlug={TEAM_SLUG}
          {circleMute}
          notificationMode="relevant"
        />
      </div>
      <p class="text-xs text-muted-foreground" data-circle-mute-picked="">{picked}</p>
    </div>
  </PrimitiveStoryFrame>
</QueryClientProvider>
