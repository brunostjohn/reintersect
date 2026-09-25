<script lang="ts">
  import type { SuperForm } from "sveltekit-superforms";
  import type { AppStreamFieldValues } from "./appStreamFormSchema";
  import { m } from "@reintersect/copy/messages";
  import { Form, Select } from "@reintersect/ui";
  import { Schema } from "effect";
  import { AppStreamDeliverySchema } from "./appStreamFormSchema";

  interface Props {
    form: SuperForm<AppStreamFieldValues>;
    disabled: boolean;
  }

  const { form, disabled }: Props = $props();

  const DELIVERY_LABELS = {
    digest: m.settings_circle_apps_delivery_digest(),
    instant: m.settings_circle_apps_delivery_instant(),
  } as const;
  const isDelivery = Schema.is(AppStreamDeliverySchema);

  // svelte-ignore state_referenced_locally
  const { form: formData } = form;

  const setDelivery = (value: string) => {
    if (isDelivery(value)) $formData.delivery = value;
  };
</script>

<Form.Field {form} name="delivery">
  <Form.Control>
    {#snippet children({ props })}
      <Form.Label>{m.settings_circle_apps_delivery_label()}</Form.Label>
      <Select.Root type="single" value={$formData.delivery} onValueChange={setDelivery} {disabled}>
        <Select.Trigger {...props}>{DELIVERY_LABELS[$formData.delivery]}</Select.Trigger>
        <Select.Content>
          {@render deliveryOption("digest", m.settings_circle_apps_delivery_digest_description())}
          {@render deliveryOption("instant", m.settings_circle_apps_delivery_instant_description())}
        </Select.Content>
      </Select.Root>
    {/snippet}
  </Form.Control>
</Form.Field>

{#snippet deliveryOption(value: keyof typeof DELIVERY_LABELS, description: string)}
  <Select.Item {value} label={DELIVERY_LABELS[value]}>
    <span class="flex flex-col gap-0.5 text-left">
      <span>{DELIVERY_LABELS[value]}</span>
      <span class="text-xs text-muted-foreground">{description}</span>
    </span>
  </Select.Item>
{/snippet}
