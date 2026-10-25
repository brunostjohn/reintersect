<script module lang="ts">
  const META =
    "flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-[1.4] text-muted-foreground";

  const STACK = "grid [&>*]:[grid-area:1/1]";
</script>

<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { GITHUB_MOMENT } from "./content";
  import MomentMessage from "./MomentMessage.svelte";
  import "./moments.css";

  const { conversation, phases, message, pullRequest } = GITHUB_MOMENT;
</script>

<div class="mx-auto flex h-full w-full max-w-[44rem] flex-col justify-center pb-1">
  <MomentMessage author={{ kind: "reintersect" }} time={message.time} {conversation} {phases}>
    <p class="leading-[1.5]">{message.text}</p>

    <div
      class="@container relative my-3 block w-full min-w-0 overflow-hidden rounded-xl border border-[color:var(--thread-edge,hsl(var(--border)/0.7))] bg-[var(--thread-surface,hsl(var(--background)))]"
      data-type="referenceBlock"
      data-provider="github"
    >
      <div class="px-4 pb-4 pt-3.5">
        <div class="flex items-start gap-2">
          <div class="min-w-0 flex-1">
            <span class="line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground">
              {pullRequest.title}
            </span>
            <div
              class="mt-1 flex min-w-0 items-center gap-1.5 text-[12.5px] leading-[1.4] text-muted-foreground"
            >
              <span class={[STACK, "size-4 shrink-0 place-items-center"]}>
                <span class="inline-flex" data-int-before>
                  <Icon id="git-pull-request" size={14} class="size-3.5 text-muted-foreground" />
                </span>
                <span class="inline-flex" data-int-pop>
                  <Icon
                    id="git-merge"
                    size={14}
                    class="size-3.5 text-purple-700 dark:text-[#a371f7]"
                  />
                </span>
              </span>
              <span class="min-w-0 truncate">{pullRequest.source}</span>
              <span aria-hidden="true">·</span>
              <span class="flex shrink-0 items-baseline gap-1.5">
                <span>{pullRequest.kind}</span>
              </span>
            </div>
          </div>
        </div>

        <div class="mt-2.5 min-w-0">
          <div class="flex min-w-0 flex-col gap-2">
            <p class="{META} flex-nowrap">
              <Icon id="git-branch" size={14} class="size-3.5 shrink-0" />
              <span class="min-w-0 truncate font-mono text-[12px]">{pullRequest.branch}</span>
            </p>
            <p class={META}>
              <span class="inline-flex gap-1 tabular-nums">
                <span class="text-green-700 dark:text-[#3fb950]">+{pullRequest.added}</span>
                <span class="text-red-700 dark:text-[#f85149]">−{pullRequest.removed}</span>
              </span>
              <span class="tabular-nums">{pullRequest.files}</span>
            </p>
          </div>
        </div>

        <div class="mt-2.5">
          <p class="flex min-w-0 items-center gap-2 text-[13px] leading-[1.4] text-foreground/85">
            <span class={[STACK, "size-1.5 shrink-0"]}>
              <span class="size-1.5 rounded-full bg-muted-foreground" data-int-before></span>
              <span
                class="size-1.5 rounded-full bg-green-700 dark:bg-[#3fb950]"
                data-int-after
              ></span>
            </span>
            <span class={[STACK, "min-w-0 justify-items-start"]}>
              <span class="min-w-0 truncate" data-int-before>{pullRequest.stateBefore}</span>
              <span class="min-w-0 truncate" data-int-after>{pullRequest.stateAfter}</span>
            </span>
          </p>
        </div>
      </div>
    </div>
  </MomentMessage>
</div>
