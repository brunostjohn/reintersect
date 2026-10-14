<script lang="ts">
  import { Resizable } from "@reintersect/ui";
  import PaneMotionGroup from "./PaneMotionGroup.svelte";
  import PaneMotionProbe from "./PaneMotionProbe.test.svelte";
  import { PaneMotion, type PaneMotionDirection } from "./paneMotion.svelte";

  const motion = new PaneMotion();

  export const start = (direction: PaneMotionDirection, contentWidth: number) =>
    motion.start(direction, contentWidth);
  export const finish = () => motion.finish();
</script>

<PaneMotionGroup {motion} onLayoutChange={() => undefined}>
  <Resizable.Pane order={1} defaultSize={70}>
    <PaneMotionProbe />
  </Resizable.Pane>
  <Resizable.Handle />
  <Resizable.Pane order={2} defaultSize={30}>
    <div data-pane-motion-host=""></div>
  </Resizable.Pane>
</PaneMotionGroup>
