import { Tabs as TabsPrimitive } from "bits-ui";
import Content from "#lib/components/ui/tabs/tabs-content.svelte";
import List from "#lib/components/ui/tabs/tabs-list.svelte";
import Trigger from "#lib/components/ui/tabs/tabs-trigger.svelte";

const { Root } = TabsPrimitive;

export {
  Content,
  Content as TabsContent,
  List,
  List as TabsList,
  Root,
  //
  Root as Tabs,
  Trigger,
  Trigger as TabsTrigger,
};
