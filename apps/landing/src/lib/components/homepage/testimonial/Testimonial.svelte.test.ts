import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Testimonial from "./Testimonial.svelte";

interface FieldOptions {
  motion: string;
  source: { kind: string; src?: string };
  onReady: () => void;
}

const QUOTE =
  "“No one on our team has time to track all our iterations and micro decisions. Since moving to Reintersect, we noticed our conversations shifted from quick questions and repeating stuff to discussing bigger things because everyone (even Claude/Codex) was already on the same page.”";

const fields = vi.hoisted(() => ({
  created: [] as Array<{ options: FieldOptions; setSuspended: ReturnType<typeof vi.fn> }>,
}));

const reveal = vi.hoisted(() => ({
  options: undefined as
    | { section: HTMLElement; portrait: HTMLElement; payoff: HTMLElement }
    | undefined,
}));

vi.mock("./reveal", () => ({
  createTestimonialReveal: vi.fn(
    (options: { section: HTMLElement; portrait: HTMLElement; payoff: HTMLElement }) => {
      reveal.options = options;
      return { destroy: vi.fn() };
    },
  ),
}));
vi.mock("$lib/components/homepage/dither/image-field", () => ({
  createDitherImageField: vi.fn((options: FieldOptions) => {
    const setSuspended = vi.fn();
    fields.created.push({ options, setSuspended });
    return { setSuspended, destroy: vi.fn() };
  }),
}));

afterEach(() => {
  cleanup();
  fields.created.length = 0;
  reveal.options = undefined;
});

const mount = (suspended = false) => {
  const view = render(Testimonial, { props: { suspended } });
  const section = view.container.querySelector<HTMLElement>("section#testimonial");
  if (!section) throw new Error("Expected the testimonial section");

  return { view, section };
};

describe("Testimonial", () => {
  it("keeps the supplied quote verbatim with the payoff bright", () => {
    const { section } = mount();
    const paragraphs = Array.from(section.querySelectorAll("blockquote p"));

    expect(paragraphs).toHaveLength(2);
    expect(
      paragraphs.map((paragraph) => paragraph.textContent?.replace(/\s+/gu, " ").trim()).join(" "),
    ).toBe(QUOTE);
    expect(section.querySelector("strong.proof-payoff")?.textContent).toBe(
      "because everyone (even Claude/Codex) was already on the same page.",
    );
    expect(section.querySelector("figure[aria-label]")?.getAttribute("aria-label")).toBe(
      "Konstantin Wohlwend’s experience with Reintersect",
    );
    expect(section.dataset.reveal).toBe("armed");
  });

  it("keys the sweep off the portrait frame and the payoff line", () => {
    const { section } = mount();

    expect(reveal.options?.section).toBe(section);
    expect(reveal.options?.portrait).toBe(section.querySelector(".proof-portrait"));
    expect(reveal.options?.payoff).toBe(section.querySelector("strong.proof-payoff"));
  });

  it("renders the dithered portrait frame fed by the supplied photo with the light drifting", () => {
    const { section } = mount();
    const standin = section.querySelector<HTMLImageElement>(".proof-portrait-standin");
    const [field] = fields.created;

    expect(standin?.closest("picture")).not.toBeNull();
    expect(standin?.getAttribute("src")).toBeTruthy();
    expect(standin?.getAttribute("alt")).toBe("");
    expect(section.querySelector(".proof-portrait .dither-image")).not.toBeNull();
    expect(field?.options.source).toEqual({
      kind: "picture",
      sizes: "300px",
      picture: expect.objectContaining({
        sources: expect.any(Object),
        img: expect.objectContaining({ src: expect.any(String), w: 640, h: 640 }),
      }),
    });
    expect(field?.options.motion).toBe("light");
  });

  it("layers the undithered photo above the screen for the hover lens", () => {
    const { section } = mount();
    const lens = section.querySelector<HTMLImageElement>(".proof-portrait-lens");
    const standin = section.querySelector<HTMLImageElement>(".proof-portrait-standin");

    expect(lens?.closest("picture")).not.toBeNull();
    expect(lens?.getAttribute("alt")).toBe("");
    expect(lens?.getAttribute("src")).toBeTruthy();
    expect(lens?.getAttribute("src")).not.toBe(standin?.getAttribute("src"));
    expect(lens?.getAttribute("src")).not.toContain("dither");
    expect(lens?.compareDocumentPosition(section.querySelector(".dither-image") as Node)).toBe(
      Node.DOCUMENT_POSITION_PRECEDING,
    );
  });

  it("signs the quote with the person, the company mark, and the batch", () => {
    const { section } = mount();
    const person = section.querySelector<HTMLAnchorElement>("a.proof-person");
    const company = section.querySelector<HTMLAnchorElement>("a.proof-company");

    expect(person?.href).toBe("https://n2d4.github.io/");
    expect(person?.textContent).toBe("Konstantin Wohlwend");
    expect(company?.href).toBe("https://www.hexclave.com/");
    expect(company?.textContent).toBe("Hexclave");
    expect(company?.querySelector("svg.proof-company-mark")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(company?.querySelector("svg [fill='currentColor']")).not.toBeNull();
    expect(company?.querySelector("svg [stroke='currentColor']")).not.toBeNull();
    expect(company?.innerHTML).not.toContain("url(");
    expect(section.querySelector(".proof-batch")?.textContent).toBe("(YC S24)");
    expect(
      section.querySelector(".proof-attribution p")?.textContent?.replace(/\s+/gu, " ").trim(),
    ).toBe("Founder & CEO, Hexclave (YC S24)");
    expect(section.textContent).not.toContain("Stack Auth");
  });

  it("forwards suspension to the portrait field", async () => {
    const { view } = mount();

    await view.rerender({ suspended: true });
    fields.created.forEach((field) => {
      expect(field.setSuspended).toHaveBeenLastCalledWith(true);
    });
  });
});
