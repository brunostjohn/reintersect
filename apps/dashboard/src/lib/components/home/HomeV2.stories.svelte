<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import HomeV2Playground from "./HomeV2Playground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Home/Home v2",
    component: HomeV2Playground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const SETTLE = { timeout: 6000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const briefIs =
    (status: "ready" | "pending") =>
    async ({ canvasElement }: PlayContext) => {
      await waitFor(
        () => expect(canvasElement.querySelector(`[data-home-brief="${status}"]`)).not.toBeNull(),
        SETTLE,
      );
    };

  const lineOf = (canvasElement: HTMLElement, id: string) =>
    waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(`[data-home-line="${id}"]`);

      expect(found).not.toBeNull();

      return found as HTMLElement;
    }, SETTLE);

  const sourceLinksOf = (line: HTMLElement) =>
    waitFor(() => {
      const links = [...line.querySelectorAll<HTMLAnchorElement>("[data-home-source] a")];

      expect(links.length).toBeGreaterThan(0);

      return links;
    }, SETTLE);

  const ownAgentLinesShowNoFace = async ({ canvasElement }: PlayContext) => {
    const own = await lineOf(canvasElement, "brief-agent-changelog");
    const shared = await lineOf(canvasElement, "brief-agent-imports");
    const people = await lineOf(canvasElement, "brief-decided-pricing");

    expect(own.querySelector("[data-line-faces]")).toBeNull();
    expect(own.querySelector("[data-line-meta] button")).not.toBeNull();
    expect(shared.querySelector("[data-line-faces]")).not.toBeNull();
    expect(people.querySelector("[data-line-faces]")).not.toBeNull();
  };

  const sourcesOpenOnDemand = async ({ canvasElement }: PlayContext) => {
    const line = await lineOf(canvasElement, "brief-agent-imports");

    expect(line.querySelector("[data-home-source]")).toBeNull();

    const trigger = line.querySelector<HTMLElement>("[data-line-meta] button");

    if (trigger) await userEvent.click(trigger);
    await waitFor(
      () => expect(line.querySelectorAll("[data-home-source]").length).toBeGreaterThan(0),
      SETTLE,
    );
  };

  const linksGoToTheirPlace = async ({ canvasElement }: PlayContext) => {
    const line = await lineOf(canvasElement, "brief-decided-pricing");
    const circle = line.querySelector<HTMLAnchorElement>("[data-line-circle]");
    const trigger = line.querySelector<HTMLElement>("[data-line-meta] button");

    expect(circle?.getAttribute("href")).toBe("/circles/product");
    expect(trigger?.getAttribute("data-state")).toBe("closed");

    if (circle) await userEvent.click(circle);
    expect(trigger?.getAttribute("data-state")).toBe("closed");
    expect(line.querySelector("[data-home-source]")).toBeNull();

    if (trigger) await userEvent.click(trigger);

    const [inChat] = await sourceLinksOf(line);

    expect(inChat?.getAttribute("href")).toBe("/circles/product#chat-message-pricing-1");

    if (circle) await userEvent.click(circle);
    expect(trigger?.getAttribute("data-state")).toBe("open");

    const unsure = await lineOf(canvasElement, "brief-agreed-webhooks");
    const paneOnly = (await sourceLinksOf(unsure)).at(-1);

    expect(paneOnly?.getAttribute("href")).toBe(
      "/circles/backend/conversation/post-webhooks#reply-message-webhooks-2",
    );

    const agent = await lineOf(canvasElement, "brief-agent-imports");
    const agentTrigger = agent.querySelector<HTMLElement>("[data-line-meta] button");

    if (agentTrigger) await userEvent.click(agentTrigger);

    const [asked, answered] = await sourceLinksOf(agent);

    expect(asked?.getAttribute("href")).toBe("/agents/chat-imports#agent-prompt-event-imports-ask");
    expect(answered?.getAttribute("href")).toBe(
      "/agents/chat-imports#agent-reply-event-imports-reply",
    );
  };

  const caughtUpShows =
    (withRiver: boolean) =>
    async ({ canvasElement }: PlayContext) => {
      const sticker = await waitFor(() => {
        const found = canvasElement.querySelector("[data-home-caught-up]");

        expect(found).not.toBeNull();

        return found as HTMLElement;
      }, SETTLE);

      expect(within(sticker).getByRole("link", { name: m.home_needs_you_open() })).toBeTruthy();
      expect(canvasElement.querySelector("[data-home-needs-you]")).toBeNull();
      expect(canvasElement.querySelector('[data-home-river="earlier"]') !== null).toBe(withRiver);
    };

  const sinceShows =
    (kind: "lines" | "empty") =>
    async ({ canvasElement }: PlayContext) => {
      await waitFor(
        () => expect(canvasElement.querySelector(`[data-home-since="${kind}"]`)).not.toBeNull(),
        SETTLE,
      );
    };
</script>

<Story
  name="Away, brief ready"
  args={{ state: "away", theme: "dark" }}
  play={ownAgentLinesShowNoFace}
/>

<Story
  name="Away, brief ready, light"
  args={{ state: "away", theme: "light" }}
  play={briefIs("ready")}
/>

<Story
  name="Away, messages open on demand"
  args={{ state: "away", theme: "dark" }}
  play={sourcesOpenOnDemand}
/>

<Story
  name="Away, links to the circle and each message"
  args={{ state: "away", theme: "dark" }}
  play={linksGoToTheirPlace}
/>

<Story
  name="Away, template fallback"
  args={{ state: "fallback", theme: "dark" }}
  play={briefIs("ready")}
/>

<Story
  name="Away, template fallback, no outcome lines"
  args={{ state: "fallbackPlain", theme: "dark" }}
  play={briefIs("ready")}
/>

<Story
  name="Away, brief being written"
  args={{ state: "pending", theme: "dark" }}
  play={briefIs("pending")}
/>

<Story
  name="Since you last looked"
  args={{ state: "since", theme: "light" }}
  play={sinceShows("lines")}
/>

<Story name="Nothing new" args={{ state: "empty", theme: "dark" }} play={caughtUpShows(false)} />

<Story
  name="Nothing new, earlier items stay"
  args={{ state: "caughtUp", theme: "dark" }}
  play={caughtUpShows(true)}
/>

<Story name="Loading" args={{ state: "loading", theme: "dark" }} />

<Story name="Error" args={{ state: "error", theme: "light" }} />

<Story name="Phone, away" args={{ state: "away", theme: "dark" }} globals={PHONE} />
