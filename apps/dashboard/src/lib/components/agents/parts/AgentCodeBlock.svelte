<script module lang="ts">
  import { Array, Hash } from "effect";
  import { getContext, setContext } from "svelte";

  const CODE_BLOCK_KEYS_CONTEXT_KEY = Symbol("agent-code-block-keys");
  const SIGNATURE_CODE_CHARS = 64;

  type CodeBlockSignature = () => string;

  class CodeBlockKeys {
    #blocks = $state.raw<readonly CodeBlockSignature[]>([]);

    claim(signature: CodeBlockSignature) {
      this.#blocks = [...this.#blocks, signature];
    }

    release(signature: CodeBlockSignature) {
      this.#blocks = Array.filter(this.#blocks, (claimed) => claimed !== signature);
    }

    keyOf(signature: CodeBlockSignature) {
      const current = signature();
      const earlier = Array.takeWhile(this.#blocks, (claimed) => claimed !== signature);
      const occurrence = Array.filter(earlier, (claimed) => claimed() === current).length;

      return `code-${Math.abs(Hash.string(current)).toString(36)}-${occurrence}`;
    }
  }

  export const provideCodeBlockKeys = () =>
    setContext(CODE_BLOCK_KEYS_CONTEXT_KEY, new CodeBlockKeys());
</script>

<script lang="ts">
  import type { StreamdownToken } from "svelte-streamdown";
  import { InteractiveCodeBlock } from "@reintersect/tiptap-svelte";
  import { onDestroy } from "svelte";
  import { useDisclosure } from "$lib/components/agents/disclosure";

  type CodeToken = Extract<StreamdownToken, { type: "code" }>;

  interface Props {
    token: CodeToken;
    id: string;
    streaming?: boolean;
  }

  const { token, streaming = false }: Props = $props();

  const keys = getContext<CodeBlockKeys | undefined>(CODE_BLOCK_KEYS_CONTEXT_KEY);
  const signature = () => `${token.lang ?? ""}\n${token.text.slice(0, SIGNATURE_CODE_CHARS)}`;

  keys?.claim(signature);
  onDestroy(() => keys?.release(signature));

  const disclosure = useDisclosure(() => keys?.keyOf(signature));

  const language = $derived(token.lang?.trim().split(/\s+/)[0]?.toLowerCase() || null);
</script>

<InteractiveCodeBlock
  {language}
  content={token.text}
  {streaming}
  expanded={disclosure.intent}
  onExpandedChange={disclosure.set}
/>
