<script lang="ts">
  import type { PassportVoice, ScenePerson } from "#types.ts";
  import { m } from "@reintersect/copy/messages";
  import { FacehashAvatar } from "@reintersect/ui";
  import { riseAt } from "./numeral";
  import { PERSON_LAND_MS, personAppearMs } from "./timing";

  interface Props {
    people: readonly ScenePerson[];
    elapsedMs: number;
    reducedMotion: boolean;
    voice: PassportVoice;
  }

  const { people, elapsedMs, reducedMotion, voice }: Props = $props();

  const META_STATS = 2;

  const metaOf = (person: ScenePerson) =>
    [
      {
        key: "conversations",
        count: person.sharedConversations,
        text: m.passport_person_conversations({ count: person.sharedConversations }),
      },
      {
        key: "decisions",
        count: person.sharedDecisions,
        text: m.passport_person_decisions({ count: person.sharedDecisions }),
      },
      {
        key: "calls",
        count: person.sharedCalls,
        text: m.passport_person_calls({ count: person.sharedCalls }),
      },
      {
        key: "messages",
        count: person.directMessages,
        text: m.passport_person_messages({ count: person.directMessages }),
      },
    ]
      .filter((stat) => stat.count > 0)
      .slice(0, META_STATS);

  const rows = $derived(people.map((person) => ({ person, meta: metaOf(person) })));
</script>

<h2
  class="text-balance text-[clamp(26px,2.6cqw,38px)] font-[650] leading-[1.08] tracking-[-0.025em]"
>
  {voice.peopleTitle}
</h2>

<ul class="grid gap-2 @[720px]:gap-3">
  {#each rows as { person, meta }, rank (person.memberId)}
    {@const rise = riseAt({
      atMs: personAppearMs(rank) + PERSON_LAND_MS,
      elapsedMs,
      reducedMotion,
    })}
    <li
      class="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-x-3"
      style:opacity={rise.opacity}
      style:transform="translateY({rise.offsetPx}px)"
    >
      <FacehashAvatar
        id={person.memberId}
        name={person.name}
        imageUrl={person.avatar?.url}
        srcset={person.avatar?.srcset}
        sizes="36px"
        class={person.name.length > 0 ? "row-span-2 size-9" : "size-9"}
      />
      {#if person.name.length > 0}
        <span class="truncate text-[15px] font-semibold leading-[1.25]">{person.name}</span>
      {/if}
      <span
        class="truncate font-[family-name:var(--passport-mono)] text-[11px] font-medium uppercase leading-[1.35] tracking-[0.05em] text-[color:var(--passport-secondary)] tabular-nums"
      >
        {#each meta as stat, statIndex (stat.key)}
          {#if statIndex > 0}
            <span aria-hidden="true"> · </span>
          {/if}
          {stat.text}
        {/each}
      </span>
    </li>
  {/each}
</ul>
