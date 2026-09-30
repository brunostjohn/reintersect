<script lang="ts">
  import type { CallRsvpGroup } from "./callPeople";
  import { m } from "@reintersect/copy/messages";
  import { cn, FacehashAvatar, mergeProps, Tooltip } from "@reintersect/ui";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { createNonPropagatingHandler, wrapApollo } from "$lib/utils";

  const STACK_LIMIT = 3;

  const NAME_LIMIT = 8;

  interface Props {
    groups: readonly CallRsvpGroup[];
    class?: string;
  }

  const { groups, class: className }: Props = $props();

  const stayOnCard = createNonPropagatingHandler(() => undefined);
</script>

<ul
  class={cn("flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5", className)}
  aria-label={m.calls_recap_rsvp_whos_coming()}
>
  {#each groups as group (group.key)}
    {@const faces = group.people.slice(0, STACK_LIMIT)}
    {@const hidden = group.people.length - NAME_LIMIT}
    <li class="flex">
      <Tooltip.Root delayDuration={700}>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <button
              {...mergeProps({ onclick: stayOnCard }, props)}
              type="button"
              data-card-control
              class="relative z-10 flex cursor-default items-center gap-1.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            >
              <span class="-m-px flex shrink-0 items-center" aria-hidden="true">
                {#each faces as person, index (person.id)}
                  <span
                    class:rsvp-face-cut={index < faces.length - 1}
                    class="relative size-5 shrink-0 p-px {index === 0 ? '' : '-ml-2'}"
                  >
                    <FacehashAvatar
                      id={person.memberId ?? person.id}
                      name={person.name}
                      imageUrl={wrapApollo(person.image)}
                      srcset={buildAvatarSrcset(person)}
                      sizes="18px"
                      class={cn(
                        "size-[18px]",
                        group.key === "declined" &&
                          "brightness-110 saturate-50 dark:brightness-[0.6]",
                      )}
                    />
                  </span>
                {/each}
              </span>
              <span
                class={cn(
                  "whitespace-nowrap text-xs tabular-nums",
                  group.key === "going" ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {group.label}
                {group.people.length}
              </span>
              <span class="sr-only">: {group.people.map(({ name }) => name).join(", ")}</span>
            </button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content side="bottom" align="start" class="max-w-60 px-2.5 py-1.5 text-xs">
          <ul class="flex flex-col gap-0.5" aria-hidden="true">
            {#each group.people.slice(0, NAME_LIMIT) as person (person.id)}
              <li class="truncate">{person.name}</li>
            {/each}
            {#if hidden > 0}
              <li class="text-muted-foreground">
                {m.calls_recap_rsvp_more_names({ count: hidden })}
              </li>
            {/if}
          </ul>
        </Tooltip.Content>
      </Tooltip.Root>
    </li>
  {/each}
</ul>

<style>
  .rsvp-face-cut {
    mask-image: radial-gradient(circle at 22px 50%, transparent 10.75px, #000 11.25px);
  }
</style>
