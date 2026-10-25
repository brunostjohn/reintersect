<script module lang="ts">
  import type { CallCapabilities, CallLocalState } from "$lib/components/calls/room/types";
  import type { CallEndControl } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { STORY_DEVICES } from "$lib/components/calls/stories/fixtures";
  import ControlBar from "./ControlBar.svelte";
  import ControlBarRecordPlayground from "./ControlBarRecordPlayground.svelte";

  const ALL_ON: CallLocalState = {
    identity: "member:self",
    micEnabled: true,
    camEnabled: true,
    screenShareEnabled: false,
    isSpeaking: false,
    noiseFilter: "on",
  };
  const CAPABLE: CallCapabilities = { screenShare: true, speakerSelect: true, noiseFilter: true };
  const noop = () => undefined;
  const LEAVE_ONLY: CallEndControl = {
    offered: false,
    primary: false,
    alone: false,
    pending: false,
  };
  const HOST: CallEndControl = { ...LEAVE_ONLY, offered: true };
  const LAST_MEMBER: CallEndControl = { ...HOST, primary: true };
  const ALONE: CallEndControl = { ...LAST_MEMBER, alone: true };
  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface BarOptions {
    local?: CallLocalState;
    capabilities?: CallCapabilities;
    end?: CallEndControl;
    viewer?: "member" | "guest";
    panelOpen?: boolean;
    phone?: boolean;
    stepOut?: boolean;
    stepOutOpen?: boolean;
  }
  const callbacks = {
    onToggleMic: noop,
    onToggleCamera: noop,
    onToggleScreenShare: noop,
    onTogglePanel: noop,
    onOpenPeople: noop,
    onSwitchDevice: noop,
    onNoiseFilter: noop,
    onLeave: noop,
    onEnd: noop,
  };

  const press =
    (label: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      await userEvent.click(await within(canvasElement).findByLabelText(label));
    };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Control bar",
    component: ControlBar,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet bar(options: BarOptions)}
  <CallStoryFrame class="flex h-64 items-end justify-center p-6">
    <ControlBar
      local={options.local ?? ALL_ON}
      devices={STORY_DEVICES}
      capabilities={options.capabilities ?? CAPABLE}
      end={options.end ?? LEAVE_ONLY}
      viewer={options.viewer ?? "member"}
      panelOpen={options.panelOpen ?? false}
      phone={options.phone ?? false}
      onStepOut={options.stepOut ? noop : undefined}
      stepOutOpen={options.stepOutOpen ?? false}
      {...callbacks}
    />
  </CallStoryFrame>
{/snippet}

<Story asChild name="All on">{@render bar({})}</Story>

<Story asChild name="Mic off"> {@render bar({ local: { ...ALL_ON, micEnabled: false } })} </Story>

<Story asChild name="Mic and camera off">
  {@render bar({ local: { ...ALL_ON, micEnabled: false, camEnabled: false } })}
</Story>

<Story asChild name="Sharing">
  {@render bar({ local: { ...ALL_ON, screenShareEnabled: true }, panelOpen: true })}
</Story>

<Story asChild name="No screen share capability">
  {@render bar({
    capabilities: { screenShare: false, speakerSelect: false, noiseFilter: false },
    local: { ...ALL_ON, noiseFilter: "unsupported" },
  })}
</Story>

<Story asChild name="Guest">{@render bar({ viewer: "guest" })}</Story>

<Story asChild name="Host">{@render bar({ end: HOST })}</Story>

<Story asChild name="Last member">{@render bar({ end: LAST_MEMBER })}</Story>

<Story asChild name="Last member alone">{@render bar({ end: ALONE })}</Story>

<Story asChild name="Last member ending">
  {@render bar({ end: { ...ALONE, pending: true } })}
</Story>

<Story asChild name="Phone" globals={{ viewport: { value: "mobile1", isRotated: false } }}>
  {@render bar({ phone: true, end: HOST })}
</Story>

<Story
  asChild
  name="Phone last member"
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
>
  {@render bar({ phone: true, end: LAST_MEMBER })}
</Story>

<Story
  asChild
  name="Phone last member ending"
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
>
  {@render bar({ phone: true, end: { ...LAST_MEMBER, pending: true } })}
</Story>

<Story asChild name="Phone muted" globals={{ viewport: { value: "mobile1", isRotated: false } }}>
  {@render bar({ phone: true, local: { ...ALL_ON, micEnabled: false, camEnabled: false } })}
</Story>

<Story
  asChild
  name="Step out in the leave menu"
  play={async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByLabelText("Leave options"));
  }}
>
  {@render bar({ stepOut: true, end: HOST })}
</Story>

<Story asChild name="Step out picker open">
  {@render bar({ stepOut: true, stepOutOpen: true })}
</Story>

<Story
  asChild
  name="Phone with step out"
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
>
  {@render bar({ phone: true, stepOut: true })}
</Story>

<Story
  asChild
  name="Phone step out picker"
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
>
  {@render bar({ phone: true, stepOut: true, stepOutOpen: true })}
</Story>

<Story asChild name="Last member leave menu" play={press("Leave options")}>
  {@render bar({ stepOut: true, end: LAST_MEMBER })}
</Story>

<Story asChild name="Phone more drawer" globals={PHONE} play={press("More")}>
  <ControlBarRecordPlayground>
    {@render bar({ phone: true, end: LAST_MEMBER })}
  </ControlBarRecordPlayground>
</Story>

<Story asChild name="Phone more drawer without quoting" globals={PHONE} play={press("More")}>
  {@render bar({ phone: true, end: HOST })}
</Story>

<Story asChild name="Phone leave drawer" globals={PHONE} play={press("Leave the call")}>
  {@render bar({ phone: true, stepOut: true, end: HOST })}
</Story>
