<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type {
    ExecuteKickoffModel,
    ExecuteKickoffSource,
    ExecuteKickoffRow as Kickoff,
  } from "$lib/components/agents/model";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { kickoffStartedWith } from "$lib/components/agents/model";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import ExecuteKickoffRow from "./ExecuteKickoffRow.svelte";

  type StoryAgent = "claudeCode" | "codex" | "reintersect";

  type StoryRequester = "teammate" | "self" | "former";

  type StoryZeroState = "complete" | "loading" | "error";

  type StoryReplyAuthor = "teammate" | "requester" | "viewer";

  interface Props {
    note?: string;
    source?: ExecuteKickoffSource["kind"];
    agent?: StoryAgent;
    requester?: StoryRequester;
    recordedModel?: boolean;
    zeroState?: StoryZeroState;
    replyAuthor?: StoryReplyAuthor;
  }

  const {
    note = "Fix the blank agent chats and open a draft PR once the e2e suite is green.",
    source = "conversation",
    agent = "claudeCode",
    requester = "teammate",
    recordedModel = true,
    zeroState = "complete",
    replyAuthor = "teammate",
  }: Props = $props();

  const MINUTE_MS = 60_000;

  const STARTED_AT = Date.now() - 12 * MINUTE_MS;

  const MODELS: Record<StoryAgent, ExecuteKickoffModel> = {
    claudeCode: {
      conversationType: "claudeCode",
      modelProvider: "AnthropicClaudeCode",
      modelId: "claude-opus-5-5",
      reasoningEffort: "high",
    },
    codex: {
      conversationType: "codex",
      modelProvider: "OpenAICodex",
      modelId: "gpt-5.5",
      reasoningEffort: "xhigh",
    },
    reintersect: {
      conversationType: "reintersect",
      modelProvider: "AnthropicClaudeCode",
      modelId: "claude-sonnet-5-5",
      reasoningEffort: null,
    },
  };

  const FIRST_REPLY = {
    id: "assistant-story",
    message: null,
    createdAt: STARTED_AT,
    modelProvider: "AnthropicClaudeCode",
    modelId: "claude-fable-5-1",
    reasoningEffort: "medium",
  };

  const SOURCES: Record<ExecuteKickoffSource["kind"], ExecuteKickoffSource> = {
    conversation: { kind: "conversation" },
    reply: { kind: "reply", replyId: "reply-story" },
    call: { kind: "call", callId: "call-story", fromMs: 252_000, toMs: 312_000 },
  };

  const REQUESTERS: Record<StoryRequester, Kickoff["requester"]> = {
    teammate: { memberId: "member-bruno", firstName: "Bruno", lastName: "St John", image: null },
    self: { memberId: "member-story", firstName: "Fabia", lastName: "Becaus", image: null },
    former: null,
  };

  const STORY_POST = { id: "post-story", team: { slug: "engineering" } };

  const REPLY_AUTHORS: Record<StoryReplyAuthor, { id: string; firstName: string }> = {
    teammate: { id: "member-ada", firstName: "Ada" },
    requester: { id: "member-bruno", firstName: "Bruno" },
    viewer: { id: "member-story", firstName: "Fabia" },
  };

  const storyReply = () => {
    const { id, firstName } = REPLY_AUTHORS[replyAuthor];

    return {
      id: "reply-story",
      postId: STORY_POST.id,
      repliesToId: null,
      author: { member: { id, user: { firstName, lastName: null, image: null } } },
    };
  };

  const settled = (current: unknown) => {
    if (zeroState === "loading") return { current: undefined, details: UNKNOWN };
    if (zeroState === "error") return { current: undefined, details: ERRORED };

    return { current, details: COMPLETE };
  };

  setIsPhoneContext();
  setStoryZero((queryName) => {
    if (queryName === "posts.recent") return settled([STORY_POST]);
    if (queryName === "replies.byline") return settled(storyReply());

    return { current: undefined, details: UNKNOWN };
  });

  const noteContent = $derived<JSONContent | null>(
    note.length === 0
      ? null
      : { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: note }] }] },
  );

  const kickoff = $derived<Kickoff>({
    eventId: "kickoff-story",
    postId: STORY_POST.id,
    startedAt: STARTED_AT,
    requester: REQUESTERS[requester],
    source: SOURCES[source],
    model: recordedModel ? MODELS[agent] : null,
    note: noteContent,
  });
</script>

<div class="bg-background text-foreground p-4">
  <ExecuteKickoffRow
    {kickoff}
    startedWith={kickoffStartedWith({
      kickoff,
      conversationType: "claudeCode",
      firstReply: FIRST_REPLY,
    })}
  />
</div>
