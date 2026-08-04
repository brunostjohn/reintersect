import Tool from "#lib/components/ai-elements/tool/Tool.svelte";
import ToolContent from "#lib/components/ai-elements/tool/ToolContent.svelte";
import ToolHeader from "#lib/components/ai-elements/tool/ToolHeader.svelte";
import ToolInput from "#lib/components/ai-elements/tool/ToolInput.svelte";
import ToolOutput from "#lib/components/ai-elements/tool/ToolOutput.svelte";

export {
  Tool,
  ToolHeader,
  ToolContent,
  ToolInput,
  ToolOutput,
  //
  Tool as Root,
  ToolHeader as Header,
  ToolContent as Content,
  ToolInput as Input,
  ToolOutput as Output,
};

export {
  ToolClass,
  setToolContext,
  getToolContext,
  type ToolSchema,
  type ToolUIPartType,
  type ToolUIPartState,
} from "#lib/components/ai-elements/tool/tool-context.svelte.js";
