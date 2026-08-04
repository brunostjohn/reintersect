import Reasoning from "#lib/components/ai-elements/reasoning/Reasoning.svelte";
import ReasoningTrigger from "#lib/components/ai-elements/reasoning/ReasoningTrigger.svelte";
import ReasoningContent from "#lib/components/ai-elements/reasoning/ReasoningContent.svelte";
import Response from "#lib/components/ai-elements/reasoning/Response.svelte";
export * from "#lib/components/ai-elements/reasoning/reasoning-context.svelte.js";

export {
  Reasoning,
  ReasoningTrigger,
  ReasoningContent,
  Response,
  //
  Reasoning as Root,
  ReasoningTrigger as Trigger,
  ReasoningContent as Content,
};
