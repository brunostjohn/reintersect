<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import { ECHO_FIXTURES, LONG_ECHO } from "$lib/components/calls/echo/echoFixtures";
  import {
    STORY_DO_ITS,
    STORY_LONG_REQUEST,
    STORY_LONG_REQUEST_RUNNING,
  } from "$lib/components/calls/stories/liveFixtures";
  import CallEchoLine from "./CallEchoLine.svelte";
  import CallEchoLinePlayground from "./CallEchoLinePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Echo line",
    component: CallEchoLine,
    parameters: { layout: "fullscreen" },
  });

  const REQUEST = ECHO_FIXTURES.request;

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const PHONE_WIDTH = 320;

  const doIt = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Do it" }));
  };

  const ask = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Ask them to join" }));
  };
</script>

<Story asChild name="Settled">
  <CallEchoLinePlayground echo={ECHO_FIXTURES.decision} />
</Story>

<Story asChild name="Still open">
  <CallEchoLinePlayground echo={ECHO_FIXTURES.commitment} />
</Story>

<Story asChild name="Earlier call">
  <CallEchoLinePlayground echo={ECHO_FIXTURES.pastCall} />
</Story>

<Story asChild name="Kept">
  <CallEchoLinePlayground echo={ECHO_FIXTURES.kept} />
</Story>

<Story asChild name="Missing">
  <CallEchoLinePlayground echo={ECHO_FIXTURES.missing} />
</Story>

<Story asChild name="Missing, asking" play={ask}>
  <CallEchoLinePlayground echo={ECHO_FIXTURES.missing} nudge="hang" />
</Story>

<Story asChild name="Missing, asked" play={ask}>
  <CallEchoLinePlayground echo={ECHO_FIXTURES.missing} nudge="sent" />
</Story>

<Story asChild name="Missing, already asked" play={ask}>
  <CallEchoLinePlayground echo={ECHO_FIXTURES.missing} nudge="already" />
</Story>

<Story asChild name="Missing, couldn't ask" play={ask}>
  <CallEchoLinePlayground echo={ECHO_FIXTURES.missing} nudge="failed" />
</Story>

<Story asChild name="Missing on a phone" globals={PHONE}>
  <CallEchoLinePlayground echo={ECHO_FIXTURES.missing} width={PHONE_WIDTH} />
</Story>

<Story asChild name="Request, do it">
  <CallEchoLinePlayground echo={REQUEST} />
</Story>

<Story asChild name="Request, starting" play={doIt}>
  <CallEchoLinePlayground echo={REQUEST} doIt="hang" />
</Story>

<Story asChild name="Request, someone else took it" play={doIt}>
  <CallEchoLinePlayground echo={REQUEST} doIt="taken" />
</Story>

<Story asChild name="Request, couldn't start" play={doIt}>
  <CallEchoLinePlayground echo={REQUEST} doIt="failed" />
</Story>

<Story asChild name="Request, no model">
  <CallEchoLinePlayground echo={REQUEST} doItBlocked={true} />
</Story>

<Story asChild name="Request, running">
  <CallEchoLinePlayground echo={REQUEST} doIts={[STORY_DO_ITS.running]} />
</Story>

<Story asChild name="Request, done">
  <CallEchoLinePlayground echo={REQUEST} doIts={[STORY_DO_ITS.done]} />
</Story>

<Story asChild name="Request, failed">
  <CallEchoLinePlayground echo={REQUEST} doIts={[STORY_DO_ITS.failed]} />
</Story>

<Story asChild name="Request on a phone" globals={PHONE}>
  <CallEchoLinePlayground echo={REQUEST} doIts={[STORY_DO_ITS.running]} width={PHONE_WIDTH} />
</Story>

<Story asChild name="Guest">
  <CallEchoLinePlayground echo={ECHO_FIXTURES.guest} />
</Story>

<Story asChild name="Figure">
  <CallEchoLinePlayground echo={ECHO_FIXTURES.figure} />
</Story>

<Story asChild name="Consistency">
  <CallEchoLinePlayground echo={ECHO_FIXTURES.consistency} />
</Story>

<Story asChild name="Long text">
  <CallEchoLinePlayground echo={LONG_ECHO} />
</Story>

<Story asChild name="On a phone" globals={PHONE}>
  <CallEchoLinePlayground echo={LONG_ECHO} width={PHONE_WIDTH} />
</Story>

<Story asChild name="Long request, running">
  <CallEchoLinePlayground echo={STORY_LONG_REQUEST} doIts={[STORY_LONG_REQUEST_RUNNING]} />
</Story>

<Story asChild name="Settled on a phone" globals={PHONE}>
  <CallEchoLinePlayground echo={ECHO_FIXTURES.decision} width={PHONE_WIDTH} />
</Story>

<Story asChild name="Still open on a phone" globals={PHONE}>
  <CallEchoLinePlayground echo={ECHO_FIXTURES.commitment} width={PHONE_WIDTH} />
</Story>

<Story asChild name="Earlier call on a phone" globals={PHONE}>
  <CallEchoLinePlayground echo={ECHO_FIXTURES.pastCall} width={PHONE_WIDTH} />
</Story>

<Story asChild name="Kept on a phone" globals={PHONE}>
  <CallEchoLinePlayground echo={ECHO_FIXTURES.kept} width={PHONE_WIDTH} />
</Story>

<Story asChild name="Missing, already asked on a phone" globals={PHONE} play={ask}>
  <CallEchoLinePlayground echo={ECHO_FIXTURES.missing} nudge="already" width={PHONE_WIDTH} />
</Story>

<Story asChild name="Request, do it on a phone" globals={PHONE}>
  <CallEchoLinePlayground echo={REQUEST} width={PHONE_WIDTH} />
</Story>

<Story asChild name="Guest on a phone" globals={PHONE}>
  <CallEchoLinePlayground echo={ECHO_FIXTURES.guest} width={PHONE_WIDTH} />
</Story>

<Story asChild name="Figure on a phone" globals={PHONE}>
  <CallEchoLinePlayground echo={ECHO_FIXTURES.figure} width={PHONE_WIDTH} />
</Story>

<Story asChild name="Consistency on a phone" globals={PHONE}>
  <CallEchoLinePlayground echo={ECHO_FIXTURES.consistency} width={PHONE_WIDTH} />
</Story>

<Story asChild name="Long request, running on a phone" globals={PHONE}>
  <CallEchoLinePlayground
    echo={STORY_LONG_REQUEST}
    doIts={[STORY_LONG_REQUEST_RUNNING]}
    width={PHONE_WIDTH}
  />
</Story>

<Story asChild name="Nothing to say">
  <CallEchoLinePlayground />
</Story>

<Story asChild name="Queued">
  <CallEchoLinePlayground queue={true} />
</Story>
