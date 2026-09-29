<script module lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { makeAgentBlockNode } from "@reintersect/tiptap/isomorphic";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentBlockStoryHarness from "./AgentBlockStoryHarness.svelte";

  const RUN_BLOCK = makeAgentBlockNode({ kind: "run", id: "agent-conversation-1" });
  const DECISION_BLOCK = makeAgentBlockNode({ kind: "decision", id: "decision-run-1" });
  const CHAT_BLOCK = makeAgentBlockNode({ kind: "chat", id: "agent-chat-1" });

  const RUN_REPLY: JSONContent = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Starting a run to draft the incident timeline." }],
      },
      RUN_BLOCK,
    ],
  };
  const DECISION_REPLY: JSONContent = { type: "doc", content: [DECISION_BLOCK] };
  const CHAT_REPLY: JSONContent = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "This is getting long, so let's keep going here." }],
      },
      CHAT_BLOCK,
    ],
  };

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Agent block",
    component: AgentBlockStoryHarness,
  });
</script>

<Story name="Run fallback" args={{ content: RUN_REPLY }} />

<Story name="Decision fallback" args={{ content: DECISION_REPLY }} />

<Story name="Chat fallback" args={{ content: CHAT_REPLY }} />

<Story name="Adapter live" args={{ content: RUN_REPLY, adapter: true, live: true }} />

<Story name="Adapter static" args={{ content: RUN_REPLY, adapter: true, live: false }} />

<Story name="Paragraph then block" args={{ content: RUN_REPLY, adapter: true }} />

<Story name="Block only" args={{ content: DECISION_REPLY, adapter: true }} />

<Story name="Chat adapter" args={{ content: CHAT_REPLY, adapter: true }} />
