import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Harness from "$lib/components/agents/mdx/AgentMdxHarness.test.svelte";
import { DASHBOARD_URL } from "$lib/constants";

const fixtures = vi.hoisted(() => ({
  emptyRow: { current: undefined, error: undefined, notFound: true },
  buildQuery: () => ({ table: "team" }),
}));

vi.mock("@reintersect/zero", () => ({
  queries: {
    circles: { byId: fixtures.buildQuery, findBySlug: fixtures.buildQuery },
    people: { person: fixtures.buildQuery },
    posts: { thisPost: fixtures.buildQuery },
  },
}));

vi.mock("@reintersect/zero-svelte", () => ({
  ZERO_CONTEXT_KEY: Symbol("zero"),
  usePrefetch: () => undefined,
  useZero: () => ({ context: { memberId: "01JME" } }),
  useZeroQuery: () => fixtures.emptyRow,
}));

vi.mock("$lib/components/zero", () => ({
  usePrefetch: () => undefined,
  useZero: () => ({ context: { memberId: "01JME" } }),
  useZeroQuery: () => fixtures.emptyRow,
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("$app/paths", () => ({ base: "" }));

class ObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

vi.stubGlobal("ResizeObserver", ObserverStub);
vi.stubGlobal("IntersectionObserver", ObserverStub);

beforeEach(() => {
  cleanup();
});

afterEach(async () => {
  await vi.dynamicImportSettled();
});

describe("MdxBadge", () => {
  it("renders the label as an inline pill inside the sentence", async () => {
    render(Harness, { content: 'Deploys are <Badge label="paused" variant="destructive" /> now.' });

    const pill = await screen.findByText("paused");
    const paragraph = pill.closest("p");

    expect(paragraph?.textContent).toContain("Deploys are");
    expect(paragraph?.textContent).toContain("now.");
  });

  it("falls back to the secondary look on an unknown variant", async () => {
    render(Harness, { content: '<Badge label="odd" variant="sparkly" /> inline.' });

    const pill = await screen.findByText("odd");

    expect(pill.className).toContain("bg-secondary");
  });

  it("renders nothing without a label", () => {
    render(Harness, { content: 'Before <Badge variant="outline" /> after.' });

    expect(document.body.textContent).toContain("Before");
    expect(document.body.textContent).toContain("after.");
    expect(document.querySelector(".rounded-full")).toBeNull();
  });
});

describe("MdxCite", () => {
  const FORTUNE = "https://fortune.com/2026/06/01/anthropic-files-ipo/";

  it("attributes the sentence with a compact web reference chip and no third-party favicon", async () => {
    render(Harness, {
      content: `Anthropic reached a $965B valuation. <Cite url="${FORTUNE}" />`,
    });

    const link = await screen.findByRole("link", { name: /fortune\.com/ });

    expect(link.getAttribute("href")).toBe(FORTUNE);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("data-type")).toBe("externalReference");
    expect(link.getAttribute("data-provider")).toBe("web");
    expect(link.closest("p")?.textContent).toContain("Anthropic reached a $965B valuation.");
    expect(link.className).toContain("notiptap");
    expect(link.textContent?.trim()).toBe("fortune.com");
    expect(document.querySelector('img[src*="google.com"]')).toBeNull();
  });

  it("labels the chip with the page title from the message's web search citations", async () => {
    render(Harness, {
      content: `Claim. <Cite url="${FORTUNE}" />`,
      citations: new Map([
        [
          FORTUNE,
          {
            hostname: "fortune.com",
            url: FORTUNE,
            title: "Anthropic confidentially files for IPO",
            publishedDate: "2026-06-01",
          },
        ],
      ]),
    });

    const link = await screen.findByRole("link", {
      name: /Anthropic confidentially files for IPO/,
    });

    expect(link.textContent?.trim()).toBe("Anthropic confidentially files for IPO");
  });

  it("keeps a plain hostname link for an allowed address that is not a web page", async () => {
    render(Harness, { content: 'Claim. <Cite url="https://reader@example.com/private" />' });

    const link = await screen.findByRole("link", { name: "example.com" });

    expect(link.getAttribute("href")).toBe("https://reader@example.com/private");
    expect(link.getAttribute("data-type")).toBeNull();
    expect(link.hasAttribute("data-agent-citation")).toBe(true);
  });

  it("renders nothing for a url the link policy blocks", async () => {
    render(Harness, { content: 'Before <Cite url="http://insecure.example.com/a" /> after.' });

    await vi.waitFor(() => expect(document.body.textContent).toContain("after."));

    expect(screen.queryByRole("link")).toBeNull();
  });

  it("leaves ordinary markdown links alone", async () => {
    render(Harness, { content: "His [personal site](https://haydenbleasel.com/) links out." });

    const link = await screen.findByRole("link", { name: "personal site" });

    expect(link.querySelector("img")).toBeNull();
    expect(link.className).not.toContain("notiptap");
  });
});

describe("MdxKbd", () => {
  it("renders a kbd chip with mapped glyphs", async () => {
    render(Harness, { content: 'Press <Kbd keys="mod+K" /> to search.' });

    const chip = await vi.waitFor(() => {
      const found = document.querySelector("kbd");

      expect(found).not.toBeNull();

      return found;
    });

    expect(chip?.textContent).toContain("K");
  });
});

describe("MdxButton", () => {
  it("renders an https href as a new-tab link button", async () => {
    render(Harness, {
      content: '<Button href="https://example.com/pr/1" label="Open the PR" />',
    });

    const link = await screen.findByRole("link", { name: /Open the PR/ });

    expect(link.getAttribute("href")).toBe("https://example.com/pr/1");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("renders a button for the configured local dashboard origin", async () => {
    const href = `${DASHBOARD_URL}/circles/general`;

    render(Harness, {
      content: `<Button href="${href}" label="Open General" />`,
    });

    const link = await screen.findByRole("link", { name: /Open General/ });

    expect(link.getAttribute("href")).toBe(href);
  });

  it("degrades a disallowed scheme to plain text", () => {
    render(Harness, { content: '<Button href="javascript:alert(1)" label="Never a button" />' });

    expect(document.body.textContent).toContain("Never a button");
    expect(document.querySelector("a")).toBeNull();
  });
});

describe("MdxPreview", () => {
  it("renders the preview url as a new-tab card with the app name and host", async () => {
    render(Harness, {
      content:
        '<Preview url="https://3000-main-acme-clx123abc456.previews.reintersect.com" name="Storefront" />',
    });

    const link = await screen.findByRole("link", { name: /Storefront/ });

    expect(link.getAttribute("href")).toBe(
      "https://3000-main-acme-clx123abc456.previews.reintersect.com",
    );
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.textContent).toContain("3000-main-acme-clx123abc456.previews.reintersect.com");
  });

  it("degrades a disallowed url to plain text", () => {
    render(Harness, { content: '<Preview url="javascript:alert(1)" name="Never a link" />' });

    expect(document.body.textContent).toContain("Never a link");
    expect(document.querySelector("a")).toBeNull();
  });
});

describe("MdxCard", () => {
  it("renders title, description, and markdown children", async () => {
    render(Harness, {
      content:
        '<Card title="Rollout status" description="This week">\nThe **beta flag** goes away on Friday.\n</Card>',
    });

    await screen.findByText("Rollout status");

    expect(screen.getByText("This week")).not.toBeNull();
    expect(screen.getByText("beta flag").tagName).toBe("STRONG");
  });

  it("hosts nested inline tags inside its children", async () => {
    render(Harness, {
      content: '<Card title="Release gate">\nStaging is <Badge label="green" /> today.\n</Card>',
    });

    await screen.findByText("Release gate");

    expect(screen.getByText("green")).not.toBeNull();
  });
});

describe("MdxDetails", () => {
  it("starts collapsed with the summary visible", async () => {
    render(Harness, {
      content: '<Details title="The full backoff math">\nEach attempt doubles.\n</Details>',
    });

    await screen.findByText("The full backoff math");
    const details = document.querySelector("details");

    expect(details?.open).toBe(false);
  });

  it("starts expanded with open set", async () => {
    render(Harness, {
      content: '<Details title="Expanded" open={true}>\nVisible immediately.\n</Details>',
    });

    await screen.findByText("Expanded");

    expect(document.querySelector("details")?.open).toBe(true);
  });
});

describe("MdxSteps", () => {
  it("renders one list item per step with titles", async () => {
    render(Harness, {
      content:
        '<Steps>\n<Step title="Create the branch">\nBranch from dev.\n</Step>\n<Step title="Run the checks">\nTypecheck first.\n</Step>\n</Steps>',
    });

    await screen.findByText("Create the branch");
    const items = document.querySelectorAll("ol > li");

    expect(items).toHaveLength(2);
    expect(screen.getByText("Run the checks")).not.toBeNull();
  });
});

describe("MdxStats", () => {
  it("renders a tile per stat and colors deltas by sign", async () => {
    render(Harness, {
      content:
        '<Stats>\n<Stat label="Open PRs" value="14" />\n<Stat label="Cycle time" value="2.1d" delta="-18%" />\n<Stat label="Deploys" value="9" delta="+3" />\n</Stats>',
    });

    await screen.findByText("Open PRs");

    expect(screen.getByText("-18%").className).toContain("text-red");
    expect(screen.getByText("+3").className).toContain("text-emerald");
  });

  it("keeps a lone-tilde value from corrupting sibling stats", async () => {
    render(Harness, {
      content:
        '<Stats>\n<Stat label="Existing call sites" value="~69" />\n<Stat label="Call sites to modify" value="0" />\n<Stat label="Production behavior changes" value="0" />\n<Stat label="Primary file" value="1" />\n</Stats>',
    });

    await screen.findByText("~69");

    expect(screen.getByText("Call sites to modify")).not.toBeNull();
    expect(screen.getByText("Production behavior changes")).not.toBeNull();
    expect(screen.getByText("Primary file")).not.toBeNull();

    const strayTilde = [...document.querySelectorAll("p")].some(
      (paragraph) => paragraph.textContent?.trim() === "~",
    );

    expect(strayTilde).toBe(false);
  });
});

describe("MdxGallery", () => {
  const GALLERY =
    '<Gallery>\n<Image src="https://picsum.photos/seed/a/800/600" alt="Desk A" />\n<Image src="https://picsum.photos/seed/b/800/600" alt="Desk B" />\n<Image src="http://insecure.example.com/c.jpg" alt="Dropped" />\n</Gallery>';

  const stubStripWidths = (clientWidth: number, scrollWidth: number) => {
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get: () => clientWidth,
    });
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
      configurable: true,
      get: () => scrollWidth,
    });
  };

  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
    Reflect.deleteProperty(HTMLElement.prototype, "scrollWidth");
  });

  it("renders one zoomable thumbnail per https image child", async () => {
    render(Harness, { content: GALLERY });

    const first = await screen.findByAltText("Desk A");

    expect(first.getAttribute("src")).toBe("https://picsum.photos/seed/a/800/600");
    expect(screen.getByAltText("Desk B")).not.toBeNull();
    expect(screen.queryByAltText("Dropped")).toBeNull();
  });

  it("renders no scroll controls while every thumbnail fits", async () => {
    render(Harness, { content: GALLERY });

    await screen.findByAltText("Desk A");

    expect(screen.queryByLabelText("Scroll images right")).toBeNull();
    expect(screen.queryByLabelText("Scroll images left")).toBeNull();
  });

  it("keeps an open viewer when thumbnails fail", async () => {
    render(Harness, { content: GALLERY });

    const first = await screen.findByAltText("Desk A");
    const second = screen.getByAltText("Desk B");

    await fireEvent.click(screen.getByLabelText("View image 1: Desk A"));

    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });

    await fireEvent.error(first);
    await fireEvent.error(second);
    await waitFor(() => expect(viewer.isConnected).toBe(true));
    expect(viewer.textContent).toContain("1 / 2");
  });

  it("keeps failed thumbnails registered without making their placeholder clickable", async () => {
    render(Harness, { content: GALLERY });

    await fireEvent.error(await screen.findByAltText("Desk B"));
    await fireEvent.click(screen.getByRole("img", { name: "Desk B" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    await fireEvent.click(screen.getByLabelText("View image 1: Desk A"));

    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });

    await waitFor(() => expect(viewer.textContent).toContain("1 / 2"));
  });

  it("renders only the forward control when the strip overflows at the start", async () => {
    stubStripWidths(400, 800);

    render(Harness, { content: GALLERY });

    await screen.findByLabelText("Scroll images right");

    expect(screen.queryByLabelText("Scroll images left")).toBeNull();
  });

  it("opens one shared viewer showing the clicked image and a preview of the rest", async () => {
    render(Harness, { content: GALLERY });

    await fireEvent.click(await screen.findByLabelText("View image 1: Desk A"));

    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });

    expect(viewer.textContent).toContain("1 / 2");
    expect(await within(viewer).findByLabelText("View image 1: Desk A")).not.toBeNull();
    expect(within(viewer).getAllByRole("button", { name: /^View image/ })).toHaveLength(2);
    expect(screen.getByLabelText("Previous").hasAttribute("disabled")).toBe(false);
  });

  it("loops forward and backward without closing the viewer", async () => {
    render(Harness, { content: GALLERY });

    await fireEvent.click(await screen.findByLabelText("View image 1: Desk A"));
    const next = await screen.findByLabelText("Next");
    await waitFor(() => expect(next.hasAttribute("disabled")).toBe(false));
    await fireEvent.click(next);

    const viewer = screen.getByRole("dialog", { name: "Image viewer" });

    expect(viewer.textContent).toContain("2 / 2");
    expect(within(viewer).getByLabelText("View image 2: Desk B")).not.toBeNull();
    expect(screen.getByLabelText("Next").hasAttribute("disabled")).toBe(false);

    await fireEvent.click(next);
    expect(screen.getByRole("dialog", { name: "Image viewer" })).toBe(viewer);
    expect(viewer.textContent).toContain("1 / 2");
    expect(within(viewer).getByLabelText("View image 1: Desk A").getAttribute("aria-current")).toBe(
      "true",
    );

    await fireEvent.click(screen.getByLabelText("Previous"));
    expect(screen.getByRole("dialog", { name: "Image viewer" })).toBe(viewer);
    expect(viewer.textContent).toContain("2 / 2");
    expect(within(viewer).getByLabelText("View image 2: Desk B").getAttribute("aria-current")).toBe(
      "true",
    );
    expect(screen.getByLabelText("Previous").hasAttribute("disabled")).toBe(false);
  });

  it("jumps to the image picked from the preview strip", async () => {
    render(Harness, { content: GALLERY });

    await fireEvent.click(await screen.findByLabelText("View image 2: Desk B"));
    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });
    await waitFor(() =>
      expect(screen.getByLabelText("Previous").hasAttribute("disabled")).toBe(false),
    );
    await fireEvent.click(within(viewer).getByLabelText("View image 1: Desk A"));

    expect(screen.getByRole("dialog", { name: "Image viewer" }).textContent).toContain("1 / 2");
    expect(within(viewer).getByLabelText("View image 1: Desk A").getAttribute("aria-current")).toBe(
      "true",
    );
  });

  it("offers the original external image while dimensions are loading", async () => {
    render(Harness, { content: GALLERY });
    await fireEvent.click(await screen.findByLabelText("View image 1: Desk A"));
    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });
    expect((await within(viewer).findByLabelText("Open original")).getAttribute("href")).toContain(
      "https://",
    );
    expect(within(viewer).getByLabelText("Zoom").hasAttribute("disabled")).toBe(true);
  });
});

describe("MdxImage", () => {
  it("uses intrinsic dimensions for inline layout after an image loads", async () => {
    render(Harness, {
      content: '<Image src="https://images.example/portrait.png" alt="Portrait" />',
    });

    const image = await screen.findByAltText("Portrait");

    Object.defineProperties(image, {
      naturalWidth: { value: 600 },
      naturalHeight: { value: 1200 },
    });
    await fireEvent.load(image);

    expect(image.getAttribute("width")).toBe("600");
    expect(image.getAttribute("height")).toBe("1200");
  });

  it("renders a single https image with reserved dimensions", async () => {
    render(Harness, {
      content:
        '<Image src="https://picsum.photos/seed/hero/1200/800" alt="Hero draft" width={1200} height={800} />',
    });

    const image = await screen.findByAltText("Hero draft");

    expect(image.getAttribute("src")).toBe("https://picsum.photos/seed/hero/1200/800");
    expect(image.getAttribute("width")).toBe("1200");
    expect(image.getAttribute("height")).toBe("800");
  });

  it("renders nothing for a non-https source", () => {
    render(Harness, {
      content: '<Image src="http://images.example.com/nope.jpg" alt="Never shown" />',
    });

    expect(screen.queryByAltText("Never shown")).toBeNull();
  });

  it("opens the same viewer without step controls or a preview strip", async () => {
    render(Harness, {
      content: '<Image src="https://picsum.photos/seed/hero/1200/800" alt="Hero draft" />',
    });

    await fireEvent.click(await screen.findByLabelText("View image: Hero draft"));

    await screen.findByRole("dialog", { name: "Image viewer" });

    expect(screen.queryByLabelText("Next")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Image thumbnails" })).toBeNull();
  });
});

describe("MdxSuggestions", () => {
  const SUGGESTIONS_CONTENT =
    '<Suggestions>\n<Suggestion label="Summarize the thread" />\n<Suggestion label="Draft a reply" />\n</Suggestions>';

  it("sends the chip label as the next message on click", async () => {
    const sendText = vi.fn();
    const composerSend = {
      send: vi.fn(),
      sendText,
      retry: vi.fn(),
      hasPendingConversation: vi.fn(),
      reconcile: vi.fn(),
      pendingMessage: vi.fn(),
      pendingMessages: [],
      steer: vi.fn(),
      compact: vi.fn(),
      canSend: true,
      canSteer: false,
      canCompact: false,
    };

    render(Harness, { content: SUGGESTIONS_CONTENT, composerSend });

    const chip = await screen.findByRole("button", { name: "Draft a reply" });

    await fireEvent.click(chip);

    expect(sendText).toHaveBeenCalledWith("Draft a reply");
  });

  it("disables chips while sending is unavailable", async () => {
    const composerSend = {
      send: vi.fn(),
      sendText: vi.fn(),
      retry: vi.fn(),
      hasPendingConversation: vi.fn(),
      reconcile: vi.fn(),
      pendingMessage: vi.fn(),
      pendingMessages: [],
      steer: vi.fn(),
      compact: vi.fn(),
      canSend: false,
      canSteer: false,
      canCompact: false,
    };

    render(Harness, { content: SUGGESTIONS_CONTENT, composerSend });

    const chip = await screen.findByRole("button", { name: "Summarize the thread" });

    expect(chip).toHaveProperty("disabled", true);
  });

  it("disables chips without a conversation context", async () => {
    render(Harness, { content: SUGGESTIONS_CONTENT });

    const chip = await screen.findByRole("button", { name: "Summarize the thread" });

    expect(chip).toHaveProperty("disabled", true);
  });
});

describe("MdxTabs", () => {
  const TABS_CONTENT =
    '<Tabs>\n<Tab label="pnpm">\nRun pnpm add.\n</Tab>\n<Tab label="bun">\nRun bun add.\n</Tab>\n</Tabs>';

  it("renders a trigger per tab and shows only the first panel", async () => {
    render(Harness, { content: TABS_CONTENT });

    const triggers = await vi.waitFor(() => {
      const found = screen.getAllByRole("tab");

      expect(found).toHaveLength(2);

      return found;
    });

    expect(triggers[0]?.getAttribute("aria-selected")).toBe("true");
    const panels = document.querySelectorAll<HTMLElement>('[role="tabpanel"]');

    expect(panels[0]?.hidden).toBe(false);
    expect(panels[1]?.hidden).toBe(true);
  });

  it("switches panels on trigger click", async () => {
    render(Harness, { content: TABS_CONTENT });

    const bun = await screen.findByRole("tab", { name: "bun" });

    await fireEvent.click(bun);

    const panels = document.querySelectorAll<HTMLElement>('[role="tabpanel"]');

    expect(panels[0]?.hidden).toBe(true);
    expect(panels[1]?.hidden).toBe(false);
  });

  it("moves selection with arrow keys", async () => {
    render(Harness, { content: TABS_CONTENT });

    const first = await screen.findByRole("tab", { name: "pnpm" });

    await fireEvent.keyDown(first, { key: "ArrowRight" });

    expect(screen.getByRole("tab", { name: "bun" }).getAttribute("aria-selected")).toBe("true");
  });

  it("renders a stray Tab without a Tabs parent as its children", async () => {
    render(Harness, { content: '<Tab label="alone">\nJust the body text.\n</Tab>' });

    await screen.findByText("Just the body text.");

    expect(screen.queryByRole("tab")).toBeNull();
  });
});

describe("MdxChart", () => {
  const BAR_CONTENT =
    '<Chart kind="bar" title="Deploys per week" unit="deploys">\n<Point label="W27" value={4} />\n<Point label="W28" value={11} />\n<Point label="W29" value={-3} />\n</Chart>';

  it("mounts a chart container and drops negative values from the data table", async () => {
    render(Harness, { content: BAR_CONTENT });

    await vi.waitFor(() => {
      expect(document.querySelector('[data-slot="chart"]')).not.toBeNull();
    });

    const rows = [...document.querySelectorAll("table.sr-only tbody th")].map(
      (cell) => cell.textContent,
    );

    expect(screen.getAllByText("Deploys per week").length).toBeGreaterThan(0);
    expect(screen.getAllByText("deploys").length).toBeGreaterThan(0);
    expect(rows).toEqual(["W27", "W28"]);
  });

  it("folds pie overflow into an Other slice", async () => {
    render(Harness, {
      content:
        '<Chart kind="pie" title="Responses by provider">\n<Point label="Claude" value={412} />\n<Point label="Codex" value={276} />\n<Point label="Gemini" value={98} />\n<Point label="Mistral" value={44} />\n<Point label="Llama" value={21} />\n<Point label="Qwen" value={13} />\n</Chart>',
    });

    await vi.waitFor(() => {
      expect(document.querySelector('[data-slot="chart"]')).not.toBeNull();
    });

    const rows = [...document.querySelectorAll("table.sr-only tbody tr")].map((row) => [
      row.querySelector("th")?.textContent,
      row.querySelector("td")?.textContent,
    ]);

    expect(rows).toHaveLength(5);
    expect(rows.at(-1)).toEqual(["Other", "34"]);
  });

  it("renders line and area kinds without an error boundary", async () => {
    for (const kind of ["line", "area"]) {
      cleanup();
      render(Harness, {
        content: `<Chart kind="${kind}" title="p95 response time" unit="ms">\n<Point label="Mon" value={182} />\n<Point label="Tue" value={158} />\n</Chart>`,
      });

      await vi.waitFor(() => {
        expect(document.querySelector('[data-slot="chart"]')).not.toBeNull();
      });

      expect(document.querySelectorAll("table.sr-only tbody tr")).toHaveLength(2);
    }
  });

  it("degrades a stray Point to plain text", async () => {
    render(Harness, { content: '<Point label="Mon" value={182} />' });

    await screen.findByText("Mon: 182");
  });
});

describe("composites", () => {
  it("lays Comparison children out as sibling cards", async () => {
    render(Harness, {
      content:
        '<Comparison>\n<Card title="Notion">\nBest docs.\n</Card>\n<Card title="Linear">\nStrong API.\n</Card>\n</Comparison>',
    });

    await screen.findByText("Notion");

    expect(screen.getByText("Linear")).not.toBeNull();
    expect(document.querySelector(".grid")).not.toBeNull();
  });

  it("renders FAQ entries as collapsed details in one bordered list", async () => {
    render(Harness, {
      content:
        '<FAQ>\n<Details title="Can I export?">\nYes.\n</Details>\n<Details title="Who sees drafts?">\nOnly you.\n</Details>\n</FAQ>',
    });

    await screen.findByText("Can I export?");
    const details = document.querySelectorAll("details");

    expect(details).toHaveLength(2);
    expect(details[0]?.open).toBe(false);
  });

  it("renders CTA with headline and working button child", async () => {
    render(Harness, {
      content:
        '<CTA title="Ready to ship it?">\nOne click deploys.\n\n<Button href="https://ci.example.com/deploy" label="Deploy to staging" />\n</CTA>',
    });

    await screen.findByText("Ready to ship it?");

    expect(screen.getByRole("link", { name: /Deploy to staging/ }).getAttribute("href")).toBe(
      "https://ci.example.com/deploy",
    );
  });

  it("renders Walkthrough steps with framed step images", async () => {
    render(Harness, {
      content:
        '<Walkthrough>\n<Step title="Open the panel">\nPress the rocket.\n\n<Image src="https://picsum.photos/seed/w1/900/500" alt="Panel" />\n</Step>\n</Walkthrough>',
    });

    await screen.findByText("Open the panel");
    const item = document.querySelector("ol > li");

    expect(item).not.toBeNull();
    expect(await screen.findByAltText("Panel")).not.toBeNull();
  });
});

describe("MdxCallout", () => {
  it("renders title and markdown children inside a note", async () => {
    render(Harness, {
      content:
        '<Callout variant="warning" title="Rotate the key first">\nThe old key stays valid for **24 hours** after rotation.\n</Callout>',
    });

    await screen.findByText("Rotate the key first");
    const note = document.querySelector('[role="note"]');
    const strong = note?.querySelector("strong");

    expect(note).not.toBeNull();
    expect(strong?.textContent).toBe("24 hours");
  });

  it("uses the alert role only for the danger variant", async () => {
    render(Harness, {
      content: '<Callout variant="danger" title="Stop">\nDo not deploy.\n</Callout>',
    });

    await screen.findByText("Stop");

    expect(document.querySelector('[role="alert"]')).not.toBeNull();
  });
});
