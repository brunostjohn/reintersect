<script lang="ts">
  import type { ActivityCallPerson, ActivityCallPersonState } from "./activityCallPeople";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import CircleHelp from "@lucide/svelte/icons/circle-help";
  import CircleX from "@lucide/svelte/icons/circle-x";
  import Mail from "@lucide/svelte/icons/mail";
  import { m } from "@reintersect/copy/messages";
  import { FacehashAvatar, relativeAge, Tooltip } from "@reintersect/ui";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    label: string;
    people: ReadonlyArray<ActivityCallPerson>;
  }

  const { label, people }: Props = $props();

  const headingId = $props.id();

  const RSVP = {
    going: { icon: CircleCheck, label: m.activity_call_person_going, tone: "text-tone-success" },
    maybe: { icon: CircleHelp, label: m.activity_call_person_maybe, tone: "text-muted-foreground" },
    declined: {
      icon: CircleX,
      label: m.activity_call_person_declined,
      tone: "text-muted-foreground",
    },
  } as const;

  const now = Date.now();

  const rsvpOf = (state: ActivityCallPersonState) =>
    state === "going" || state === "maybe" || state === "declined" ? RSVP[state] : null;
</script>

<section aria-labelledby={headingId} class="flex flex-col gap-2" data-cta-people="">
  <h3 id={headingId} class="text-sm font-medium leading-5 text-muted-foreground">{label}</h3>
  <ul class="flex flex-col gap-1">
    {#each people as person (person.id)}
      {@const rsvp = rsvpOf(person.state)}
      <li class="flex min-w-0 items-center gap-3 py-1" data-cta-person={person.state}>
        {#if person.email}
          <span
            class="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
            aria-hidden="true"
          >
            <Mail class="size-4" />
          </span>
        {:else}
          <FacehashAvatar
            id={person.memberId ?? person.id}
            name={person.name}
            imageUrl={wrapApollo(person.image)}
            srcset={buildAvatarSrcset(person)}
            sizes="32px"
            class="size-8 shrink-0"
          />
        {/if}
        <span class="min-w-0 flex-1 truncate text-sm leading-5 text-foreground">{person.name}</span>
        {#if rsvp}
          <Tooltip.Root>
            <Tooltip.Trigger>
              {#snippet child({ props })}
                <span
                  {...props}
                  role="img"
                  aria-label={rsvp.label()}
                  class="flex size-6 shrink-0 items-center justify-center {rsvp.tone}"
                >
                  <rsvp.icon class="size-4" aria-hidden="true" />
                </span>
              {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Content>
              {rsvp.label()}
              {#if person.rsvpAt}
                <span class="text-muted-foreground">
                  · {relativeAge(person.rsvpAt, now, "narrow")}</span
                >
              {/if}
            </Tooltip.Content>
          </Tooltip.Root>
        {/if}
      </li>
    {/each}
  </ul>
</section>
