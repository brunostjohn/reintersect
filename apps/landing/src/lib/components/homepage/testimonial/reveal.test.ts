import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const testimonialCss = readFileSync(resolve(import.meta.dirname, "testimonial.css"), "utf8");

const cleanup = new Set<() => void>();

afterEach(() => {
  cleanup.forEach((destroy) => {
    destroy();
  });
  cleanup.clear();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

class TestMediaQueryList extends EventTarget {
  constructor(public matches: boolean) {
    super();
  }

  setMatches(matches: boolean) {
    this.matches = matches;
    this.dispatchEvent(new Event("change"));
  }
}

class TestIntersectionObserver {
  readonly observe = vi.fn<(element: Element) => void>();
  readonly disconnect = vi.fn<() => void>();

  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly options?: IntersectionObserverInit,
  ) {
    observers.push(this);
  }

  emit(intersectionRatio: number) {
    this.callback(
      [{ isIntersecting: intersectionRatio > 0, intersectionRatio }] as IntersectionObserverEntry[],
      this as unknown as IntersectionObserver,
    );
  }
}

const observers: TestIntersectionObserver[] = [];

const createHarness = async (reducedMotion = false) => {
  vi.resetModules();
  observers.length = 0;

  const motion = new TestMediaQueryList(reducedMotion);
  vi.stubGlobal("IntersectionObserver", TestIntersectionObserver);
  vi.stubGlobal("matchMedia", () => motion);

  const section = document.createElement("section");
  const portrait = document.createElement("div");
  const payoff = document.createElement("strong");
  section.append(portrait, payoff);
  document.body.appendChild(section);
  section.dataset.reveal = "armed";

  const { createTestimonialReveal } = await import("./reveal");
  const controller = createTestimonialReveal({ section, portrait, payoff });
  cleanup.add(controller.destroy);

  const centre = observers.find((observer) => observer.options?.rootMargin);
  const line = observers.find((observer) => !observer.options?.rootMargin);

  return { section, portrait, payoff, motion, controller, centre, line };
};

describe("testimonial reveal", () => {
  it("watches the portrait and the payoff line while the server's armed state survives mount", async () => {
    const { section, portrait, payoff, centre, line } = await createHarness();

    expect(observers).toHaveLength(2);
    expect(centre?.options).toEqual({ rootMargin: "0px 0px -50% 0px", threshold: 0.5 });
    expect(centre?.observe).toHaveBeenCalledWith(portrait);
    expect(line?.options).toEqual({ threshold: 0 });
    expect(line?.observe).toHaveBeenCalledWith(payoff);
    expect(section.dataset.reveal).toBe("armed");
  });

  it("sweeps once the portrait centre has crossed the middle and the line is on screen", async () => {
    const { section, centre, line } = await createHarness();

    line?.emit(1);
    expect(section.dataset.reveal).toBe("armed");

    centre?.emit(0.3);
    expect(section.dataset.reveal).toBe("armed");

    centre?.emit(0.6);
    expect(section.dataset.reveal).toBe("settled");
    expect(centre?.disconnect).toHaveBeenCalledOnce();
    expect(line?.disconnect).toHaveBeenCalledOnce();

    centre?.emit(0);
    expect(section.dataset.reveal).toBe("settled");
  });

  it("waits for the payoff line when the portrait centres first, as on phones", async () => {
    const { section, centre, line } = await createHarness();

    centre?.emit(1);
    expect(section.dataset.reveal).toBe("armed");

    line?.emit(0);
    expect(section.dataset.reveal).toBe("armed");

    line?.emit(0.05);
    expect(section.dataset.reveal).toBe("settled");
  });

  it("observes nothing and settles the payoff bright under reduced motion", async () => {
    const { section } = await createHarness(true);

    expect(observers).toHaveLength(0);
    expect(section.dataset.reveal).toBe("settled");
  });

  it("keeps the armed payoff bright without motion or scripting", () => {
    expect(testimonialCss).toContain("@media (prefers-reduced-motion: reduce), (scripting: none)");
  });

  it("settles an armed payoff when reduced motion turns on", async () => {
    const { section, motion, centre, line } = await createHarness();

    motion.setMatches(true);
    expect(section.dataset.reveal).toBe("settled");
    expect(centre?.disconnect).toHaveBeenCalledOnce();
    expect(line?.disconnect).toHaveBeenCalledOnce();
  });

  it("disconnects on destroy and ignores later callbacks", async () => {
    const { section, controller, centre, line } = await createHarness();

    controller.destroy();
    expect(centre?.disconnect).toHaveBeenCalledOnce();
    expect(line?.disconnect).toHaveBeenCalledOnce();

    centre?.emit(1);
    line?.emit(1);
    expect(section.dataset.reveal).toBe("armed");
  });
});
