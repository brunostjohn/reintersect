import { Select as SelectPrimitive } from "bits-ui";
import Content from "#lib/components/ui/select/select-content.svelte";
import GroupHeading from "#lib/components/ui/select/select-group-heading.svelte";
import Item from "#lib/components/ui/select/select-item.svelte";
import ScrollDownButton from "#lib/components/ui/select/select-scroll-down-button.svelte";
import ScrollUpButton from "#lib/components/ui/select/select-scroll-up-button.svelte";
import Separator from "#lib/components/ui/select/select-separator.svelte";
import Trigger, {
  SELECT_TRIGGER_CLASS,
  SELECT_TRIGGER_ICON_CLASS,
} from "#lib/components/ui/select/select-trigger.svelte";

const { Root, Group } = SelectPrimitive;

export {
  Content,
  Content as SelectContent,
  Group,
  Group as SelectGroup,
  GroupHeading,
  GroupHeading as SelectGroupHeading,
  Item,
  Item as SelectItem,
  Root,
  //
  Root as Select,
  ScrollDownButton,
  ScrollDownButton as SelectScrollDownButton,
  ScrollUpButton,
  ScrollUpButton as SelectScrollUpButton,
  SELECT_TRIGGER_CLASS,
  SELECT_TRIGGER_ICON_CLASS,
  Separator,
  Separator as SelectSeparator,
  Trigger,
  Trigger as SelectTrigger,
};
