import { Tooltip as TooltipPrimitive } from "bits-ui";
import Content from "./tooltip-content.svelte";

const { Root } = TooltipPrimitive;
const { Trigger } = TooltipPrimitive;

export {
  Root,
  Trigger,
  Content,
  //
  Root as Tooltip,
  Content as TooltipContent,
  Trigger as TooltipTrigger,
};
