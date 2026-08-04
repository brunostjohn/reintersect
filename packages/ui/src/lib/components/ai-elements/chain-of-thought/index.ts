import ChainOfThought from "#lib/components/ai-elements/chain-of-thought/ChainOfThought.svelte";
import ChainOfThoughtHeader from "#lib/components/ai-elements/chain-of-thought/ChainOfThoughtHeader.svelte";
import ChainOfThoughtStep from "#lib/components/ai-elements/chain-of-thought/ChainOfThoughtStep.svelte";
import ChainOfThoughtContent from "#lib/components/ai-elements/chain-of-thought/ChainOfThoughtContent.svelte";
import ChainOfThoughtSearchResults from "#lib/components/ai-elements/chain-of-thought/ChainOfThoughtSearchResults.svelte";
import ChainOfThoughtSearchResult from "#lib/components/ai-elements/chain-of-thought/ChainOfThoughtSearchResult.svelte";
import ChainOfThoughtImage from "#lib/components/ai-elements/chain-of-thought/ChainOfThoughtImage.svelte";

export {
  ChainOfThoughtContext,
  getChainOfThoughtContext,
  setChainOfThoughtContext,
} from "#lib/components/ai-elements/chain-of-thought/chain-of-thought-context.svelte.js";

export {
  ChainOfThought,
  ChainOfThoughtHeader,
  ChainOfThoughtStep,
  ChainOfThoughtContent,
  ChainOfThoughtSearchResults,
  ChainOfThoughtSearchResult,
  ChainOfThoughtImage,
  //
  ChainOfThought as Root,
  ChainOfThoughtHeader as Header,
  ChainOfThoughtStep as Step,
  ChainOfThoughtContent as Content,
  ChainOfThoughtSearchResults as SearchResults,
  ChainOfThoughtSearchResult as SearchResult,
  ChainOfThoughtImage as Image,
};
