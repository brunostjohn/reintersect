import type { TiptapController } from "@reintersect/tiptap-svelte";
import type { ConversationEventReply } from "$lib/components/teams/postView/types";
import { m } from "@reintersect/copy/messages";
import { isAgentThread } from "./agentThread";
import { provideReintersectMention } from "./reintersectMention.svelte";

export interface AgentThreadPlaceholderOptions {
  readonly targetId: () => string | null;
  readonly targetReply: () => Pick<ConversationEventReply, "author" | "content"> | null | undefined;
  readonly controller: () => Pick<TiptapController, "refreshDecorations">;
}

export class AgentThreadPlaceholder {
  readonly #agentThread;
  readonly #placeholder;
  #editorPlaceholder: string;

  constructor({ targetId, targetReply, controller }: AgentThreadPlaceholderOptions) {
    const reintersect = provideReintersectMention({ surface: "reply" });

    this.#agentThread = $derived.by(() => {
      const reply = targetReply();
      return reintersect.enabled && targetId() !== null && !!reply && isAgentThread(reply);
    });
    this.#placeholder = $derived.by(() => {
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
    return this.#agentThread ? this.#placeholder : undefined;
  }
}
