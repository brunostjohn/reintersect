<script module lang="ts">
  const SEGMENT = "-mx-1.5 -my-1 rounded-md px-1.5 py-1 no-underline";

  const STATUS = "inline-flex min-w-0 max-w-[18ch] items-center gap-1.5";
</script>

<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import LinearGlyph from "$lib/components/integrations/LinearGlyph.svelte";
  import { LINEAR_MOMENT } from "./content";
  import MomentGlyph from "./MomentGlyph.svelte";
  import MomentMessage from "./MomentMessage.svelte";
  import "./moments.css";

  const { conversation, phases, report, reporter, filed, issue } = LINEAR_MOMENT;
</script>

<div class="flex h-full flex-col justify-end pb-3.5">
  <MomentMessage
    author={{ kind: "person", person: reporter.id }}
    time={report.time}
    {conversation}
    {phases}
  >
    <p class="leading-[1.5]">{report.text}</p>
  </MomentMessage>

  <MomentMessage author={{ kind: "reintersect" }} time={filed.time}>
    <p class="leading-[1.5]">
      {filed.text}
      <span
        class="relative inline-flex h-[1lh] max-w-full -translate-y-[0.1em] items-center gap-1.5 rounded-md border border-border/80 bg-muted px-1.5 align-middle font-normal leading-[inherit] text-foreground/85 no-underline decoration-transparent"
        data-type="externalReference"
        data-provider="linear"
      >
        <span
          class="flex size-4 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-3.5"
        >
          <LinearGlyph class="size-3.5 shrink-0" />
        </span>
        <span class="min-w-0 max-w-[40ch] truncate">{issue.title}</span>
      </span>
    </p>
  </MomentMessage>

  <div
    class="relative z-10 mx-3 mt-1.5 block max-w-[440px] rounded-xl border border-card-foreground/15 bg-primary-foreground p-0 text-primary shadow-lg"
  >
    <div class="flex flex-col gap-2.5 px-4 pb-3 pt-3.5">
      <div class="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span class="flex min-w-0 items-center gap-1.5 {SEGMENT}">
          <span class="flex shrink-0 [&>svg]:size-3"><LinearGlyph class="size-3" /></span>
          <span class="whitespace-nowrap font-medium">{issue.identifier}</span>
          <span class="min-w-0 truncate">{issue.team}</span>
        </span>
        <span class="ml-auto shrink-0 whitespace-nowrap text-muted-foreground/70">
          {issue.updated}
        </span>
      </div>

      <span class="block {SEGMENT}">
        <span class="line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground">
          {issue.title}
        </span>
      </span>

      <div class="flex flex-wrap items-center gap-x-[7px] gap-y-1 text-xs text-muted-foreground/80">
        <span class="grid min-w-0 justify-items-start [&>*]:[grid-area:1/1]">
          <span class={STATUS} data-int-before>
            <span class="inline-flex" style:color={issue.statusBefore.color}>
              <MomentGlyph id="circle-dot" class="size-3.5" />
            </span>
            <span class="truncate">{issue.statusBefore.label}</span>
          </span>
          <span class={STATUS} data-int-after>
            <span class="inline-flex" style:color={issue.statusAfter.color} data-int-pop>
              <Icon id="circle-check" size={14} class="size-3.5 shrink-0" />
            </span>
            <span class="truncate">{issue.statusAfter.label}</span>
          </span>
        </span>
        <span class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          <MomentGlyph id="signal-high" class="size-3.5" />
          {issue.priority}
        </span>
        <span
          class="-mr-1.5 ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-muted-foreground"
        >
          {issue.open}
          <Icon id="arrow-up-right" size={12} class="size-3" />
        </span>
      </div>
    </div>
  </div>
</div>
