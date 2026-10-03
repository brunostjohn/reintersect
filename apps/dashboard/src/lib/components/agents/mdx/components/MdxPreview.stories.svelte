<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import AgentMarkdown from "$lib/components/agents/mdx/AgentMarkdown.svelte";
  import MdxPreview from "./MdxPreview.svelte";
  import MdxPreviewPlayground, {
    LONG_PREVIEW_URL,
    PREVIEW_URL,
  } from "./MdxPreviewPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/MDX/Preview",
    parameters: { layout: "fullscreen" },
  });

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  type PreviewStoryState = NonNullable<ComponentProps<typeof MdxPreviewPlayground>["state"]>;

  const STOREFRONT = { url: PREVIEW_URL, name: "Storefront" };

  interface Variant {
    label: string;
    note?: string;
    props: Record<string, unknown>;
  }

  const variants: Variant[] = [
    { label: "Named", props: { url: PREVIEW_URL, name: "Storefront" } },
    { label: "No name", note: "falls back to App preview", props: { url: PREVIEW_URL } },
    {
      label: "Long name",
      note: "truncates at max-w-72",
      props: {
        url: PREVIEW_URL,
        name: "Acme storefront checkout flow with the new address form and Apple Pay",
      },
    },
    {
      label: "Long host",
      note: "full URL in the title tooltip",
      props: { url: LONG_PREVIEW_URL, name: "Billing dashboard" },
    },
    {
      label: "Disallowed URL",
      note: "javascript: degrades to plain text",
      props: { url: "javascript:alert(1)", name: "Never a link" },
    },
    { label: "No URL", note: "renders nothing", props: { name: "Missing" } },
  ];

  const MESSAGE = `I fixed the checkout form and deployed it to a preview so you can click through it.

<Preview url="${PREVIEW_URL}" name="Storefront" />

The address step now validates postcodes before Apple Pay opens. Two things to check:

- Try an invalid postcode and confirm the inline error appears.
- Complete a purchase with Apple Pay in the simulator.

There is also a second app running for the admin side.

<Preview url="${LONG_PREVIEW_URL}" name="Billing dashboard" />

Say the word and I will open the pull request.`;
</script>

{#snippet frame(heading: string, note: string)}
  <header class="mb-6">
    <h1 class="text-foreground text-base font-medium">{heading}</h1>
    <p class="text-muted-foreground mt-1 text-xs leading-5">{note}</p>
  </header>
{/snippet}

{#snippet liveState(state: PreviewStoryState, heading: string, note: string)}
  <MdxPreviewPlayground {state}>
    <div class="mx-auto max-w-2xl">
      {@render frame(heading, note)}
      <MdxPreview props={STOREFRONT} />
    </div>
  </MdxPreviewPlayground>
{/snippet}

<Story name="Variants">
  <MdxPreviewPlayground state="loading">
    <div class="mx-auto max-w-2xl">
      {@render frame(
        "Preview card",
        "Every state the Preview block can land in, rendered straight from props.",
      )}

      <div class="space-y-6">
        {#each variants as variant (variant.label)}
          <article>
            <div class="mb-2 flex items-center justify-between gap-3">
              <h3 class="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
                {variant.label}
              </h3>
              {#if variant.note}
                <span class="text-muted-foreground text-[11px]">{variant.note}</span>
              {/if}
            </div>
            <div class="border-border/70 bg-background rounded-lg border px-4 py-3">
              <MdxPreview props={variant.props} />
            </div>
          </article>
        {/each}
      </div>
    </div>
  </MdxPreviewPlayground>
</Story>

<Story name="Live">
  {@render liveState("active", "Live", "The sandbox is running and the server answered.")}
</Story>

<Story name="Opens beside the conversation">
  <MdxPreviewPlayground state="active" opensInPanel>
    <div class="mx-auto max-w-2xl">
      {@render frame(
        "Opens in the browser tab",
        "Inside an agent chat on the web, a click opens the side panel and a modified click keeps the new tab.",
      )}
      <MdxPreview props={STOREFRONT} />
    </div>
  </MdxPreviewPlayground>
</Story>

<Story name="Waiting for the server">
  {@render liveState("waiting", "Waiting", "The port is reserved, nothing is listening yet.")}
</Story>

<Story name="Preview stopped">
  {@render liveState("idle", "Idle preview", "The server stopped while the sandbox kept running.")}
</Story>

<Story name="Not available">
  {@render liveState("empty", "Unavailable", "The conversation has no preview on that host.")}
</Story>

<Story name="Sync error">
  {@render liveState("error", "Sync error", "The query failed, so the card stays a plain link.")}
</Story>

<Story name="In a message">
  <QueryClientProvider client={queryClient}>
    <MdxPreviewPlayground state="active">
      <div class="mx-auto max-w-2xl">
        {@render frame(
          "Inside agent markdown",
          "The same card rendered through the real markdown pipeline, between prose and a list.",
        )}

        <AgentMarkdown content={MESSAGE} />
      </div>
    </MdxPreviewPlayground>
  </QueryClientProvider>
</Story>
