<script lang="ts">
  import type { SuperForm } from "sveltekit-superforms";
  import type { AppStreamFieldValues } from "./appStreamFormSchema";
  import { Form, Select } from "@reintersect/ui";
  import { Schema } from "effect";
  import { AppStreamDeliverySchema } from "./appStreamFormSchema";

  interface Props {
    form: SuperForm<AppStreamFieldValues>;
    disabled: boolean;
  }

  const { form, disabled }: Props = $props();

  const DELIVERY_LABELS = { digest: "Digest", instant: "Instant" } as const;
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
      <Form.Label>Delivery</Form.Label>
      <Select.Root type="single" value={$formData.delivery} onValueChange={setDelivery} {disabled}>
        <Select.Trigger {...props}>{DELIVERY_LABELS[$formData.delivery]}</Select.Trigger>
        <Select.Content>
          {@render deliveryOption("digest", "One notification per burst of events")}
          {@render deliveryOption("instant", "A notification for every event")}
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
