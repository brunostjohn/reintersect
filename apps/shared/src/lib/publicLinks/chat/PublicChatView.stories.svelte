<script module lang="ts">
  import type {
    PublicChatPartSchema,
    PublicChatTurnSchema,
  } from "@reintersect/effect/types/publicLink";
  import type { PublicLinkWire } from "$lib/publicLinks/types";
  import { MARA, STORY_BACKEND_URL } from "@reintersect/connect-svelte/fixtures";
  import { m } from "@reintersect/copy/messages";
  import { PUBLIC_LINK_SEGMENTS, publicLinkPath } from "@reintersect/effect/schema/permalinkUrls";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array } from "effect";
  import { expect, userEvent, within } from "storybook/test";
  import PublicLinkPage from "$lib/publicLinks/PublicLinkPage.svelte";
  import { PUBLIC_LINK_STORY_FIXTURES } from "$lib/publicLinks/publicLinkStoryFixture";
  import { viewerCallQueryKey } from "$lib/workspaceBanner/viewerCallQuery";
  import { NOT_A_MEMBER } from "$lib/workspaceBanner/viewerCallWire";
  import PublicChatView from "./PublicChatView.svelte";

  type ChatLink = Extract<PublicLinkWire, { kind: "agentChat" }>;

  const { chat, chatWithTables, longChat, multiParticipantChat } = PUBLIC_LINK_STORY_FIXTURES;

  const TOKEN = "Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

  const SHARE_ORIGIN = "https://shared.reintersect.com";

  const STARTED_AT = Date.parse("2026-10-06T14:00:00.000Z");

  const prompt = (index: number, text: string) =>
    ({
      _tag: "user",
      id: `steps_turn_${index}`,
      createdAt: new Date(STARTED_AT + index * 60_000).toISOString(),
      author: MARA,
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
      fileIds: [],
    }) satisfies typeof PublicChatTurnSchema.Encoded;

  const answer = (index: number, parts: ReadonlyArray<typeof PublicChatPartSchema.Encoded>) =>
    ({
      _tag: "assistant",
      id: `steps_turn_${index}`,
      createdAt: new Date(STARTED_AT + index * 60_000).toISOString(),
      parts,
    }) satisfies typeof PublicChatTurnSchema.Encoded;

  const STEP_RUNS: ChatLink = {
    ...chat,
    link: { ...chat.link, title: "Auditing the replicator before the eu-west rollout" },
    payload: {
      ...chat.payload,
      turns: [
        prompt(0, "Check the replicator config against the runbook and flag anything risky."),
        answer(1, [
          { _tag: "step", title: "Asked a subagent to compare the configs", icon: "bot", count: 1 },
          {
            _tag: "text",
            markdown: "The staging and eu-west configs match except for `sweepBatchSize`.",
          },
          { _tag: "step", title: "Used Linear", icon: "toolkit", count: 1 },
          { _tag: "step", title: "Searched the web", icon: "globe", count: 4 },
          {
            _tag: "step",
            title:
              "Read docs/runbooks/replicator-rollback-and-recovery-procedures-for-every-region.md",
            icon: "bookOpen",
            count: 1,
          },
          { _tag: "text", markdown: "The runbook still points at 0.24.2. I'd update it first." },
        ]),
        prompt(2, "Update it, run the checks and open a pull request."),
        answer(3, [
          { _tag: "step", title: "Made a plan", icon: "plan", count: 1 },
          { _tag: "step", title: "Edited files", icon: "pencil", count: 3 },
          { _tag: "step", title: "Ran a command", icon: "terminal", count: 5 },
          { _tag: "step", title: "A check failed", icon: "alert", count: 1 },
          {
            _tag: "text",
            markdown: "One check failed on a stale snapshot. Retrying with a fresh one.",
          },
          { _tag: "step", title: "Ran a command", icon: "terminal", count: 2 },
          { _tag: "step", title: "Committed the changes", icon: "git", count: 1 },
          { _tag: "step", title: "Used GitHub", icon: "github", count: 2 },
          { _tag: "step", title: "Opened a pull request", icon: "pullRequest", count: 1 },
          { _tag: "step", title: "Checked the preview", icon: "eye", count: 1 },
          { _tag: "step", title: "Uploaded the report", icon: "upload", count: 1 },
          {
            _tag: "text",
            markdown: "The pull request is open and every check passed on the second run.",
          },
        ]),
      ],
    },
  };

  const REINTERSECT_AGENT: ChatLink = {
    ...chat,
    payload: {
      ...chat.payload,
      agent: { ...chat.payload.agent, name: "Reintersect", harness: null },
    },
  };

  const titled = (title: string): ChatLink => ({ ...chat, link: { ...chat.link, title } });

  const TWO_LINE_TITLE = titled(
    "Replicator incidents, the postmortem and the eu-west rollout plan for 0.25.1",
  );

  const PHONE_TWO_LINE_TITLE = titled("Replicator incidents and the postmortem");

  const VERY_LONG_ROUNDS = 8;

  const VERY_LONG_CHAT: ChatLink = {
    ...longChat,
    payload: {
      ...longChat.payload,
      turns: Array.flatMap(Array.range(1, VERY_LONG_ROUNDS), (round) =>
        Array.map(longChat.payload.turns, (turn) => ({ ...turn, id: `${turn.id}_${round}` })),
      ),
    },
  };

  const pagePathOf = (link: ChatLink) => publicLinkPath({ kind: link.kind, token: TOKEN });

  const storyPage = (link: ChatLink) => ({
    sveltekit_experimental: {
      state: {
        page: {
          url: new URL(`${SHARE_ORIGIN}${pagePathOf(link)}`),
          params: { kind: PUBLIC_LINK_SEGMENTS[link.kind], token: TOKEN },
        },
      },
    },
  });

  const viewerClient = () => {
    const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });

    client.setQueryData(viewerCallQueryKey({ surface: "link", token: TOKEN }), NOT_A_MEMBER);

    return client;
  };

  const { Story } = defineMeta({
    title: "Share/Public links/Chat view",
    component: PublicChatView,
    parameters: {
      layout: "fullscreen",
      ...storyPage(chat),
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
    },
  });

  const PHONE_390 = { viewport: { value: "phone390", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
</script>

{#snippet screen(link: ChatLink)}
  <div class="fixed inset-0 flex flex-col">
    <QueryClientProvider client={viewerClient()}>
      <PublicLinkPage
        {link}
        token={TOKEN}
        backendUrl={STORY_BACKEND_URL}
        pagePath={pagePathOf(link)}
      />
    </QueryClientProvider>
  </div>
{/snippet}

<Story
  name="Populated"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(chat.link.title);
    await expect(canvas.getByTestId("public-link-masthead")).not.toHaveTextContent(
      m.public_links_viewer_shared_by({ name: MARA.name }),
    );
    await expect(canvas.getByText(m.public_links_viewer_steps({ count: 10 }))).toBeVisible();
    await expect(canvas.getByText("Searched Reintersect")).toBeVisible();
  }}
>
  {@render screen(chat)}
</Story>

<Story
  name="Reintersect agent"
  asChild
  play={async ({ canvasElement }) => {
    const meta = canvasElement.querySelector("[data-public-link-meta]");
    const lead = m.public_links_viewer_chat_with_start({ name: MARA.name }).replace(MARA.name, "");
    await expect(meta).toHaveTextContent(new RegExp(`^\\W*${lead.trim()}\\b`, "u"));
    await expect(meta).toHaveTextContent(MARA.name);
    await expect(meta).not.toHaveTextContent(chat.payload.agent.name);
    await expect(meta).not.toHaveTextContent(REINTERSECT_AGENT.payload.agent.name);
  }}
>
  {@render screen(REINTERSECT_AGENT)}
</Story>

<Story name="Two-line title" asChild>{@render screen(TWO_LINE_TITLE)}</Story>

<Story name="Long chat" asChild parameters={storyPage(longChat)}>{@render screen(longChat)}</Story>

<Story
  name="Very long chat"
  asChild
  parameters={storyPage(VERY_LONG_CHAT)}
  play={async ({ canvasElement }) => {
    const mounted = canvasElement.querySelectorAll("[data-chat-turn]").length;
    await expect(mounted).toBeGreaterThan(0);
    await expect(mounted).toBeLessThan(VERY_LONG_CHAT.payload.turns.length);
  }}
>
  {@render screen(VERY_LONG_CHAT)}
</Story>

<Story name="Multi-participant" asChild parameters={storyPage(multiParticipantChat)}>
  {@render screen(multiParticipantChat)}
</Story>

<Story
  name="Step runs"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText(m.public_links_viewer_steps({ count: 8 })));
    await expect(canvas.getByText("Uploaded the report")).toBeVisible();
  }}
>
  {@render screen(STEP_RUNS)}
</Story>

<Story name="Phone 390" asChild globals={PHONE_390}>{@render screen(chat)}</Story>

<Story name="Phone 390, step runs" asChild globals={PHONE_390}>{@render screen(STEP_RUNS)}</Story>

<Story name="Tables" asChild>{@render screen(chatWithTables)}</Story>

<Story name="Phone 390, tables" asChild globals={PHONE_390}>{@render screen(chatWithTables)}</Story>

<Story name="Phone 390, two-line title" asChild globals={PHONE_390}>
  {@render screen(PHONE_TWO_LINE_TITLE)}
</Story>

<Story name="Phone 390, Reintersect agent" asChild globals={PHONE_390}>
  {@render screen(REINTERSECT_AGENT)}
</Story>

<Story name="Phone 390, very long chat" asChild globals={PHONE_390}>
  {@render screen(VERY_LONG_CHAT)}
</Story>

<Story name="Phone 390, multi-participant" asChild globals={PHONE_390}>
  {@render screen(multiParticipantChat)}
</Story>

<Story name="Light" asChild parameters={LIGHT}>{@render screen(chat)}</Story>
