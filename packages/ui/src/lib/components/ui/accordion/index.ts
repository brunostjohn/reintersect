import { Accordion as AccordionPrimitive } from "bits-ui";
import Content from "#lib/components/ui/accordion/accordion-content.svelte";
import Item from "#lib/components/ui/accordion/accordion-item.svelte";
import Trigger from "#lib/components/ui/accordion/accordion-trigger.svelte";

const { Root } = AccordionPrimitive;

export {
  Content,
  Content as AccordionContent,
  Item,
  Item as AccordionItem,
  Root,
  //
  Root as Accordion,
  Trigger,
  Trigger as AccordionTrigger,
};
