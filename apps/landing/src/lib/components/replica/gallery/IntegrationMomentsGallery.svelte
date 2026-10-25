<script module lang="ts">
  import GithubMoment from "$lib/components/integrations/moments/GithubMoment.svelte";
  import GranolaMoment from "$lib/components/integrations/moments/GranolaMoment.svelte";
  import LinearMoment from "$lib/components/integrations/moments/LinearMoment.svelte";
  import McpMoment from "$lib/components/integrations/moments/McpMoment.svelte";
  import WebhookMoment from "$lib/components/integrations/moments/WebhookMoment.svelte";
  import { INTEGRATIONS_COPY } from "$lib/copy/integrations";

  const WIDE = [960, 640, 360];

  const NARROW = [480, 360, 320];

  const FRAMES = [
    { name: "rest", at: null },
    { name: "played 450ms", at: 450 },
    { name: "played 800ms", at: 800 },
    { name: "held", at: 1400 },
  ] as const;

  const STAGES = {
    github: { widths: WIDE, component: GithubMoment },
    linear: { widths: NARROW, component: LinearMoment },
    granola: { widths: NARROW, component: GranolaMoment },
    mcp: { widths: WIDE, component: McpMoment },
    webhooks: { widths: NARROW, component: WebhookMoment },
  };

  const MOMENTS = INTEGRATIONS_COPY.builtIn.flatMap((integration) =>
    integration.id === "coding"
      ? []
      : [
          {
            id: integration.id,
            title: integration.name,
            body: integration.body,
            ...STAGES[integration.id],
          },
        ],
  );
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import BentoCard from "$lib/components/after/bento/BentoCard.svelte";
  import "$lib/components/after/bento.css";

  const freezeAt =
    (ms: number): Attachment<HTMLElement> =>
    (node) => {
      node.querySelector(".bento-card")?.setAttribute("data-play", "");

      const frame = requestAnimationFrame(() => {
        node.getAnimations({ subtree: true }).forEach((animation) => {
          animation.pause();
          animation.currentTime = ms;
        });
      });

      return () => cancelAnimationFrame(frame);
    };
</script>

<div class="flex flex-col gap-12 p-8">
  {#each MOMENTS as moment (moment.id)}
    {@const Moment = moment.component}
    <section class="flex flex-col gap-4" data-moment-gallery={moment.id}>
      <h2 class="text-lg font-semibold text-zinc-100">Integration moment, {moment.title}</h2>
      {#each moment.widths as width (width)}
        <div class="flex flex-wrap items-start gap-6">
          {#each FRAMES as frame (frame.name)}
            <figure
              class="flex flex-col gap-2"
              style:width="{width}px"
              data-moment={moment.id}
              data-width={width}
              data-frame={frame.at ?? "rest"}
            >
              <figcaption class="text-xs text-zinc-400">{width}px, {frame.name}</figcaption>
              {#if frame.at === null}
                <div class="grid">
                  <BentoCard title={moment.title} body={moment.body} surface="integrations" rewinds
                    ><Moment /></BentoCard
                  >
                </div>
              {:else}
                <div class="grid" {@attach freezeAt(frame.at)}>
                  <BentoCard title={moment.title} body={moment.body} surface="integrations" rewinds
                    ><Moment /></BentoCard
                  >
                </div>
              {/if}
            </figure>
          {/each}
        </div>
      {/each}
    </section>
  {/each}
</div>
