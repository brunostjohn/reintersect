<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import AgentMarkdown from "$lib/components/agents/mdx/AgentMarkdown.svelte";
  import MdxPreview from "./MdxPreview.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/MDX/Preview",
    parameters: { layout: "fullscreen" },
  });

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  const PREVIEW_URL = "https://3000-main-acme-clx123abc456.previews.reintersect.com";
  const LONG_PREVIEW_URL =
    "https://5173-feature-rename-the-billing-dashboard-again-acme-clx123abc456.previews.reintersect.com/settings/billing?tab=invoices";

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

<Story name="Variants">
  <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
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
  </main>
</Story>

<Story name="In a message">
  <QueryClientProvider client={queryClient}>
    <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
      <div class="mx-auto max-w-2xl">
        {@render frame(
          "Inside agent markdown",
          "The same card rendered through the real markdown pipeline, between prose and a list.",
        )}

        <AgentMarkdown content={MESSAGE} />
      </div>
    </main>
  </QueryClientProvider>
</Story>
