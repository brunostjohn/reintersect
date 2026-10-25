<script module lang="ts">
  const SEGMENT = "-mx-1.5 -my-1 rounded-md px-1.5 py-1 no-underline";

  const LINE_STEP_MS = 300;

  const FACT_DELAY_MS = 380;

  const PANEL_DELAY_MS = 180;
</script>

<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import GranolaGlyph from "$lib/components/integrations/GranolaGlyph.svelte";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import { GRANOLA_MOMENT } from "./content";
  import MomentGlyph from "./MomentGlyph.svelte";
  import "./moments.css";

  const { answer, note, recorded, lines } = GRANOLA_MOMENT;

  const names = note.attendees.map((person) => person.name).join(", ");
</script>

<div class="flex h-full flex-col px-3 pt-3">
  <div
    class="relative z-10 mx-2 shrink-0 rounded-xl border border-card-foreground/15 bg-primary-foreground text-primary shadow-lg"
  >
    <div class="flex min-w-0 flex-col gap-2.5 px-4 pb-3 pt-3.5">
      <div class="flex items-center gap-2 text-xs text-muted-foreground">
        <span class="flex min-w-0 items-center gap-1.5 {SEGMENT}">
          <span class="flex shrink-0 [&>svg]:size-3"><GranolaGlyph class="size-3" /></span>
          <span class="min-w-0 truncate">{note.context}</span>
        </span>
        <span class="ml-auto flex shrink-0 items-center gap-2.5 text-muted-foreground/70">
          <span class="inline-flex items-center gap-1 whitespace-nowrap">
            <MomentGlyph id="calendar-days" class="size-3.5" />{note.date}
          </span>
          <span class="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
            <MomentGlyph id="clock" class="size-3.5" />{note.duration}
          </span>
        </span>
      </div>

      <span class="block {SEGMENT}">
        <span class="line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground">
          {note.title}
        </span>
      </span>

      <div class="max-h-[7.25rem] overflow-hidden text-[13px] leading-[1.5] text-muted-foreground">
        {#each lines as line, index (line.id)}
          <p
            class={["isolate flex min-w-0 items-start gap-1.5", index > 0 && "mt-[3px]"]}
            data-int-glow
            style:--int-delay="{index * LINE_STEP_MS}ms"
          >
            <span
              class="mt-[0.55em] size-[3px] shrink-0 rounded-full bg-current opacity-70"
              aria-hidden="true"
            ></span>
            <span class="min-w-0">{line.note}</span>
          </p>
        {/each}
      </div>

      <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground/80">
        <span class="inline-flex min-w-0 max-w-full items-center gap-2">
          <span class="flex shrink-0 items-center -space-x-1.5">
            {#each note.attendees as person (person.id)}
              <span class="shrink-0 rounded-full ring-2 ring-primary-foreground">
                <Avatar {person} size={20} class="ring-0" />
              </span>
            {/each}
          </span>
          <span class="min-w-0 truncate">{names}</span>
        </span>
        <span
          class="-mr-1.5 ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-muted-foreground"
        >
          {note.open}
          <Icon id="arrow-up-right" size={12} class="size-3" />
        </span>
      </div>
    </div>
  </div>

  <div
    class="relative -mt-[5.5rem] shrink-0 overflow-hidden rounded-xl border border-card-foreground/15 bg-primary-foreground text-primary shadow-lg"
    data-int-rise
    style:--int-delay="{PANEL_DELAY_MS}ms"
  >
    <section class="w-full min-w-0 px-4 pb-2 pt-3">
      <div class="overflow-hidden rounded-xl border border-border/70 bg-muted/20">
        <div class="flex min-h-5 items-center justify-between gap-3 px-4 pt-3.5">
          <h2
            class="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
          >
            <MomentGlyph id="message-square-text" class="size-3.5" />
            {answer.heading}
          </h2>
          <span class="text-[11px] tabular-nums text-muted-foreground">{answer.count}</span>
        </div>

        <div class="min-w-0 px-4 pb-3.5">
          <div class="-mx-2 mt-1 rounded-lg px-2 py-1">
            <p class="min-w-0 text-pretty text-[15px] [overflow-wrap:anywhere]">{answer.text}</p>
          </div>

          <ul class="mt-1 divide-y divide-border/60">
            {#each lines as line, index (line.id)}
              <li
                class={["isolate min-w-0", index > 0 && "hidden @[26rem]:block"]}
                data-int-rise
                data-int-glow
                style:--int-delay="{index * LINE_STEP_MS + FACT_DELAY_MS}ms"
              >
                <div class="relative -mx-2">
                  <div class="flex items-start gap-2.5 rounded-lg px-2 py-2 text-left">
                    <Icon
                      id="brain"
                      size={16}
                      class="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    />
                    <div class="min-w-0 flex-1">
                      <p class="min-w-0 text-[13px] text-foreground [overflow-wrap:anywhere]">
                        {line.fact}
                      </p>
                      <span
                        class="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground [overflow-wrap:anywhere]"
                      >
                        <span class="min-w-0">{[line.kind, recorded, note.title].join(" · ")}</span>
                      </span>
                    </div>
                  </div>
                </div>
              </li>
            {/each}
          </ul>
        </div>
      </div>
    </section>
  </div>
</div>
