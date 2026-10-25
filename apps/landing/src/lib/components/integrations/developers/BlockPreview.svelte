<script lang="ts">
  import FragmentRow from "$lib/components/after/bento/FragmentRow.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";
  import { PEOPLE } from "$lib/story/fixtures";
  import { TASK, TASK_MESSAGE } from "./content";

  const CHIP =
    "col-start-1 row-start-1 inline-flex min-h-5 max-w-full items-center gap-1 justify-self-end rounded-[10px] px-2 py-0.5 align-middle text-xs font-medium leading-4";
</script>

<div class="dev-preview">
  <ReplicaRoot compact={false}>
    <div class="dev-chat">
      <div data-dev-message>
        <FragmentRow name={PEOPLE.leo.name} message={TASK_MESSAGE}>
          {#snippet avatar()}
            <Avatar person={PEOPLE.leo} size={32} />
          {/snippet}
        </FragmentRow>
      </div>

      <div class="dev-block-slot">
        <article
          class="@container block w-full min-w-0 whitespace-normal rounded-xl border border-[color:var(--thread-edge,hsl(var(--border)/0.7))] bg-[var(--thread-surface,hsl(var(--background)))] text-sm leading-[21px] text-foreground"
          data-dev-block
        >
          <div
            class="flex min-w-0 flex-col px-4 pb-4 pt-3.5 [&>:not([data-space])+:not([data-space])]:mt-3"
          >
            <div class="relative flex min-w-0 items-start gap-2">
              <p class="m-0 min-w-0 flex-1 text-base font-semibold leading-[22px] text-foreground">
                {TASK.title}
              </p>
              <div class="grid shrink-0 pt-0.5 text-[13px] leading-[18px]" data-dev-status>
                <span class={[CHIP, "bg-info/10 text-tone-info"]} data-dev-before>
                  <span class="dev-spin inline-flex"
                    ><Icon id="loader-circle" class="size-3" /></span
                  >
                  {TASK.before.label}
                </span>
                <span class={[CHIP, "bg-success/10 text-tone-success"]} data-dev-after>
                  <Icon id="circle-check" class="size-3" />
                  {TASK.after.label}
                </span>
              </div>
            </div>

            <dl
              class="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-2 p-0 @[240px]:grid-cols-[fit-content(35%)_minmax(0,1fr)]"
            >
              {#each TASK.facts as fact (fact.id)}
                <div class="col-span-full grid grid-cols-subgrid gap-y-0.5 @[240px]:gap-y-0">
                  <dt class="min-w-0 text-[13px] font-normal leading-[18px] text-tone-neutral">
                    {fact.label}
                  </dt>
                  <dd
                    class="m-0 min-w-0 break-words text-sm font-normal leading-[21px] text-foreground"
                  >
                    {fact.value}
                  </dd>
                </div>
              {/each}
            </dl>

            <div class="flex min-w-0">
              <span
                class="grid min-h-8 shrink-0 select-none items-center rounded-md bg-primary px-3 py-1 text-[13px] font-medium leading-[1.3] text-primary-foreground"
                data-dev-press
              >
                <span class="col-start-1 row-start-1 text-center" data-dev-before>
                  {TASK.before.action}
                </span>
                <span class="col-start-1 row-start-1 text-center" data-dev-after>
                  {TASK.after.action}
                </span>
              </span>
            </div>
          </div>

          <div
            class="flex min-w-0 items-start gap-1.5 border-t border-[color:var(--thread-rule,hsl(var(--border)/0.7))] px-4 py-2.5 text-[13px] leading-[18px] text-tone-neutral"
          >
            <span class="flex h-[18px] shrink-0 items-center">
              <span
                class="flex size-4 items-center justify-center rounded-[4px] bg-muted text-muted-foreground"
              >
                <Icon id="blocks" class="size-3" />
              </span>
            </span>
            <span class="min-w-0 truncate">{TASK.attribution}</span>
          </div>
        </article>
      </div>
    </div>
  </ReplicaRoot>
</div>
