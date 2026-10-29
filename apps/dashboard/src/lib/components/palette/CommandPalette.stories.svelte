<script module lang="ts">
  import type { SearchAnswer } from "@reintersect/backend/schema";
  import type { SearchAnswerStore } from "./answer";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import {
    LONG_DECISION_ANSWER,
    LONG_DECISION_POST,
    LONG_DECISION_QUERY,
  } from "$lib/components/palette/answer/answerStoryFixtures";
  import {
    STORY_APP_OBJECT_HITS,
    STORY_APP_OBJECT_QUERY,
    STORY_PALETTE_APP_INSTALLS,
  } from "./appObjectStoryFixtures";
  import CommandPalette from "./CommandPalette.svelte";
  import PaletteStoryFrame from "./PaletteStoryFrame.svelte";
  import { STORY_CALL_HITS } from "./storyFixtures";
  import { STORY_RESULT_HITS, STORY_RESULTS_QUERY } from "./storyResultFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Palette/Command Palette",
    component: CommandPalette,
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
  const palette = () => within(document.body);

  const ANSWER_QUERY = "who owns billing and invoicing";

  const CALL_QUERY = "checklist";

  const ANSWERED = {
    answer:
      '**Billing and invoicing** sit with the platform circle, and Nadia signs off on the pricing changes. The handover is written up in <Mention type="conversation" id="post-launch" />.',
    citations: [
      {
        kind: "memory",
        memoryId: "memory-1",
        memoryKind: "knowledge",
        recordedOn: Date.UTC(2026, 2, 10),
        sourceLabel: "Conversation: Billing handover",
        text: "The platform circle owns billing, invoicing, and the dunning emails.",
        permalink: "/circles/platform/conversation/billing-handover",
      },
      {
        kind: "conversation",
        conversationId: "post-1",
        title: "Billing handover",
        snippet:
          "- **Ownership:** Fabia Becaus owns billing and invoicing, and the dunning emails move with it…",
        permalink: "/circles/platform/conversation/post-1",
        date: Date.UTC(2026, 2, 14),
      },
    ],
    modelProvider: "AnthropicClaudeCode",
    promptVersion: "search-answer-1",
    latencyMs: 820,
  } satisfies SearchAnswer;

  const answerStore = (
    state: SearchAnswerStore["state"],
    answer: SearchAnswer | null = null,
  ): Pick<SearchAnswerStore, "answer" | "state" | "retry"> => ({
    answer,
    state,
    retry: () => undefined,
  });
</script>

<Story
  asChild
  name="Empty query"
  play={async () => {
    await expect(await palette().findByText("New conversation")).toBeVisible();
  }}
>
  <PaletteStoryFrame><CommandPalette /></PaletteStoryFrame>
</Story>

<Story asChild name="Empty query without recents">
  <PaletteStoryFrame recents={false}><CommandPalette /></PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Instant"
  parameters={{ docs: { description: { story: "Meilisearch is still pending; Zero rows are already ranked." } } }}
  play={async () => {
    await expect(await palette().findByText("Launch plan for the search palette")).toBeVisible();
  }}
>
  <PaletteStoryFrame query="launch" meili="pending"><CommandPalette /></PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Stale loading"
  play={async () => {
    await expect(await palette().findByText("Use Zero for dashboard reads")).toBeVisible();
    await userEvent.type(palette().getByRole("combobox", { name: "Search" }), " plan");
  }}
>
  <PaletteStoryFrame query="launch" meili="stale"><CommandPalette /></PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Search unavailable"
  play={async () => {
    await expect(await palette().findByText("Search is unavailable right now")).toBeVisible();
  }}
>
  <PaletteStoryFrame query="launch" meili="error"><CommandPalette /></PaletteStoryFrame>
</Story>

<Story
  asChild
  name="No results"
  play={async () => {
    await expect(await palette().findByText(/No matches for/)).toBeVisible();
  }}
>
  <PaletteStoryFrame query="quarterly okrs" meili="empty" zeroRows={false}>
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Populated"
  play={async () => {
    await expect(await palette().findByText("palette-mock.png")).toBeVisible();
    await userEvent.keyboard("{Tab}");
    await expect(palette().getByRole("radio", { name: "Conversations" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    await expect(palette().getByRole("radio", { name: "All" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(palette().getByRole("combobox", { name: "Search" })).toHaveFocus();
  }}
>
  <PaletteStoryFrame query="palette"><CommandPalette /></PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Links"
  play={async () => {
    await expect(await palette().findByText("Introducing runes")).toBeVisible();
    await userEvent.click(palette().getByRole("radio", { name: "Links" }));
    await expect(palette().getByRole("radio", { name: "Links" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(await palette().findByText("Zero docs: queries")).toBeVisible();
  }}
>
  <PaletteStoryFrame query="palette"><CommandPalette /></PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Calls"
  parameters={{ docs: { description: { story: "The call, its summary items, what people said and the call chat." } } }}
  play={async () => {
    const calls = await palette().findByRole("radio", { name: "Calls" });

    await expect(calls).toHaveAttribute("aria-checked", "true");
    await expect(await palette().findByText("Next step")).toBeVisible();
    await expect(palette().getByText("Agreed")).toBeVisible();
    await expect(palette().getByText("Ada Lovelace")).toBeVisible();
    await expect(palette().getByText("Grace Hopper")).toBeVisible();
    await userEvent.keyboard("{Tab}");
    await expect(palette().getByRole("radio", { name: "Links" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    await expect(calls).toHaveAttribute("aria-checked", "true");
  }}
>
  <PaletteStoryFrame query={CALL_QUERY} category="calls" hits={STORY_CALL_HITS}>
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Calls with no matches"
  play={async () => {
    await expect(await palette().findByText(/No calls match/)).toBeVisible();
  }}
>
  <PaletteStoryFrame query="quarterly okrs" category="calls" meili="empty" zeroRows={false}>
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story asChild name="Calls on a phone" globals={phoneViewport}>
  <PaletteStoryFrame query={CALL_QUERY} category="calls" hits={STORY_CALL_HITS}>
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Typo"
  parameters={{ docs: { description: { story: "Pages still match with a typo in the query." } } }}
  play={async () => {
    await expect(await palette().findByText("Notifications")).toBeVisible();
  }}
>
  <PaletteStoryFrame query="notifcations" meili="empty" zeroRows={false}>
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story asChild name="Question promoted">
  <PaletteStoryFrame query="why did we pick zero for dashboard reads?">
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story asChild name="No model">
  <PaletteStoryFrame query="why did we pick zero for dashboard reads?" hasModel={false}>
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Question with an answer"
  play={async () => {
    await expect(await palette().findByRole("region", { name: "Answer" })).toBeVisible();
  }}
>
  <PaletteStoryFrame query={ANSWER_QUERY}>
    <CommandPalette answer={answerStore("populated", ANSWERED)} />
  </PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Question, answer failed"
  play={async () => {
    await expect(await palette().findByText("Couldn't answer that. Try again.")).toBeVisible();
  }}
>
  <PaletteStoryFrame query={ANSWER_QUERY}>
    <CommandPalette answer={answerStore("error")} />
  </PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Question, answer on the way"
  play={async () => {
    await expect(await palette().findByText("Finding the answer…")).toBeVisible();
    await expect(palette().getByRole("listbox")).toBeVisible();
  }}
>
  <PaletteStoryFrame query={ANSWER_QUERY}>
    <CommandPalette answer={answerStore("answering")} />
  </PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Question with a long decision answer"
  play={async () => {
    await expect(await palette().findByRole("region", { name: "Answer" })).toBeVisible();

    const { bottom, height } = palette().getByRole("listbox").getBoundingClientRect();

    await expect(bottom).toBeLessThanOrEqual(window.innerHeight);
    await expect(height).toBeGreaterThan(100);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  }}
>
  <PaletteStoryFrame query={LONG_DECISION_QUERY} decision={LONG_DECISION_POST.currentDecision}>
    <CommandPalette answer={answerStore("populated", LONG_DECISION_ANSWER)} />
  </PaletteStoryFrame>
</Story>

<Story asChild name="Question with a long decision answer on a phone" globals={phoneViewport}>
  <PaletteStoryFrame query={LONG_DECISION_QUERY} decision={LONG_DECISION_POST.currentDecision}>
    <CommandPalette answer={answerStore("populated", LONG_DECISION_ANSWER)} />
  </PaletteStoryFrame>
</Story>

<Story
  asChild
  name="App objects"
  parameters={{ docs: { description: { story: "Objects an installed app pushed, with the app's icon. Objects from a removed install never show." } } }}
  play={async () => {
    await expect(await palette().findByText("Move invoices to the new billing ledger")).toBeVisible();
    await expect(palette().getByText("Release gate for the EU region")).toBeVisible();
    await expect(
      palette().queryByText("Billing release from an app that was removed"),
    ).not.toBeInTheDocument();
  }}
>
  <PaletteStoryFrame
    query={STORY_APP_OBJECT_QUERY}
    hits={STORY_APP_OBJECT_HITS}
    appInstalls={STORY_PALETTE_APP_INSTALLS}
    zeroRows={false}
  >
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story asChild name="App objects loading">
  <PaletteStoryFrame
    query={STORY_APP_OBJECT_QUERY}
    meili="pending"
    appInstalls={STORY_PALETTE_APP_INSTALLS}
    zeroRows={false}
  >
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story
  asChild
  name="App objects with no matches"
  play={async () => {
    await expect(await palette().findByText(/No matches for/)).toBeVisible();
  }}
>
  <PaletteStoryFrame
    query="hubble release notes"
    meili="empty"
    appInstalls={STORY_PALETTE_APP_INSTALLS}
    zeroRows={false}
  >
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Stories"
  parameters={{ docs: { description: { story: "Stories found by what's in them. The second line shows where each stands, or the passage that matched; a lock marks a match in a private part." } } }}
  play={async () => {
    await expect(await palette().findByText("Checkout redesign")).toBeVisible();
    await expect(palette().getByRole("radio", { name: "Stories" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(palette().getByText("Only people in Product can see this")).toBeInTheDocument();
  }}
>
  <PaletteStoryFrame
    query={STORY_RESULTS_QUERY}
    category="stories"
    hits={STORY_RESULT_HITS}
    zeroRows={false}
  >
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story asChild name="Stories, light" parameters={{ darkMode: { current: "light" } }}>
  <PaletteStoryFrame
    query={STORY_RESULTS_QUERY}
    category="stories"
    hits={STORY_RESULT_HITS}
    zeroRows={false}
  >
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story asChild name="Stories on a phone" globals={phoneViewport}>
  <PaletteStoryFrame
    query={STORY_RESULTS_QUERY}
    category="stories"
    hits={STORY_RESULT_HITS}
    zeroRows={false}
  >
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story asChild name="Stories loading">
  <PaletteStoryFrame
    query={STORY_RESULTS_QUERY}
    category="stories"
    meili="pending"
    zeroRows={false}
  >
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Stories with no matches"
  play={async () => {
    await expect(await palette().findByText(/No matches for/)).toBeVisible();
  }}
>
  <PaletteStoryFrame query="quarterly okrs" category="stories" meili="empty" zeroRows={false}>
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story
  asChild
  name="Stories search unavailable"
  play={async () => {
    await expect(await palette().findByText("Search is unavailable right now")).toBeVisible();
  }}
>
  <PaletteStoryFrame query={STORY_RESULTS_QUERY} category="stories" meili="error" zeroRows={false}>
    <CommandPalette />
  </PaletteStoryFrame>
</Story>

<Story asChild name="Phone" globals={phoneViewport}>
  <PaletteStoryFrame query="palette"><CommandPalette /></PaletteStoryFrame>
</Story>

<Story asChild name="Blank filtered results">
  <PaletteStoryFrame category="calls" hits={STORY_CALL_HITS}><CommandPalette /></PaletteStoryFrame>
</Story>

<Story asChild name="Blank filtered loading">
  <PaletteStoryFrame category="calls" meili="pending"><CommandPalette /></PaletteStoryFrame>
</Story>

<Story asChild name="Blank filtered empty">
  <PaletteStoryFrame category="calls" meili="empty"><CommandPalette /></PaletteStoryFrame>
</Story>

<Story asChild name="Blank filtered error">
  <PaletteStoryFrame category="calls" meili="error"><CommandPalette /></PaletteStoryFrame>
</Story>
