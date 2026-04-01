import { Tooltip as TooltipPrimitive } from "bits-ui";
import Content from "$lib/components/ui/tooltip/tooltip-content.svelte";

const { Root, Trigger, Provider, Portal } = TooltipPrimitive;

export {
  Content,
  Content as TooltipContent,
  Portal,
  Provider,
  Provider as TooltipProvider,
  Root,
  //
  Root as Tooltip,
  Trigger,
  Trigger as TooltipTrigger,
};
