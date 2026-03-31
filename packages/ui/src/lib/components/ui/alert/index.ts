import Root from "$lib/components/ui/alert/alert.svelte";
import Description from "$lib/components/ui/alert/alert-description.svelte";
import Title from "$lib/components/ui/alert/alert-title.svelte";

export { type AlertVariant, alertVariants } from "$lib/components/ui/alert/alert.svelte";
export {
  Description,
  Description as AlertDescription,
  Root,
  //
  Root as Alert,
  Title,
  Title as AlertTitle,
};
