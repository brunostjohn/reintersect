<script lang="ts">
  import Palette from "@lucide/svelte/icons/palette";
  import { Card } from "@reintersect/ui";
  import { LaserFlow } from "$lib/components/ui/settings/billing/planCards/laserFlow";
</script>

<Card.Root
  class="dark relative overflow-hidden light:border-0 light:shadow-lg light:ring-1 light:ring-black/10"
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
    <Card.Title class="flex items-center gap-2"> <Palette />Atelier </Card.Title>
    <Card.Description class="max-w-[65%]">
      Beyond prices. Beyond tiers. Some partnerships transcend terms. The Atelier programme exists
      for those shaping Reintersect itself - by invitation, by trust, by design.
    </Card.Description>
  </Card.Header>
  <Card.Content> <p class="text-5xl font-bold">On us.</p> </Card.Content>
  <Card.Footer> <p class="text-sm text-primary/50">Exempt from billing.</p> </Card.Footer>
</Card.Root>
