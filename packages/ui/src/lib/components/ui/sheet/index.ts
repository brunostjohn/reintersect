import { Dialog as SheetPrimitive } from "bits-ui";
import Content from "#lib/components/ui/sheet/sheet-content.svelte";
import Description from "#lib/components/ui/sheet/sheet-description.svelte";
import Footer from "#lib/components/ui/sheet/sheet-footer.svelte";
import Header from "#lib/components/ui/sheet/sheet-header.svelte";
import Overlay from "#lib/components/ui/sheet/sheet-overlay.svelte";
import Title from "#lib/components/ui/sheet/sheet-title.svelte";

const { Root, Close, Trigger, Portal } = SheetPrimitive;

export {
  Close,
  Close as SheetClose,
  Content,
  Content as SheetContent,
  Description,
  Description as SheetDescription,
  Footer,
  Footer as SheetFooter,
  Header,
  Header as SheetHeader,
  Overlay,
  Overlay as SheetOverlay,
  Portal,
  Portal as SheetPortal,
  Root,
  //
  Root as Sheet,
  Title,
  Title as SheetTitle,
  Trigger,
  Trigger as SheetTrigger,
};
