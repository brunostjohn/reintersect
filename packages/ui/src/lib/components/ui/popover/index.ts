import { Popover as PopoverPrimitive } from "bits-ui";
import Content from "$lib/components/ui/popover/popover-content.svelte";

const { Root, Trigger, Close } = PopoverPrimitive;

export {
  Close,
  Close as PopoverClose,
  Content,
  Content as PopoverContent,
  Root,
  //
  Root as Popover,
  Trigger,
  Trigger as PopoverTrigger,
};
