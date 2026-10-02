<script module lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import type { CodingToolPart, CommitOutput } from "./codingActivity";
  import type { ChainPart } from "./types";
  import { Tooltip } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChainItemDetailPlayground from "./ChainItemDetailPlayground.svelte";
  import CodingToolActivity from "./CodingToolActivity.svelte";
  import CommitCard from "./CommitCard.svelte";
  import { previewOf } from "./chainPreviewFixtures";
  import { getCodingToolPart } from "./codingActivity";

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

  const COMMIT_PART = {
    type: "tool-CommitChanges",
    state: "output-available",
    toolCallId: "commit-story",
    output: MEMBER.commit,
  } satisfies CodingToolPart;

  const previewPart = (part: CodingToolPart) =>
    getCodingToolPart(previewOf(part as unknown as ChainPart)) ?? part;

  const MANY_FILES: CommitOutput["files"] = Array.from({ length: 18 }, (_, index) => ({
    path: `apps/dashboard/src/lib/components/agents/parts/step-${index + 1}.svelte`,
    status: index % 3 === 0 ? "created" : "modified",
    additions: 4 + index,
    deletions: index % 2,
    binary: false,
  }));

  const CUT_COMMIT_PART = {
    ...COMMIT_PART,
    toolCallId: "commit-story-many",
    output: {
      ...MEMBER.commit,
      message: "refactor(dashboard): split the chain step primitives",
      filesChanged: MANY_FILES.length,
      files: MANY_FILES,
    },
  } satisfies CodingToolPart;

  const COMMIT_PREVIEW = previewPart(COMMIT_PART);

  const CUT_COMMIT_PREVIEW = previewPart(CUT_COMMIT_PART);

  const CUT_COMMIT_DETAIL = CUT_COMMIT_PART as unknown as TranscriptPart;
</script>

{#snippet card(entry: CommitFixture)}
  <section class="mb-8">
    <h2 class="text-foreground text-xs font-medium tracking-wide uppercase">{entry.label}</h2>
    <p class="text-muted-foreground mt-1 mb-2 text-xs leading-5">{entry.note}</p>
    <CommitCard commit={entry.commit} />
  </section>
{/snippet}

<Story name="Identities">
  <Tooltip.Provider>
    <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
      <div class="mx-auto max-w-2xl">
        <h1 class="text-foreground mb-6 text-base font-medium">Commit card</h1>
        {@render card(MEMBER)}
        {@render card(WORKSPACE_PICTURE)}
        {@render card(INITIAL)}
      </div>
    </main>
  </Tooltip.Provider>
</Story>

{#snippet scoped(
  part: CodingToolPart,
  detail: "loading" | "error" | TranscriptPart,
  note: string,
)}
  <Tooltip.Provider>
    <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
      <div class="mx-auto max-w-2xl">
        <h1 class="text-foreground mb-2 text-base font-medium">Commit card from a preview</h1>
        <p class="text-muted-foreground mb-6 text-xs leading-5">{note}</p>
        <ChainItemDetailPlayground {detail}>
          <CodingToolActivity {part} partIndex={0} isLast shimmer={false} />
        </ChainItemDetailPlayground>
      </div>
    </main>
  </Tooltip.Provider>
{/snippet}

<Story name="Preview">
  {@render scoped(
    COMMIT_PREVIEW,
    "loading",
    "The preview carries the author, line counts and the changed files, so the card opens straight away and never asks for its detail.",
  )}
</Story>

<Story name="Preview, file list cut">
  {@render scoped(
    CUT_COMMIT_PREVIEW,
    "loading",
    "The preview keeps the first 12 of 18 files. Open the file list and choose Show all files: the button stays busy while the rest loads, and the card never closes.",
  )}
</Story>

<Story name="Preview, all files loaded">
  {@render scoped(
    CUT_COMMIT_PREVIEW,
    CUT_COMMIT_DETAIL,
    "Choose Show all files in the file list: the remaining six files join the list in place, and the note goes away.",
  )}
</Story>

<Story name="Preview, files failed to load">
  {@render scoped(
    CUT_COMMIT_PREVIEW,
    "error",
    "Choose Show all files in the file list: the card keeps its 12 files, and a line under the step says the details couldn't load, with Try again.",
  )}
</Story>
