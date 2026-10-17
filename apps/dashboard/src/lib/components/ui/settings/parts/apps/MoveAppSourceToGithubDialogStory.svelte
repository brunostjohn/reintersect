<script lang="ts">
  import type { StoryRows } from "./AppsStoryProvider.svelte";
  import type { AppSourceGithubTarget } from "./types";
  import { AppsRPC } from "@reintersect/backend/client";
  import { HostedRepositoryNameTakenError } from "@reintersect/effect/services/hostedRepositoryErrors";
  import { Effect } from "effect";
  import { onDestroy } from "svelte";
  import { installFakeBackend } from "$lib/story/fakeBackend";
  import { Pace } from "$lib/story/fakeBackend/pace.svelte";
  import { rpcRoute } from "$lib/story/fakeBackend/rpcFraming";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import MoveAppSourceToGithubDialog from "./MoveAppSourceToGithubDialog.svelte";
  import { STORY_APP_ID, STORY_SOURCE_REPOSITORY_ID, STORY_STORED_SOURCE_APP } from "./storyApps";

  interface Props {
    githubTarget: StoryRows<AppSourceGithubTarget>;
    outcome?: "moves" | "pending" | "nameTaken";
    memberRole?: "owner" | "admin" | "member";
  }

  const { githubTarget, outcome = "moves", memberRole = "owner" }: Props = $props();

  const pace = new Pace("instant");

  const moveOutcome = () => {
    if (outcome === "pending") return Effect.never;
    if (outcome === "nameTaken") {
      return Effect.fail(
        new HostedRepositoryNameTakenError({
          owner: "acme",
          name: "release-gate",
          message: "acme already has a repository named release-gate",
        }),
      );
    }

    return Effect.succeed({ repositoryId: STORY_SOURCE_REPOSITORY_ID, state: "Moving" as const });
  };

  const uninstall = installFakeBackend({
    pace,
    rpc: { "/rpc/apps": rpcRoute(AppsRPC)({ MoveAppSourceToGithub: moveOutcome }) },
    http: [],
    uploads: { pace, origin: "https://storybook.invalid/uploads", complete: () => undefined },
    openTab: () => undefined,
  });

  onDestroy(() => {
    uninstall();
    pace.clear();
  });
</script>

<AppsStoryProvider app={STORY_STORED_SOURCE_APP} {githubTarget} {memberRole}>
  <MoveAppSourceToGithubDialog
    appId={STORY_APP_ID}
    branch="main"
    onMoved={() => undefined}
    onClose={() => undefined}
  />
</AppsStoryProvider>
