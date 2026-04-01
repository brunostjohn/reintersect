import { Menubar as MenubarPrimitive } from "bits-ui";
import Root from "$lib/components/ui/menubar/menubar.svelte";
import CheckboxItem from "$lib/components/ui/menubar/menubar-checkbox-item.svelte";
import Content from "$lib/components/ui/menubar/menubar-content.svelte";
import GroupHeading from "$lib/components/ui/menubar/menubar-group-heading.svelte";
import Item from "$lib/components/ui/menubar/menubar-item.svelte";
import RadioItem from "$lib/components/ui/menubar/menubar-radio-item.svelte";
import Separator from "$lib/components/ui/menubar/menubar-separator.svelte";
import Shortcut from "$lib/components/ui/menubar/menubar-shortcut.svelte";
import SubContent from "$lib/components/ui/menubar/menubar-sub-content.svelte";
import SubTrigger from "$lib/components/ui/menubar/menubar-sub-trigger.svelte";
import Trigger from "$lib/components/ui/menubar/menubar-trigger.svelte";

const { Menu, Group, Sub, RadioGroup } = MenubarPrimitive;

export {
  CheckboxItem,
  CheckboxItem as MenubarCheckboxItem,
  Content,
  Content as MenubarContent,
  Group,
  Group as MenubarGroup,
  GroupHeading,
  GroupHeading as MenubarGroupHeading,
  Item,
  Item as MenubarItem,
  Menu,
  Menu as MenubarMenu,
  RadioGroup,
  RadioGroup as MenubarRadioGroup,
  RadioItem,
  RadioItem as MenubarRadioItem,
  Root,
  //
  Root as Menubar,
  Separator,
  Separator as MenubarSeparator,
  Shortcut,
  Shortcut as MenubarShortcut,
  Sub,
  Sub as MenubarSub,
  SubContent,
  SubContent as MenubarSubContent,
  SubTrigger,
  SubTrigger as MenubarSubTrigger,
  Trigger,
  Trigger as MenubarTrigger,
};
