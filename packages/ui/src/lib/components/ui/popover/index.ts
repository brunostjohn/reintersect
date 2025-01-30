import { Popover as PopoverPrimitive } from "bits-ui";
import Content from "./popover-content.svelte";

const { Root } = PopoverPrimitive;
const { Trigger } = PopoverPrimitive;
const { Close } = PopoverPrimitive;

export {
  Root,
  Content,
  Trigger,
  Close,
  //
  Root as Popover,
  Content as PopoverContent,
  Trigger as PopoverTrigger,
  Close as PopoverClose,
};
