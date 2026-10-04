<script lang="ts">
  import type { TiptapController } from "@reintersect/tiptap-svelte";
  import type { ConnectComposerLock } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    controller: TiptapController;
    workspace: string;
    internal?: boolean;
    lock?: ConnectComposerLock;
    agentAnswered?: boolean;
  }

  const { controller, workspace, internal = false, lock, agentAnswered = false }: Props = $props();

  const id = $props.id();
  const agentNoun = useAgentNoun();
  const notice = $derived.by(() => {
    if (lock === "agent") return m.connect_composer_agent_description();
    if (lock === "mention") return m.connect_composer_mention_description();
    if (internal && agentAnswered) {
      return m.connect_composer_agent_thread_internal({ noun: agentNoun.lower });
    }
    if (internal || lock === "internal") return m.connect_composer_internal_description();
    if (agentAnswered) {
      return m.connect_composer_agent_thread_shared({ workspace, noun: agentNoun.lower });
    }

    return m.connect_composer_notice({ workspace });
  });

  $effect(() => {
    if (!controller.isAttached) return;

    const editable = controller.editor.view.dom;
    editable.setAttribute("aria-describedby", id);
    return () => editable.removeAttribute("aria-describedby");
  });
</script>

<p {id} class="sr-only" role="status" aria-atomic="true">{notice}</p>
