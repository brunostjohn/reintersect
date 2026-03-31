import { ContextMenu as ContextMenuPrimitive } from "bits-ui";
import CheckboxItem from "$lib/components/ui/context-menu/context-menu-checkbox-item.svelte";
import Content from "$lib/components/ui/context-menu/context-menu-content.svelte";
import GroupHeading from "$lib/components/ui/context-menu/context-menu-group-heading.svelte";
import Item from "$lib/components/ui/context-menu/context-menu-item.svelte";
import RadioItem from "$lib/components/ui/context-menu/context-menu-radio-item.svelte";
import Separator from "$lib/components/ui/context-menu/context-menu-separator.svelte";
import Shortcut from "$lib/components/ui/context-menu/context-menu-shortcut.svelte";
import SubContent from "$lib/components/ui/context-menu/context-menu-sub-content.svelte";
import SubTrigger from "$lib/components/ui/context-menu/context-menu-sub-trigger.svelte";

const { Sub } = ContextMenuPrimitive;
const { Root } = ContextMenuPrimitive;
const { Trigger } = ContextMenuPrimitive;
const { Group } = ContextMenuPrimitive;
const { RadioGroup } = ContextMenuPrimitive;

export {
  CheckboxItem,
  CheckboxItem as ContextMenuCheckboxItem,
  Content,
  Content as ContextMenuContent,
  Group,
  Group as ContextMenuGroup,
  GroupHeading,
  GroupHeading as ContextMenuGroupHeading,
  Item,
  Item as ContextMenuItem,
  RadioGroup,
  RadioGroup as ContextMenuRadioGroup,
  RadioItem,
  RadioItem as ContextMenuRadioItem,
  Root,
  //
  Root as ContextMenu,
  Separator,
  Separator as ContextMenuSeparator,
  Shortcut,
  Shortcut as ContextMenuShortcut,
  Sub,
  Sub as ContextMenuSub,
  SubContent,
  SubContent as ContextMenuSubContent,
  SubTrigger,
  SubTrigger as ContextMenuSubTrigger,
  Trigger,
  Trigger as ContextMenuTrigger,
};
