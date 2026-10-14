<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import Billing from "./Billing.svelte";
  import BillingPlayground from "./BillingPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Billing",
    component: Billing,
    parameters: { layout: "fullscreen" },
  });

  const phone = { viewport: { value: "mobile1", isRotated: false } };
  const light = { darkMode: { current: "light" } };
</script>

<Story name="Trial" asChild>
  <BillingPlayground plan="trial"><Billing /></BillingPlayground>
</Story>

<Story name="Cartographer, monthly" asChild>
  <BillingPlayground plan="monthly"><Billing /></BillingPlayground>
</Story>

<Story name="Cartographer, annual" asChild>
  <BillingPlayground plan="annual"><Billing /></BillingPlayground>
</Story>

<Story name="Cancelling" asChild>
  <BillingPlayground plan="cancelling"><Billing /></BillingPlayground>
</Story>

<Story name="Payment failed" asChild>
  <BillingPlayground plan="past_due"><Billing /></BillingPlayground>
</Story>

<Story name="Atelier partner" asChild>
  <BillingPlayground plan="partner"><Billing /></BillingPlayground>
</Story>

<Story name="Checking payment status" asChild>
  <BillingPlayground plan="monthly" status="loading"><Billing /></BillingPlayground>
</Story>

<Story name="Payment status failed" asChild>
  <BillingPlayground plan="monthly" status="error"><Billing /></BillingPlayground>
</Story>

<Story name="Cartographer, light" asChild parameters={light}>
  <BillingPlayground plan="monthly"><Billing /></BillingPlayground>
</Story>

<Story name="Cancelling, light" asChild parameters={light}>
  <BillingPlayground plan="cancelling"><Billing /></BillingPlayground>
</Story>

<Story name="Trial, light" asChild parameters={light}>
  <BillingPlayground plan="trial"><Billing /></BillingPlayground>
</Story>

<Story name="Trial on a phone" asChild globals={phone}>
  <BillingPlayground plan="trial"><Billing /></BillingPlayground>
</Story>

<Story name="Payment failed on a phone" asChild globals={phone}>
  <BillingPlayground plan="past_due"><Billing /></BillingPlayground>
</Story>
