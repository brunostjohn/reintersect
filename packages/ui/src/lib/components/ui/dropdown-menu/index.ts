import { DropdownMenu as DropdownMenuPrimitive } from "bits-ui";
import CheckboxItem from "#lib/components/ui/dropdown-menu/dropdown-menu-checkbox-item.svelte";
import Content from "#lib/components/ui/dropdown-menu/dropdown-menu-content.svelte";
import GroupHeading from "#lib/components/ui/dropdown-menu/dropdown-menu-group-heading.svelte";
import Item from "#lib/components/ui/dropdown-menu/dropdown-menu-item.svelte";
import Label from "#lib/components/ui/dropdown-menu/dropdown-menu-label.svelte";
import RadioItem from "#lib/components/ui/dropdown-menu/dropdown-menu-radio-item.svelte";
import Separator from "#lib/components/ui/dropdown-menu/dropdown-menu-separator.svelte";
import Shortcut from "#lib/components/ui/dropdown-menu/dropdown-menu-shortcut.svelte";
import SubContent from "#lib/components/ui/dropdown-menu/dropdown-menu-sub-content.svelte";
import SubTrigger from "#lib/components/ui/dropdown-menu/dropdown-menu-sub-trigger.svelte";

const { Sub, Root, Trigger, Group, RadioGroup } = DropdownMenuPrimitive;

export {
  CheckboxItem,
  CheckboxItem as DropdownMenuCheckboxItem,
  Content,
  Content as DropdownMenuContent,
  Group as DropdownMenuGroup,
  Group,
  GroupHeading as DropdownMenuGroupHeading,
  GroupHeading,
  Item as DropdownMenuItem,
  Item,
  Label as DropdownMenuLabel,
  Label,
  RadioGroup as DropdownMenuRadioGroup,
  RadioGroup,
  RadioItem as DropdownMenuRadioItem,
  RadioItem,
  Root as DropdownMenu,
  Root,
  Separator as DropdownMenuSeparator,
  Separator,
  Shortcut as DropdownMenuShortcut,
  Shortcut,
  Sub as DropdownMenuSub,
  Sub,
  SubContent as DropdownMenuSubContent,
  SubContent,
  SubTrigger as DropdownMenuSubTrigger,
  SubTrigger,
  Trigger as DropdownMenuTrigger,
  Trigger,
};
