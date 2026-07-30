import { Dialog as DialogPrimitive } from "bits-ui";
import Content from "#lib/components/ui/dialog/dialog-content.svelte";
import Description from "#lib/components/ui/dialog/dialog-description.svelte";
import Footer from "#lib/components/ui/dialog/dialog-footer.svelte";
import Header from "#lib/components/ui/dialog/dialog-header.svelte";
import Overlay from "#lib/components/ui/dialog/dialog-overlay.svelte";
import Title from "#lib/components/ui/dialog/dialog-title.svelte";

const { Root, Trigger, Close, Portal } = DialogPrimitive;

export {
  Close,
  Close as DialogClose,
  Content,
  Content as DialogContent,
  Description,
  Description as DialogDescription,
  Footer,
  Footer as DialogFooter,
  Header,
  Header as DialogHeader,
  Overlay,
  Overlay as DialogOverlay,
  Portal,
  Portal as DialogPortal,
  Root,
  //
  Root as Dialog,
  Title,
  Title as DialogTitle,
  Trigger,
  Trigger as DialogTrigger,
};
