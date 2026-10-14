<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChatCallEventRowPlayground from "./ChatCallEventRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Call event row",
    component: ChatCallEventRowPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Planned for later, by you" args={{ title: "Launch check-in" }} />

<Story name="Planned for later, by the other person" args={{ byViewer: false }} />

<Story
  name="Planned by the other person, you said going"
  args={{ byViewer: false, answer: "going", title: "Launch check-in" }}
/>

<Story
  name="Planned by you, they can't make it"
  args={{ answer: "declined", title: "Launch check-in" }}
/>

<Story name="Planned for tomorrow" args={{ startsInMinutes: 26 * 60 }} />

<Story name="Planned, starting soon" args={{ startsInMinutes: 8, title: "Launch check-in" }} />

<Story name="Planned, still loading" args={{ loaded: false }} />

<Story name="Planned, someone joined" args={{ status: "live", title: "Launch check-in" }} />

<Story name="Planned, cancelled" args={{ status: "cancelled", title: "Launch check-in" }} />

<Story
  name="Planned, nobody joined"
  args={{ status: "cancelled", nobodyJoined: true, title: "Launch check-in" }}
/>

<Story
  name="Planned by the other person, still loading"
  args={{ byViewer: false, loaded: false }}
/>

<Story name="Ringing" args={{ phase: "started" }} />

<Story name="Live" args={{ phase: "started", status: "live" }} />

<Story name="Ended" args={{ phase: "ended", status: "ended", durationSeconds: 1260 }} />

<Story name="No answer" args={{ phase: "missed", status: "ended" }} />

<Story name="Missed" args={{ phase: "missed", status: "ended", byViewer: false }} />

<Story
  name="Declined"
  args={{ phase: "ended", status: "ended", ringOutcome: "declined", byViewer: false }}
/>

<Story
  name="Recap"
  args={{
    phase: "recap",
    status: "ended",
    headline: "Go for Tuesday; the demo cut ships at 1:25",
  }}
/>

<Story name="Planned for later, light" args={{ title: "Launch check-in", theme: "light" }} />

<Story name="Planned, starting soon, light" args={{ startsInMinutes: 8, theme: "light" }} />

<Story name="Planned for later, phone" globals={PHONE} args={{ title: "Launch check-in" }} />

<Story
  name="Planned by the other person, phone"
  globals={PHONE}
  args={{ byViewer: false, startsInMinutes: 8 }}
/>

<Story
  name="Planned, starting soon, narrow container"
  args={{ startsInMinutes: 8, title: "Launch check-in", width: "narrow" }}
/>
