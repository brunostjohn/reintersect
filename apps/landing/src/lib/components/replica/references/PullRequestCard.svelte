<script module lang="ts">
  const META_CLASS =
    "flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-[1.4] text-muted-foreground";
</script>

<script lang="ts">
  import type { StoryPullRequest } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import { CHROME } from "$lib/components/replica/base/chrome";
  import { growRows, revealStyle } from "$lib/components/replica/machine/motion";
  import { TARGETS } from "$lib/components/replica/targets";
  import { PEOPLE, RUN } from "$lib/story/fixtures";

  interface Props {
    pullRequest: StoryPullRequest;
    progress: number;
    class?: string;
  }

  const { pullRequest, progress, class: className }: Props = $props();

  const edits = $derived(RUN.activities.flatMap((activity) => activity.diff ?? []));
  const added = $derived(edits.reduce((total, diff) => total + diff.added, 0));
  const removed = $derived(edits.reduce((total, diff) => total + diff.removed, 0));
  const author = $derived(PEOPLE[pullRequest.author]);
</script>

<div class={["grid", className]} style:grid-template-rows={growRows(progress)}>
  <div class={["min-h-0", progress < 1 && "overflow-hidden"]}>
    <div
      class="@container relative my-3 block w-full min-w-0 overflow-hidden rounded-xl border border-[color:var(--thread-edge,hsl(var(--border)/0.7))] bg-[var(--thread-surface,hsl(var(--background)))]"
      style={revealStyle({ progress, rise: 6, blur: 3 })}
      data-demo={TARGETS.pullRequest}
    >
      <div class="px-4 pb-4 pt-3.5">
        <div class="flex items-start gap-2">
          <div class="min-w-0 flex-1">
            <span
              class="line-clamp-2 rounded-md text-[15px] font-medium leading-[1.3] text-foreground no-underline"
              >{pullRequest.title}</span
            >
            <div
              class="mt-1 flex min-w-0 items-center gap-1.5 text-[12.5px] leading-[1.4] text-muted-foreground"
            >
              <span
                class="flex size-4 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-3.5"
              >
                <Icon
                  id="git-pull-request"
                  size={14}
                  class="size-3.5 shrink-0 text-muted-foreground"
                />
              </span>
              <span class="min-w-0 truncate">GitHub</span>
              <span aria-hidden="true">·</span>
              <span class="flex shrink-0 items-baseline gap-1.5"><span>Pull request</span></span>
            </div>
          </div>
        </div>

        <div class="mt-2.5 min-w-0">
          <div class="flex min-w-0 flex-col gap-2">
            <p class="line-clamp-3 text-[13px] leading-[1.5] text-muted-foreground">
              {pullRequest.description}
            </p>
            <p class="{META_CLASS} flex-nowrap">
              <Icon id="git-branch" size={14} class="size-3.5 shrink-0" />
              <span class="min-w-0 truncate font-mono text-[12px]">
                {pullRequest.baseBranch}
                ← {pullRequest.headBranch}
              </span>
            </p>
            <p class={META_CLASS}>
              <span class="inline-flex gap-1 tabular-nums"
                ><span class="text-[#3fb950]">+{added}</span
                ><span class="text-[#f85149]">−{removed}</span></span
              >
              <span class="tabular-nums"
                >{edits.length} {edits.length === 1 ? "file" : "files"}</span
              >
            </p>
          </div>
        </div>

        <div class="mt-2.5">
          <p class="flex min-w-0 items-center gap-2 text-[13px] leading-[1.4] text-foreground/85">
            <span class="size-1.5 shrink-0 rounded-full bg-[#3fb950]" aria-hidden="true"></span>
            <span class="min-w-0 truncate"><span>{pullRequest.stateLine}</span></span>
          </p>
        </div>
      </div>

      <div
        class="flex min-w-0 items-center gap-1.5 border-t border-[color:var(--thread-rule,hsl(var(--border)/0.7))] px-4 py-2.5 text-[13px] leading-[1.4] text-muted-foreground"
      >
        <Avatar person={author} size={20} />
        <span
          class="-my-[0.25em] min-w-0 truncate py-[0.25em] text-foreground/85 [text-box:trim-both_cap_alphabetic]"
          >{author.name}</span
        >
        <span aria-hidden="true" class="[text-box:trim-both_cap_alphabetic]">·</span>
        <span class="shrink-0 tabular-nums [text-box:trim-both_cap_alphabetic]"
          >{CHROME.justNow}</span
        >
      </div>
    </div>
  </div>
</div>
