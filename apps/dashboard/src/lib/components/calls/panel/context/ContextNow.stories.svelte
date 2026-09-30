<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import {
    ECHO_FIXTURES,
    ECHO_LIST_WITH_ROOM,
    ECHO_MIXED_LIST,
    LONG_ECHO,
  } from "$lib/components/calls/echo/echoFixtures";
  import { PANEL_FLOOR_PX } from "$lib/components/calls/panel/panelSizing";
  import { STORY_DO_ITS } from "$lib/components/calls/stories/liveFixtures";
  import ContextNow from "./ContextNow.svelte";
  import ContextNowPlayground from "./ContextNowPlayground.svelte";
  import { STORY_MIXED_DO_ITS } from "./contextFixtures";

  const missing = [ECHO_FIXTURES.missing];
  const request = [ECHO_FIXTURES.request];
  const phone = { viewport: { value: "mobile1", isRotated: false } };

  const doIt = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Do it" }));
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Context now",
    component: ContextNow,
  });

  const ask = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Ask them to join" }));
  };
</script>

<Story asChild name="Missing">
  <ContextNowPlayground echoes={missing} />
</Story>

<Story asChild name="Missing, asking" play={ask}>
  <ContextNowPlayground echoes={missing} nudge="hang" />
</Story>

<Story asChild name="Missing, asked" play={ask}>
  <ContextNowPlayground echoes={missing} nudge="sent" />
</Story>

<Story asChild name="Missing, already asked" play={ask}>
  <ContextNowPlayground echoes={missing} nudge="already" />
</Story>

<Story asChild name="Missing, couldn't ask" play={ask}>
  <ContextNowPlayground echoes={missing} nudge="failed" />
</Story>

<Story asChild name="Request, do it">
  <ContextNowPlayground echoes={request} />
</Story>

<Story asChild name="Request, starting" play={doIt}>
  <ContextNowPlayground echoes={request} doIt="hang" />
</Story>

<Story asChild name="Request, someone else took it" play={doIt}>
  <ContextNowPlayground echoes={request} doIt="taken" />
</Story>

<Story asChild name="Request, couldn't start" play={doIt}>
  <ContextNowPlayground echoes={request} doIt="failed" />
</Story>

<Story asChild name="Request, no model">
  <ContextNowPlayground echoes={request} doItBlocked={true} />
</Story>

<Story asChild name="Request, running">
  <ContextNowPlayground echoes={request} doIts={[STORY_DO_ITS.running]} />
</Story>

<Story asChild name="Request, done">
  <ContextNowPlayground echoes={request} doIts={[STORY_DO_ITS.done]} />
</Story>

<Story asChild name="Request, failed">
  <ContextNowPlayground echoes={request} doIts={[STORY_DO_ITS.failed]} />
</Story>

<Story asChild name="Request at the panel floor">
  <ContextNowPlayground echoes={request} doIts={[STORY_DO_ITS.running]} width={PANEL_FLOOR_PX} />
</Story>

<Story asChild name="Settled">
  <ContextNowPlayground echoes={[ECHO_FIXTURES.decision]} />
</Story>

<Story asChild name="Commitment">
  <ContextNowPlayground echoes={[ECHO_FIXTURES.commitment]} />
</Story>

<Story asChild name="Past call">
  <ContextNowPlayground echoes={[ECHO_FIXTURES.pastCall]} />
</Story>

<Story asChild name="Kept">
  <ContextNowPlayground echoes={[ECHO_FIXTURES.kept]} />
</Story>

<Story asChild name="Guest">
  <ContextNowPlayground echoes={[ECHO_FIXTURES.guest]} />
</Story>

<Story asChild name="Figure">
  <ContextNowPlayground echoes={[ECHO_FIXTURES.figure]} />
</Story>

<Story asChild name="Consistency">
  <ContextNowPlayground echoes={[ECHO_FIXTURES.consistency]} />
</Story>

<Story asChild name="Consistency at the panel floor">
  <ContextNowPlayground echoes={[ECHO_FIXTURES.consistency]} width={PANEL_FLOOR_PX} />
</Story>

<Story asChild name="Long text wraps">
  <ContextNowPlayground echoes={[LONG_ECHO]} width={PANEL_FLOOR_PX} />
</Story>

<Story asChild name="Every kind">
  <ContextNowPlayground echoes={ECHO_LIST_WITH_ROOM} />
</Story>

<Story asChild name="Long mixed list">
  <ContextNowPlayground echoes={ECHO_MIXED_LIST} doIts={STORY_MIXED_DO_ITS} />
</Story>

<Story asChild name="Long mixed list on a phone" globals={phone}>
  <ContextNowPlayground echoes={ECHO_MIXED_LIST} doIts={STORY_MIXED_DO_ITS} width={320} />
</Story>

<Story asChild name="Missing at the panel floor">
  <ContextNowPlayground echoes={missing} width={PANEL_FLOOR_PX} />
</Story>

<Story asChild name="No echoes renders nothing">
  <ContextNowPlayground echoes={[]} />
</Story>
