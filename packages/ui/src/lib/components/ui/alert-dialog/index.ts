import { AlertDialog as AlertDialogPrimitive } from "bits-ui";
import Action from "#lib/components/ui/alert-dialog/alert-dialog-action.svelte";
import Cancel from "#lib/components/ui/alert-dialog/alert-dialog-cancel.svelte";
import Content from "#lib/components/ui/alert-dialog/alert-dialog-content.svelte";
import Description from "#lib/components/ui/alert-dialog/alert-dialog-description.svelte";
import Footer from "#lib/components/ui/alert-dialog/alert-dialog-footer.svelte";
import Header from "#lib/components/ui/alert-dialog/alert-dialog-header.svelte";
import Overlay from "#lib/components/ui/alert-dialog/alert-dialog-overlay.svelte";
import Title from "#lib/components/ui/alert-dialog/alert-dialog-title.svelte";

const { Root, Trigger, Portal } = AlertDialogPrimitive;

export {
  Action,
  Action as AlertDialogAction,
  Cancel,
  Cancel as AlertDialogCancel,
  Content,
  Content as AlertDialogContent,
  Description,
  Description as AlertDialogDescription,
  Footer,
  Footer as AlertDialogFooter,
  Header,
  Header as AlertDialogHeader,
  Overlay,
  Overlay as AlertDialogOverlay,
  Portal,
  Portal as AlertDialogPortal,
  Root,
  //
  Root as AlertDialog,
  Title,
  Title as AlertDialogTitle,
  Trigger,
  Trigger as AlertDialogTrigger,
};
