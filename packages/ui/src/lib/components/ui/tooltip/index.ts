import { Tooltip as TooltipPrimitive } from "bits-ui";
import Content from "#lib/components/ui/tooltip/tooltip-content.svelte";
import Provider from "#lib/components/ui/tooltip/tooltip-provider.svelte";

const { Root, Trigger, Portal } = TooltipPrimitive;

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
