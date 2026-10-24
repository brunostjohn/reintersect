<script module lang="ts">
  const AGREED_ON = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

  const NAMES = new Intl.ListFormat("en-US", { style: "long", type: "conjunction" });
</script>

<script lang="ts">
  import type { PublicChatCardWire } from "./statusText";
  import Handshake from "@lucide/svelte/icons/handshake";
  import ViewerDecision from "@reintersect/connect-svelte/components/ViewerDecision";
  import { useViewerContent } from "@reintersect/connect-svelte/content";
  import { m } from "@reintersect/copy/messages";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import PublicFaceLine from "./PublicFaceLine.svelte";
  import { shownWhereStands } from "./statusText";

  interface Props {
    card: PublicChatCardWire;
    detailed: boolean;
  }

  const { card, detailed }: Props = $props();

  const viewer = useViewerContent();

  const { agreed, decision } = $derived(card);
  const questions = $derived(detailed ? card.openQuestions : []);
  const people = $derived(detailed ? card.people : []);
  const empty = $derived(
    detailed && agreed === null && decision === null && shownWhereStands(card) === null,
  );
</script>

{#snippet label(text: string)}
  <h2 class="text-[11px] font-medium uppercase leading-4 tracking-wider text-muted-foreground">
    {text}
  </h2>
{/snippet}

{#if agreed !== null}
  <section class="flex min-w-0 flex-col gap-2" data-testid="public-conversation-agreed">
    <div class="flex items-center gap-2">
      <Handshake
        class="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
        aria-hidden="true"
      />
      {@render label(m.public_links_viewer_agreed_label())}
      <time class="ml-auto shrink-0 text-xs text-muted-foreground" datetime={agreed.at}>
        {AGREED_ON.format(Date.parse(agreed.at))}
      </time>
    </div>
    <p
      class={[
        "max-w-prose text-pretty font-medium tracking-tight",
        detailed ? "text-xl leading-snug sm:text-2xl" : "text-lg leading-snug",
      ]}
    >
      {agreed.statement}
    </p>
    {#if agreed.by.length > 0}
      <p class="flex min-w-0 items-center gap-2 text-[13px] leading-5 text-muted-foreground">
        <PublicFaceLine people={agreed.by} />
        <span class="min-w-0 truncate">
          {m.public_links_viewer_agreed_by({
            names: NAMES.format(agreed.by.map(({ name }) => name)),
          })}
        </span>
      </p>
    {/if}
  </section>
{/if}

{#if decision !== null}
  <ViewerDecision {decision} variant="card" />
{/if}

{#if questions.length > 0}
  <section class="flex min-w-0 flex-col gap-3" data-testid="public-conversation-questions">
    {@render label(m.public_links_viewer_questions_label())}
    <ul class="flex flex-col gap-3">
      {#each questions as question (question.messageId)}
        <li class="flex min-w-0 flex-col gap-1">
          <p class="max-w-prose text-pretty text-sm leading-6">{question.text}</p>
          <p class="flex items-center gap-1.5 text-[13px] leading-5 text-muted-foreground">
            <FacehashAvatar
              id={question.askedBy.id}
              name={question.askedBy.name}
              imageUrl={viewer?.resolveUrl(question.askedBy.avatarUrl) ?? question.askedBy.avatarUrl}
              sizes="16px"
              class="size-4 shrink-0"
            />
            {m.public_links_viewer_question_by({ name: question.askedBy.name })}
          </p>
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if people.length > 0}
  <section class="flex min-w-0 flex-col gap-3" data-testid="public-conversation-people">
    {@render label(m.public_links_viewer_people_label())}
    <ul class="flex flex-wrap gap-x-4 gap-y-2">
      {#each people as person (person.id)}
        <li class="flex min-w-0 items-center gap-1.5 text-sm">
          <FacehashAvatar
            id={person.id}
            name={person.name}
            imageUrl={viewer?.resolveUrl(person.avatarUrl) ?? person.avatarUrl}
            sizes="20px"
            class="size-5 shrink-0"
          />
          <span class="min-w-0 truncate">{person.name}</span>
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if empty}
  <p class="text-sm text-muted-foreground" data-testid="public-conversation-no-outcome">
    {m.public_links_viewer_no_outcome()}
  </p>
{/if}
