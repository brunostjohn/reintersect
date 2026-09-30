<script lang="ts">
  import type { MentionSuggestionItem } from "@reintersect/tiptap-svelte";
  import { createTiptap, setMentionAdapter, Tiptap } from "@reintersect/tiptap-svelte";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { provideReintersectMention } from "./reintersectMention.svelte";

  type ModelState = "loading" | "error" | "none" | "stale" | "connected";

  interface Props {
    modelState: ModelState;
  }

  const { modelState }: Props = $props();

  const CONNECTED_AT = Date.now() - 3 * 24 * 60 * 60 * 1000;
  const PROVIDER = {
    id: "model-auth-maya",
    provider: "AnthropicClaudeCode",
    providerAccountId: "maya@example.com",
    accountEmail: "maya@example.com",
    createdAt: CONNECTED_AT,
    refreshFailedAt: null,
    planType: null,
    sessionUsedPercent: null,
    sessionResetsAt: null,
    weeklyUsedPercent: null,
    weeklyResetsAt: null,
    usingExtraUsage: false,
    usageObservedAt: null,
    limitedUntil: null,
  };
  const PEOPLE: MentionSuggestionItem[] = [
    { id: "member-maya", type: "person", text: "Maya Okafor", subtitle: "Design systems" },
    { id: "member-theo", type: "person", text: "Theo Lindqvist", subtitle: "Platform" },
  ];

  const providersView = () => {
    if (modelState === "loading") return { current: [], details: UNKNOWN };
    if (modelState === "error") return { current: [], details: ERRORED };
    if (modelState === "none") return { current: [], details: COMPLETE };
    if (modelState === "stale") {
      return { current: [{ ...PROVIDER, refreshFailedAt: Date.now() }], details: COMPLETE };
    }

    return { current: [PROVIDER], details: COMPLETE };
  };

  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  setStoryZero((queryName) =>
    queryName === "ai.modelProviders" ? providersView() : { current: [], details: COMPLETE },
  );
  setMentionAdapter({
    getDefaultItems: () => ({ items: PEOPLE, loading: false }),
    search: (query) =>
      Promise.resolve(
        PEOPLE.filter((person) => person.text.toLowerCase().startsWith(query.toLowerCase())),
      ),
    imageResolver: () => undefined,
  });

  provideReintersectMention({ surface: "reply" });
  const tiptap = createTiptap({ type: "comments" });

  const openSuggestions = () => {
    const timer = setTimeout(() => tiptap.editor.chain().focus("end").insertContent("@").run());

    return () => clearTimeout(timer);
  };
</script>

<main class="min-h-screen bg-background p-4 text-foreground sm:p-8">
  <section
    class="mx-auto max-w-xl rounded-xl border border-border/70 bg-muted/50 p-2 sm:p-4"
    {@attach openSuggestions}
  >
    <Tiptap controller={tiptap} />
  </section>
</main>
