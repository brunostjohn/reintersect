import type { ComposerSend } from "$lib/components/agents/useComposerSend.svelte";
import { getContext, setContext } from "svelte";

const COMPOSER_SEND_CONTEXT_KEY = Symbol("agent-composer-send");

export const setComposerSendContext = (composerSend: ComposerSend) =>
  setContext(COMPOSER_SEND_CONTEXT_KEY, composerSend);

export const getComposerSendContext = () =>
  getContext<ComposerSend | undefined>(COMPOSER_SEND_CONTEXT_KEY);
