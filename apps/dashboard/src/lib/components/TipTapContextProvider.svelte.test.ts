import type { AgentBlockAdapter, MentionAdapter } from "@reintersect/tiptap-svelte";
import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { makeAgentBlockNode } from "@reintersect/tiptap/isomorphic";
import { MaybeStaticContent, READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte";
import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import AgentReplyChatBlock from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyChatBlock.svelte";
import AgentReplyDecisionBlock from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyDecisionBlock.svelte";
import AgentReplyRunBlock from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyRunBlock.svelte";
import { useRichContentNavigationPrefetch } from "$lib/prefetches/useRichContentNavigationPrefetch.svelte";
import TipTapContextProvider from "./TipTapContextProvider.svelte";

const registered = vi.hoisted(() => ({
  adapters: [] as unknown[],
  mentionAdapters: [] as MentionAdapter[],
}));

const blockStub = vi.hoisted(
  () => (testId: string) => (anchor: ChildNode, props: { id: string; live: boolean }) => {
    const element = document.createElement("div");
    element.dataset.testid = testId;
    element.dataset.id = props.id;
    element.dataset.live = String(props.live);
    anchor.before(element);
  },
);

vi.mock("@reintersect/tiptap-svelte", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@reintersect/tiptap-svelte")>();

  return {
    ...actual,
    setMentionAdapter: (adapter: MentionAdapter) => {
      registered.mentionAdapters.push(adapter);
      return actual.setMentionAdapter(adapter);
    },
    setAgentBlockAdapter: (adapter: AgentBlockAdapter) => {
      registered.adapters.push(adapter);
      return actual.setAgentBlockAdapter(adapter);
    },
  };
});
vi.mock("$lib/components/teams/postView/agentReplyBlocks/AgentReplyRunBlock.svelte", () => ({
  default: blockStub("agent-reply-run-block"),
}));
vi.mock("$lib/components/teams/postView/agentReplyBlocks/AgentReplyDecisionBlock.svelte", () => ({
  default: blockStub("agent-reply-decision-block"),
}));
vi.mock("$lib/components/teams/postView/agentReplyBlocks/AgentReplyChatBlock.svelte", () => ({
  default: blockStub("agent-reply-chat-block"),
}));
vi.mock(import("@reintersect/ui/file-preview"), async (importOriginal) => ({
  ...(await importOriginal()),
  setFilePreviewAnalytics: vi.fn(),
}));
vi.mock(import("@reintersect/ui/image-gallery"), async (importOriginal) => ({
  ...(await importOriginal()),
  setImageGalleryAnalytics: vi.fn(),
}));
vi.mock("@reintersect/zero-svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/zero-svelte")>()),
  useZero: () => ({ context: {}, tryMutate: vi.fn() }),
}));
vi.mock("$app/navigation", () => ({ beforeNavigate: vi.fn(), goto: vi.fn() }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$lib/attachments/imageSources", () => ({ buildAvatarSrcset: vi.fn() }));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-maya", orgId: "organization" }),
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({ current: [], details: undefined, incomplete: false, stale: false }),
}));
vi.mock("$lib/constants", () => ({
  DASHBOARD_URL: "https://app.example.test",
  SHARE_URL: "https://shared.example.test",
}));
vi.mock("$lib/customEmoji", () => ({ CustomEmojiStore: class CustomEmojiStoreStub {} }));
vi.mock("$lib/components/editor/adapters/integrationEditorData", () => ({
  provideZeroIntegrationEditorData: vi.fn(),
}));
vi.mock("$lib/effect", () => ({
  APIClient: {},
  eq: { mutationOptions: (options: unknown) => options },
  ReintersectClientRuntime: {},
}));
vi.mock("$lib/externalReferences/useExternalReferences", () => ({
  useExternalReferences: vi.fn(),
}));
vi.mock("$lib/hooks", () => ({ useMemoryExtrasFeature: () => ({ current: false }) }));
vi.mock("$lib/mentions/defaultMentionItems", () => ({ getRankedDefaultMentionItems: vi.fn() }));
vi.mock("$lib/mentions/resolveMentionLink", () => ({ useResolveMentionLink: vi.fn() }));
vi.mock("$lib/mentions/searchMentions", () => ({
  createMentionInstant: vi.fn(),
  createMentionSearch: vi.fn(),
}));
vi.mock("$lib/prefetches/useRichContentNavigationPrefetch.svelte", () => ({
  useRichContentNavigationPrefetch: vi.fn(),
}));
vi.mock("$lib/preferences", () => ({ useAgentNoun: () => ({ lowerPlural: "clankers" }) }));
vi.mock("$lib/search/frecency.svelte", () => ({
  createFrecencyAdapter: vi.fn(),
  FRECENCY_RECENT_LIMIT: 5,
}));
vi.mock("$lib/useImageLinkPaste", () => ({ useImageLinkPaste: vi.fn() }));
vi.mock("$lib/utils", () => ({ dev: false, toolkitLogoUrl: vi.fn(), wrapApollo: vi.fn() }));
vi.mock("$lib/video/useVideoAdapter", () => ({ provideVideoAdapter: vi.fn() }));
vi.mock("$lib/video/videoUploadProvider", () => ({ makeVideoUploadProvider: vi.fn() }));

const AGENT_BLOCK_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/agent-block-adapter");
const RICH_CONTENT_INTERACTIVE_KEY = Symbol.for("@reintersect/tiptap/rich-content-interactive");

const STARTING_A_RUN: JSONContent = {
  type: "paragraph",
  content: [{ type: "text", text: "Starting a run to draft the timeline." }],
};

const mounted: Array<ReturnType<typeof mount>> = [];

const mountProvider = () => {
  mounted.push(
    mount(TipTapContextProvider, {
      target: document.body,
      props: { children: createRawSnippet(() => ({ render: () => "<div></div>" })) },
    }),
  );
  flushSync();

  return registered.adapters.at(-1);
};

const renderReplyContent = (adapter: unknown, content: JSONContent) => {
  mounted.push(
    mount(MaybeStaticContent, {
      target: document.body,
      props: {
        content,
        type: "comments",
        config: READ_ONLY_RICH_TEXT_CONFIG,
        memoKey: JSON.stringify(content),
        "data-testid": "reply-body",
      },
      context: new Map<unknown, unknown>([
        [AGENT_BLOCK_ADAPTER_KEY, adapter],
        [RICH_CONTENT_INTERACTIVE_KEY, { current: false }],
      ]),
    }),
  );
  flushSync();
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  registered.adapters.length = 0;
  registered.mentionAdapters.length = 0;
});

describe("TipTapContextProvider agent blocks", () => {
  it("registers the dashboard's run, decision and chat blocks", () => {
    const adapter = mountProvider();

    expect(registered.adapters).toHaveLength(1);
    expect(adapter).toEqual({
      Run: AgentReplyRunBlock,
      Decision: AgentReplyDecisionBlock,
      Chat: AgentReplyChatBlock,
    });
  });

  it("registers destination prefetching without starting its consumer hooks", () => {
    mountProvider();

    expect(registered.mentionAdapters.at(-1)?.prefetchNavigation).toBe(
      useRichContentNavigationPrefetch,
    );
    expect(useRichContentNavigationPrefetch).not.toHaveBeenCalled();
  });

  it.each([
    ["run", "agent-reply-run-block", m.editor_agent_block_run_fallback(), [STARTING_A_RUN]],
    ["decision", "agent-reply-decision-block", m.editor_agent_block_decision_fallback(), []],
    ["chat", "agent-reply-chat-block", m.editor_agent_block_chat_fallback(), []],
  ] as const)(
    "renders a reply's %s block with the registered component",
    (kind, testId, fallback, lead) => {
      const adapter = mountProvider();
      renderReplyContent(adapter, {
        type: "doc",
        content: [...lead, makeAgentBlockNode({ kind, id: `${kind}-target` })],
      });
      const body = document.querySelector<HTMLElement>('[data-testid="reply-body"]');
      const block = body?.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

      expect(block?.dataset.id).toBe(`${kind}-target`);
      expect(block?.closest('[data-type="agentBlock"]')?.getAttribute("data-kind")).toBe(kind);
      expect(body?.textContent).not.toContain(fallback);
    },
  );
});
