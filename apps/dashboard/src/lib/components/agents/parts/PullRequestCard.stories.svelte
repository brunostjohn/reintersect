<script module lang="ts">
  import type { PullRequestOutput, PullRequestStatusOutput } from "./codingActivity";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PullRequestCard from "./PullRequestCard.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Pull request card",
    parameters: { layout: "fullscreen" },
  });

  interface PullRequestFixture {
    label: string;
    note: string;
    pullRequest?: PullRequestOutput;
    status?: PullRequestStatusOutput;
  }

  const APP_AVATAR = "https://avatars.githubusercontent.com/in/15368?v=4";

  const pullRequest = (author?: PullRequestOutput["author"]): PullRequestOutput => ({
    repository: "reintersect/reintersect",
    number: 1427,
    title: "Rework the agents cat easter egg",
    url: "https://github.com/reintersect/reintersect/pull/1427",
    draft: true,
    branch: "reintersect/agents-cat-easter-egg",
    author,
    status: "created",
  });

  const APP: PullRequestFixture = {
    label: "Draft opened by the Reintersect app",
    note: "GitHub reports the app as the author, so the card carries its picture and name.",
    pullRequest: pullRequest({
      login: "reintersect[bot]",
      name: "Reintersect",
      avatarUrl: APP_AVATAR,
    }),
  };

  const PERSON: PullRequestFixture = {
    label: "Checked pull request opened by a person",
    note: "CheckPullRequest can read someone else's pull request, and the avatar says whose it is.",
    status: {
      repository: "reintersect/reintersect",
      number: 1399,
      title: "Add live command streaming",
      url: "https://github.com/reintersect/reintersect/pull/1399",
      state: "open",
      draft: false,
      branch: "reintersect/add-live-command-streaming",
      author: {
        login: "octocat",
        name: "octocat",
        avatarUrl: "https://avatars.githubusercontent.com/u/583231?v=4",
      },
      localHeadPublished: false,
      ownPullRequest: false,
      checks: { available: true, total: 4, success: 3, failure: 1, pending: 0, failing: [] },
      reviews: { approved: 1, changesRequested: 0, commented: 0, latest: [] },
      reviewComments: { count: 0, truncated: false },
    },
  };

  const INITIAL: PullRequestFixture = {
    label: "Pull request opened before avatars shipped",
    note: "Older parts carry no author, so the title keeps the whole row.",
    pullRequest: pullRequest(),
  };
</script>

{#snippet card(entry: PullRequestFixture)}
  <section class="mb-8">
    <h2 class="text-foreground text-xs font-medium tracking-wide uppercase">{entry.label}</h2>
    <p class="text-muted-foreground mt-1 mb-2 text-xs leading-5">{entry.note}</p>
    <PullRequestCard pullRequest={entry.pullRequest} status={entry.status} />
  </section>
{/snippet}

<Story name="Identities">
  <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
    <div class="mx-auto max-w-2xl">
      <h1 class="text-foreground mb-6 text-base font-medium">Pull request card</h1>
      {@render card(APP)}
      {@render card(PERSON)}
      {@render card(INITIAL)}
    </div>
  </main>
</Story>
