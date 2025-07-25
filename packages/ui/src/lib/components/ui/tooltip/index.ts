import { Tooltip as TooltipPrimitive } from "bits-ui";
import Content from "./tooltip-content.svelte";

const { Root } = TooltipPrimitive;
const { Trigger } = TooltipPrimitive;
const { Provider } = TooltipPrimitive;
const { Portal } = TooltipPrimitive;

export {
  Root,
  Trigger,
  Content,
  Provider,
  Portal,
  //
  Root as Tooltip,
  Content as TooltipContent,
  Trigger as TooltipTrigger,
  Provider as TooltipProvider,
};
