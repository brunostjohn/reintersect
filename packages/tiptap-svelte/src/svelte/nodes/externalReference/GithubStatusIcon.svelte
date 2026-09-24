<script lang="ts">
  import type { GithubReferenceDetails, GithubReferenceTarget } from "@reintersect/effect/schema";
  import Book from "@lucide/svelte/icons/book";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import CircleDashed from "@lucide/svelte/icons/circle-dashed";
  import CircleDot from "@lucide/svelte/icons/circle-dot";
  import CircleSlash from "@lucide/svelte/icons/circle-slash";
  import CircleX from "@lucide/svelte/icons/circle-x";
  import FileCode from "@lucide/svelte/icons/file-code";
  import GitMerge from "@lucide/svelte/icons/git-merge";
  import GitPullRequest from "@lucide/svelte/icons/git-pull-request";
  import GitPullRequestClosed from "@lucide/svelte/icons/git-pull-request-closed";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Workflow from "@lucide/svelte/icons/workflow";
  import { githubActionState, githubReferenceState } from "./GithubPresentation";

  interface Props {
    kind: GithubReferenceTarget["kind"];
    details?: GithubReferenceDetails;
    status?: string | null;
    conclusion?: string | null;
    state?: string;
  }

  const { kind, details, status = null, conclusion = null, state: given }: Props = $props();

  const ISSUE_PRESENTATIONS: Record<string, { icon: typeof CircleDot; color: string }> = {
    Open: { icon: CircleDot, color: "text-green-700 dark:text-[#3fb950]" },
    Closed: { icon: CircleCheck, color: "text-purple-700 dark:text-[#a371f7]" },
    "Not planned": { icon: CircleSlash, color: "text-muted-foreground" },
    Duplicate: { icon: CircleSlash, color: "text-muted-foreground" },
  };
  const state = $derived(
    given ?? (details ? githubReferenceState(details) : githubActionState(status, conclusion)),
  );
  const presentation = $derived.by(() => {
    if (kind === "repository") return { icon: Book, color: "text-muted-foreground" };
    if (kind === "workflow") return { icon: Workflow, color: "text-muted-foreground" };
    if (kind === "file") return { icon: FileCode, color: "text-muted-foreground" };
    if (kind === "issue")
      return ISSUE_PRESENTATIONS[state] ?? { icon: CircleDot, color: "text-muted-foreground" };
    if (state === "Merged") return { icon: GitMerge, color: "text-purple-700 dark:text-[#a371f7]" };
    if (state === "Closed")
      return { icon: GitPullRequestClosed, color: "text-red-700 dark:text-[#f85149]" };
    if (kind === "pull_request")
      return {
        icon: GitPullRequest,
        color: state === "Open" ? "text-green-700 dark:text-[#3fb950]" : "text-muted-foreground",
      };
    if (state === "Running")
      return {
        icon: LoaderCircle,
        color: "text-yellow-700 dark:text-[#d29922] motion-safe:animate-spin",
      };
    if (["queued", "waiting", "pending", "requested"].includes(state))
      return { icon: CircleDashed, color: "text-yellow-700 dark:text-[#d29922]" };
    if (state === "Success")
      return { icon: CircleCheck, color: "text-green-700 dark:text-[#3fb950]" };
    if (state === "Failed") return { icon: CircleX, color: "text-red-700 dark:text-[#f85149]" };

    return { icon: CircleDashed, color: "text-muted-foreground" };
  });
  const Icon = $derived(presentation.icon);
</script>

<Icon class="size-3.5 shrink-0 {presentation.color}" aria-hidden="true" />
