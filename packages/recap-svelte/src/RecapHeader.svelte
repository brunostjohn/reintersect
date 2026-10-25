<script lang="ts">
  import type { Snippet } from "svelte";
  import type { RecapCall, RecapCallNoun, RecapWorkspace } from "./types";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import WorkspaceAvatar from "@reintersect/ui/components/WorkspaceAvatar";
  import RecapAvatar from "./RecapAvatar.svelte";
  import { joinedPeople } from "./recapModel";
  import { RecapMounted } from "./recapMounted.svelte";
  import { formatRecapLength, formatRecapStart } from "./recapTime";

  const AVATAR_LIMIT = 5;

  interface Props {
    call: RecapCall;
    heading?: string;
    workspace?: RecapWorkspace;
    noun?: RecapCallNoun;
    trail?: boolean;
    actions?: Snippet;
    links?: Snippet;
    reason?: Snippet;
  }

  const {
    call,
    heading,
    workspace,
    noun = "call",
    trail = true,
    actions,
    links,
    reason,
  }: Props = $props();

  const mounted = new RecapMounted();

  const people = $derived(joinedPeople(call.people));
  const when = $derived(
    [
      call.startedAt === null ? null : formatRecapStart(call.startedAt, mounted.current),
      call.durationSeconds === null ? null : formatRecapLength(call.durationSeconds),
    ]
      .filter((fact) => fact !== null)
      .join(" · "),
  );
  const peopleLabel = $derived.by(() => {
    const names = people.map(({ name }) => name.split(" ")[0] ?? name);
    const [first = "", second = ""] = names;

    if (names.length <= 1) return first;
    if (names.length === 2) return m.calls_recap_header_people_two({ first, second });

    return m.calls_recap_header_people_many({ first, second, count: names.length - 2 });
  });
</script>

<header class="flex flex-col gap-4 border-b border-border/70 pb-6">
  <div class="flex items-start gap-3">
    <h1
      class="min-w-0 flex-1 text-2xl font-semibold tracking-tight [text-wrap:balance] sm:text-3xl"
    >
      {heading ?? call.title}
    </h1>
    {#if actions}
      <div class="mt-1 flex shrink-0 items-center gap-1.5 sm:mt-1.5">
        {@render actions()}
      </div>
    {/if}
  </div>

  <div
    class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] leading-6 text-muted-foreground"
  >
    {@render reason?.()}
    {#if trail && workspace}
      <p class="flex min-w-0 items-center gap-2">
        <span class="flex shrink-0 items-center [&>*]:size-6 [&>*]:rounded-md [&>span]:text-[10px]">
          <WorkspaceAvatar
            id={workspace.name}
            name={workspace.name}
            src={workspace.logo ?? undefined}
            srcset={workspace.logoSrcset}
          />
        </span>
        <span class="min-w-0 truncate">{workspace.name}</span>
      </p>
    {/if}
    {#if when !== ""}
      <p class="tabular-nums">{when}</p>
    {/if}
    {#if people.length > 0}
      <div class="flex min-w-0 items-center gap-2">
        <div class="flex shrink-0 items-center" aria-hidden="true">
          {#each people.slice(0, AVATAR_LIMIT) as person, index (person.id)}
            <RecapAvatar
              id={person.memberId ?? person.id}
              name={person.name}
              imageUrl={person.image}
              srcset={person.imageSrcset}
              sizes="24px"
              class="size-6 ring-2 ring-background {index === 0 ? '' : '-ml-1.5'}"
            />
          {/each}
        </div>
        <span class="truncate">{peopleLabel}</span>
        <span class="sr-only">{people.map(({ name }) => name).join(", ")}</span>
      </div>
    {/if}
  </div>

  {#if links}
    <div class="-mt-1 @[36rem]/recap:hidden">
      {@render links()}
    </div>
  {/if}

  {#if call.degraded}
    <p class="flex items-start gap-2 text-[13px] leading-5 text-muted-foreground">
      <span class="flex h-[1lh] shrink-0 items-center" aria-hidden="true">
        <TriangleAlert class="size-3.5" />
      </span>
      <span>
        {call.degradedGapMinutes === null
          ? m.calls_recap_header_not_transcribed({ noun })
          : m.calls_recap_header_untranscribed_minutes({ count: call.degradedGapMinutes })}
      </span>
    </p>
  {/if}
</header>
