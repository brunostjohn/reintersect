import { ScrollArea as ScrollAreaPrimitive } from "bits-ui";
import Root from "#lib/components/ui/scroll-area/scroll-area.svelte";
import Scrollbar from "#lib/components/ui/scroll-area/scroll-area-scrollbar.svelte";

const { Root: PrimitiveRoot, Viewport } = ScrollAreaPrimitive;

export {
  PrimitiveRoot,
  Root,
  //,
  Root as ScrollArea,
  Scrollbar,
  Scrollbar as ScrollAreaScrollbar,
  Viewport,
};
