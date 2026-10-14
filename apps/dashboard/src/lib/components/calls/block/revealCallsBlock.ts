import { expandCollapsibleBlock, openCollapsibleBlock } from "./collapsibleBlockState.svelte";

export const CALLS_BLOCK_ID = "calls-block";

const REVEAL_TIMEOUT_MS = 10_000;

interface RevealCallOptions {
  postId: string;
  callId: string;
}

const revealTarget = (callId: string) => {
  const card = document.querySelector(`[data-call-id="${CSS.escape(callId)}"]`);
  if (card) return card;

  const block = document.getElementById(CALLS_BLOCK_ID);

  return block?.querySelector("[data-call-id]") ? block : null;
};

const scrollToCall = (callId: string) => {
  const target = revealTarget(callId);

  target?.scrollIntoView({ block: "center", behavior: "smooth" });

  return target !== null;
};

export const revealCallsBlock = ({ postId, callId }: RevealCallOptions) => {
  openCollapsibleBlock(postId);
  expandCollapsibleBlock(postId);

  if (scrollToCall(callId)) return () => undefined;

  const observer = new MutationObserver(() => {
    if (scrollToCall(callId)) stop();
  });
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
  };
  const timer = setTimeout(stop, REVEAL_TIMEOUT_MS);

  observer.observe(document.body, { childList: true, subtree: true });

  return stop;
};
