import { Command as CommandPrimitive } from "bits-ui";
import Root from "$lib/components/ui/command/command.svelte";
import Dialog from "$lib/components/ui/command/command-dialog.svelte";
import Empty from "$lib/components/ui/command/command-empty.svelte";
import Group from "$lib/components/ui/command/command-group.svelte";
import Input from "$lib/components/ui/command/command-input.svelte";
import Item from "$lib/components/ui/command/command-item.svelte";
import LinkItem from "$lib/components/ui/command/command-link-item.svelte";
import List from "$lib/components/ui/command/command-list.svelte";
import Separator from "$lib/components/ui/command/command-separator.svelte";
import Shortcut from "$lib/components/ui/command/command-shortcut.svelte";

const { Loading } = CommandPrimitive;

export type CommandRef = CommandPrimitive.Root;

export {
  Dialog,
  Dialog as CommandDialog,
  Empty,
  Empty as CommandEmpty,
  Group,
  Group as CommandGroup,
  Input,
  Input as CommandInput,
  Item,
  Item as CommandItem,
  LinkItem,
  LinkItem as CommandLinkItem,
  List,
  List as CommandList,
  Loading,
  Loading as CommandLoading,
  Root,
  //
  Root as Command,
  Separator,
  Separator as CommandSeparator,
  Shortcut,
  Shortcut as CommandShortcut,
};
