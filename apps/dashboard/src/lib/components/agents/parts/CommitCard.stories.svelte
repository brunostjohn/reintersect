<script module lang="ts">
  import type { CommitOutput } from "./codingActivity";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CommitCard from "./CommitCard.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Commit card",
    parameters: { layout: "fullscreen" },
  });

  interface CommitFixture {
    label: string;
    note: string;
    commit: CommitOutput;
  }

  const MINUTE_MS = 60_000;

  const files: CommitOutput["files"] = [
    {
      path: "apps/dashboard/src/lib/components/agents/parts/CommitCard.svelte",
      status: "modified",
      additions: 62,
      deletions: 4,
      binary: false,
    },
    {
      path: "apps/dashboard/src/lib/components/agents/parts/CodingAuthorAvatar.svelte",
      status: "created",
      additions: 36,
      deletions: 0,
      binary: false,
    },
  ];

  const commit = (author: CommitOutput["author"]): CommitOutput => ({
    repository: "reintersect/reintersect",
    sha: "6d7e1490f2a1c0b7d4e8a9f3b2c1d0e9f8a7b6c5",
    message: "feat(dashboard): rework agents cat easter egg",
    filesChanged: 5,
    additions: 98,
    deletions: 4,
    author,
    committedAt: new Date(Date.now() - 4 * MINUTE_MS).toISOString(),
    files,
    filesTruncated: false,
  });

  const MEMBER: CommitFixture = {
    label: "Member with a GitHub connection",
    note: "The avatar comes from the connected account, so the commit reads as that person's work.",
    commit: commit({
      name: "brunostjohn",
      email: "1+brunostjohn@users.noreply.github.com",
      login: "brunostjohn",
      avatarUrl: "https://avatars.githubusercontent.com/u/9919?v=4",
    }),
  };

  const WORKSPACE_PICTURE: CommitFixture = {
    label: "Member without a GitHub connection",
    note: "Git attributes the account name and email, so the card falls back to the Reintersect picture.",
    commit: commit({
      name: "Ada Lovelace",
      email: "ada@example.com",
      avatarUrl: "https://avatars.githubusercontent.com/u/583231?v=4",
    }),
  };

  const INITIAL: CommitFixture = {
    label: "Commit made before avatars shipped",
    note: "Older parts carry only a name, so the muted initial stays.",
    commit: commit({ name: "Ada Lovelace", email: "ada@example.com" }),
  };
</script>

{#snippet card(entry: CommitFixture)}
  <section class="mb-8">
    <h2 class="text-foreground text-xs font-medium tracking-wide uppercase">{entry.label}</h2>
    <p class="text-muted-foreground mt-1 mb-2 text-xs leading-5">{entry.note}</p>
    <CommitCard commit={entry.commit} />
  </section>
{/snippet}

<Story name="Identities">
  <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
    <div class="mx-auto max-w-2xl">
      <h1 class="text-foreground mb-6 text-base font-medium">Commit card</h1>
      {@render card(MEMBER)}
      {@render card(WORKSPACE_PICTURE)}
      {@render card(INITIAL)}
    </div>
  </main>
</Story>
