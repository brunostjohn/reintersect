import Root from "#lib/components/prompt-kit/chain-of-thought/ChainOfThought.svelte";
import Item from "#lib/components/prompt-kit/chain-of-thought/ChainOfThoughtItem.svelte";
import Trigger from "#lib/components/prompt-kit/chain-of-thought/ChainOfThoughtTrigger.svelte";
import Content from "#lib/components/prompt-kit/chain-of-thought/ChainOfThoughtContent.svelte";
import Step from "#lib/components/prompt-kit/chain-of-thought/ChainOfThoughtStep.svelte";

export {
  Root,
  Item,
  Trigger,
  Content,
  Step,
  //
  Root as ChainOfThought,
  Item as ChainOfThoughtItem,
  Trigger as ChainOfThoughtTrigger,
  Content as ChainOfThoughtContent,
  Step as ChainOfThoughtStep,
};
