import Root from "#lib/components/prompt-kit/tool/Tool.svelte";
import Header from "#lib/components/prompt-kit/tool/ToolHeader.svelte";
import Content from "#lib/components/prompt-kit/tool/ToolContent.svelte";
import Details from "#lib/components/prompt-kit/tool/ToolDetails.svelte";
import Composed from "#lib/components/prompt-kit/tool/ToolComposed.svelte";
import Badge from "#lib/components/prompt-kit/tool/ToolBadge.svelte";

export {
  Root,
  Header,
  Content,
  Details,
  Composed,
  Badge,
  //
  Root as Tool,
  Header as ToolHeader,
  Content as ToolContent,
  Details as ToolDetails,
  Composed as ToolComposed,
  Badge as ToolBadge,
};

export * from "#lib/components/prompt-kit/tool/types.js";
