// Main components
import OpenIn from "#lib/components/ai-elements/open-in-chat/OpenIn.svelte";
import OpenInContent from "#lib/components/ai-elements/open-in-chat/OpenInContent.svelte";
import OpenInItem from "#lib/components/ai-elements/open-in-chat/OpenInItem.svelte";
import OpenInLabel from "#lib/components/ai-elements/open-in-chat/OpenInLabel.svelte";
import OpenInSeparator from "#lib/components/ai-elements/open-in-chat/OpenInSeparator.svelte";
import OpenInTrigger from "#lib/components/ai-elements/open-in-chat/OpenInTrigger.svelte";

// Provider-specific components
import OpenInChatGPT from "#lib/components/ai-elements/open-in-chat/OpenInChatGPT.svelte";
import OpenInClaude from "#lib/components/ai-elements/open-in-chat/OpenInClaude.svelte";
import OpenInT3 from "#lib/components/ai-elements/open-in-chat/OpenInT3.svelte";
import OpenInScira from "#lib/components/ai-elements/open-in-chat/OpenInScira.svelte";
import OpenInV0 from "#lib/components/ai-elements/open-in-chat/OpenInV0.svelte";

// Icon components
import GitHubIcon from "#lib/components/ai-elements/open-in-chat/GitHubIcon.svelte";
import SciraIcon from "#lib/components/ai-elements/open-in-chat/SciraIcon.svelte";
import ChatGPTIcon from "#lib/components/ai-elements/open-in-chat/ChatGPTIcon.svelte";
import ClaudeIcon from "#lib/components/ai-elements/open-in-chat/ClaudeIcon.svelte";
import V0Icon from "#lib/components/ai-elements/open-in-chat/V0Icon.svelte";

// Context
export {
  createOpenInContext,
  getOpenInContext,
  providers,
  type OpenInContextType,
  type ProviderConfig,
} from "#lib/components/ai-elements/open-in-chat/open-in-context.svelte.js";

export {
  OpenIn,
  OpenInContent,
  OpenInItem,
  OpenInLabel,
  OpenInSeparator,
  OpenInTrigger,
  //
  OpenIn as Root,
  OpenInTrigger as Trigger,
  OpenInContent as Content,
  OpenInItem as Item,
  OpenInLabel as Label,
  OpenInSeparator as Separator,
  //
  OpenInChatGPT,
  OpenInClaude,
  OpenInT3,
  OpenInScira,
  OpenInV0,
  //
  GitHubIcon,
  SciraIcon,
  ChatGPTIcon,
  ClaudeIcon,
  V0Icon,
};
