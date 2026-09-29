import type { TiptapController } from "@reintersect/tiptap-svelte";
import type { ConversationEventReply } from "$lib/components/teams/postView/types";
import { m } from "@reintersect/copy/messages";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";
import { isAgentThread } from "./agentThread";
import { provideReintersectMention } from "./reintersectMention.svelte";

type ThreadReply = Pick<ConversationEventReply, "author" | "content">;

export interface AgentThreadPlaceholderOptions {
  readonly targetId: () => string | null;
  readonly targetReply: () => ThreadReply | null | undefined;
  readonly controller: () => Pick<TiptapController, "refreshDecorations">;
}

export class AgentThreadPlaceholder {
  readonly #agentThread;
  readonly #movedThread;
  readonly #placeholder;
  #editorPlaceholder: string;

  constructor({ targetId, targetReply, controller }: AgentThreadPlaceholderOptions) {
    const reintersect = provideReintersectMention({ surface: "reply" });
    const threadRootId = $derived(reintersect.enabled ? targetId() : null);
    const threadChat = useZeroQuery(() =>
      threadRootId === null ? undefined : queries.ai.threadChat({ replyId: threadRootId }),
    );

    this.#agentThread = $derived.by(() => {
      const reply = targetReply();
      return threadRootId !== null && !!reply && isAgentThread(reply);
    });
    this.#movedThread = $derived(threadRootId !== null && threadChat.current !== undefined);
    this.#placeholder = $derived.by(() => {
      if (this.#movedThread) return m.circles_reply_placeholder_agent_thread_moved();
      if (this.#agentThread && reintersect.modelReady) {
        return m.circles_reply_placeholder_agent_thread();
      }
      if (this.#agentThread) return m.circles_reply_placeholder_agent_thread_no_model();
      return m.circles_reply_placeholder();
    });
    this.#editorPlaceholder = this.#placeholder;

    $effect(() => {
      this.#editorPlaceholder = this.#placeholder;
      controller().refreshDecorations();
    });
  }

  get placeholder() {
    return this.#editorPlaceholder;
  }

  get hint() {
    return this.#agentThread || this.#movedThread ? this.#placeholder : undefined;
  }
}
