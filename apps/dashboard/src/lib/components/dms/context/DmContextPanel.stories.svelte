<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor } from "storybook/test";
  import DmContextPlayground from "./DmContextPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Context panel",
    component: DmContextPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const sectionsIn = (root: ParentNode) =>
    Array.from(root.querySelectorAll<HTMLElement>("[data-dm-context-section]")).map(
      (section) => section.dataset.dmContextSection,
    );

  const SUBTITLES =
    "[data-dm-context-row-line], [data-dm-context-promise-due], [data-dm-context-promise-line]";

  const subtitlesClearTheirGlyph = (root: ParentNode) => {
    const rows = Array.from(
      root.querySelectorAll<HTMLElement>("[data-dm-context-row], [data-dm-context-promise]"),
    ).filter((row) => row.querySelector(SUBTITLES) !== null);

    expect(rows.length).toBeGreaterThan(0);

    for (const row of rows) {
      const lead = row.querySelector("[data-dm-context-row-lead]")?.getBoundingClientRect();
      const subtitle = row.querySelector(SUBTITLES)?.getBoundingClientRect();

      expect(subtitle?.left).toBeGreaterThanOrEqual(lead?.right ?? Number.POSITIVE_INFINITY);
    }
  };

  const showsEverySection = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () =>
        expect(sectionsIn(canvasElement)).toEqual([
          "call",
          "promises",
          "waiting",
          "decisions",
          "agentChats",
          "circles",
          "memory",
        ]),
      SETTLE,
    );
    expect(canvasElement.querySelectorAll('[data-dm-context-promise="mine"] button')).toHaveLength(
      2,
    );
    expect(canvasElement.querySelector('[data-dm-context-promise="theirs"] button')).toBeNull();
    expect(canvasElement.querySelectorAll('[data-dm-context-promise-due="past"]')).toHaveLength(2);
    expect(canvasElement.querySelectorAll('[data-dm-context-promise-due="ahead"]')).toHaveLength(1);
    subtitlesClearTheirGlyph(canvasElement);
  };

  const showsOnlyWhatExists = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(sectionsIn(canvasElement)).toEqual(["call", "promises", "circles"]),
      SETTLE,
    );
  };

  const showsOneQuietLine = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelector('[data-dm-context-state="ready"]')).not.toBeNull(),
      SETTLE,
    );
    expect(sectionsIn(canvasElement)).toEqual([]);
  };

  const showsNoPanelControls = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(canvasElement.textContent).toContain("Alex Morgan"), SETTLE);
    expect(canvasElement.querySelector("[data-dm-context-toggle]")).toBeNull();
    expect(canvasElement.querySelector("[data-pane-resizer]")).toBeNull();
    expect(canvasElement.querySelector("[data-dm-context-pane]")).toBeNull();
    expect(canvasElement.querySelector("[data-status-chip]")).toBeNull();
  };

  const showsProfileHeaderFirst = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelector("[data-dm-profile-header]")).not.toBeNull(),
      SETTLE,
    );

    const header = canvasElement.querySelector("[data-dm-profile-header]");
    const ordered = Array.from(
      canvasElement.querySelectorAll("[data-dm-profile-header], [data-dm-context-section]"),
    );

    expect(header?.querySelector('[data-member-profile="banner"]')).not.toBeNull();
    expect(header?.querySelectorAll("[data-profile-link]")).toHaveLength(3);
    expect(header?.querySelector('[data-profile-contact="email"]')).not.toBeNull();
    expect(ordered[0]?.hasAttribute("data-dm-profile-header")).toBe(true);
    expect(ordered.length).toBeGreaterThan(1);
  };

  const showsCompactHeader = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () =>
        expect(
          canvasElement.querySelector('[data-dm-profile-header] [data-member-profile="compact"]'),
        ).not.toBeNull(),
      SETTLE,
    );
  };

  const SHARED_CIRCLES_SHOWN = 5;

  const circlesSection = (canvasElement: HTMLElement) =>
    canvasElement.ownerDocument.body.querySelector<HTMLElement>(
      '[data-dm-context-section="circles"]',
    );

  const circleRows = (section: HTMLElement | null) =>
    section?.querySelectorAll("[data-dm-context-row]").length ?? 0;

  const showsSharedCircles =
    (total: number) =>
    async ({ canvasElement }: PlayContext) => {
      const section = await waitFor(() => {
        const found = circlesSection(canvasElement);

        expect(found).not.toBeNull();

        return found;
      }, SETTLE);
      const more = section?.querySelector<HTMLButtonElement>("[data-dm-context-more]") ?? null;

      expect(circleRows(section)).toBe(Math.min(total, SHARED_CIRCLES_SHOWN));
      expect(section?.querySelector("[data-dm-context-count]")).toHaveTextContent(String(total));

      if (total <= SHARED_CIRCLES_SHOWN) {
        expect(more).toBeNull();
        return;
      }

      expect(more).toHaveTextContent(
        m.dm_context_show_more({ count: total - SHARED_CIRCLES_SHOWN }),
      );
    };

  const expandsSharedCircles = async ({ canvasElement }: PlayContext) => {
    await showsSharedCircles(12)({ canvasElement });

    const section = circlesSection(canvasElement);
    const more = section?.querySelector<HTMLButtonElement>("[data-dm-context-more]");

    if (!more) return;

    await userEvent.click(more);
    await waitFor(() => expect(circleRows(section)).toBe(12));
    expect(more).toHaveAttribute("aria-expanded", "true");
    expect(more).toHaveTextContent(m.dm_context_show_less());

    await userEvent.click(more);
    await waitFor(() => expect(circleRows(section)).toBe(SHARED_CIRCLES_SHOWN));
    expect(more).toHaveAttribute("aria-expanded", "false");
  };

  const opensAsADrawer = async () => {
    await waitFor(
      () =>
        expect(
          document.body.querySelector("[data-dm-context-drawer] [data-dm-context]"),
        ).not.toBeNull(),
      SETTLE,
    );
  };
</script>

<Story name="Loading" args={{ panel: "loading", theme: "dark" }} />

<Story name="Loading, light" args={{ panel: "loading", theme: "light" }} />

<Story name="Error" args={{ panel: "error", theme: "dark" }} />

<Story name="Error, phone" args={{ panel: "error", theme: "dark" }} globals={PHONE} />

<Story
  name="Empty, nothing shared yet"
  args={{ panel: "empty", waitingOn: "nobody", theme: "dark" }}
  play={showsOneQuietLine}
/>

<Story
  name="Empty, light"
  args={{ panel: "empty", waitingOn: "nobody", theme: "light" }}
  play={showsOneQuietLine}
/>

<Story name="Populated, dark" args={{ theme: "dark" }} play={showsEverySection} />

<Story name="Populated, light" args={{ theme: "light" }} />

<Story
  name="Profile header with a banner, dark"
  args={{ profile: "banner", theme: "dark" }}
  play={showsProfileHeaderFirst}
/>

<Story
  name="Profile header with a banner, light"
  args={{ profile: "banner", theme: "light" }}
  play={showsProfileHeaderFirst}
/>

<Story
  name="Profile header without a banner"
  args={{ profile: "compact", waitingOn: "partner", theme: "dark" }}
  play={showsCompactHeader}
/>

<Story
  name="Profile header, nothing shared yet"
  args={{ panel: "empty", profile: "banner", waitingOn: "nobody", theme: "dark" }}
/>

<Story
  name="Profile header, phone drawer"
  args={{ profile: "banner", theme: "dark" }}
  globals={PHONE}
  play={opensAsADrawer}
/>

<Story
  name="Only some sections"
  args={{ panel: "partial", waitingOn: "partner", theme: "dark" }}
  play={showsOnlyWhatExists}
/>

<Story name="Closed" args={{ startOpen: false, theme: "dark" }} />

<Story
  name="Circle chat off"
  args={{ enabled: false, theme: "dark" }}
  play={showsNoPanelControls}
/>

<Story name="Done and Drop fail" args={{ failActions: true, theme: "dark" }} />

<Story name="Phone drawer" args={{ theme: "dark" }} globals={PHONE} play={opensAsADrawer} />

<Story name="Phone, closed" args={{ startOpen: false, theme: "dark" }} globals={PHONE} />

<Story
  name="Circles you're both in, 3"
  args={{ sharedCircles: 3, theme: "dark" }}
  play={showsSharedCircles(3)}
/>

<Story
  name="Circles you're both in, 5"
  args={{ sharedCircles: 5, theme: "dark" }}
  play={showsSharedCircles(5)}
/>

<Story
  name="Circles you're both in, 12"
  args={{ sharedCircles: 12, theme: "dark" }}
  play={showsSharedCircles(12)}
/>

<Story
  name="Circles you're both in, 12, light"
  args={{ sharedCircles: 12, theme: "light" }}
  play={showsSharedCircles(12)}
/>

<Story
  name="Circles you're both in, 12, expanded"
  args={{ sharedCircles: 12, theme: "dark" }}
  play={expandsSharedCircles}
/>

<Story
  name="Circles you're both in, 12, phone"
  args={{ sharedCircles: 12, theme: "dark" }}
  globals={PHONE}
  play={showsSharedCircles(12)}
/>
