<script lang="ts">
  import Palette from "@lucide/svelte/icons/palette";
  import { m } from "@reintersect/copy/messages";
  import { Card } from "@reintersect/ui";
  import { LaserFlow } from "$lib/components/ui/settings/billing/planCards/laserFlow";
</script>

<Card.Root
  class="dark relative overflow-hidden rounded-xl light:border-0 light:shadow-lg light:ring-1 light:ring-black/10"
>
  <LaserFlow
    class="absolute inset-0"
    verticalBeamOffset={-0.5}
    horizontalBeamOffset={0.35}
    horizontalSizing={0.6}
    fogIntensity={0.5}
    fogScale={0.8}
    color="#9068F7"
  />
  <Card.Header>
    <Card.Title class="flex items-center gap-2">
      <Palette />{m.billing_plan_atelier_title()}
    </Card.Title>
    <Card.Description class="max-w-[65%]">
      {m.billing_plan_atelier_description()}
    </Card.Description>
  </Card.Header>
  <Card.Content> <p class="text-5xl font-bold">{m.billing_plan_atelier_price()}</p> </Card.Content>
  <Card.Footer>
    <p class="text-sm text-primary/50">{m.billing_plan_atelier_footer()}</p>
  </Card.Footer>
</Card.Root>
