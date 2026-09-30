import { Option } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { landOnRecapTarget, recapTargetIn } from "./recapLanding";

const scrollIntoView = vi.fn();

const render = (html: string) => {
  const root = document.createElement("article");

  root.innerHTML = html;
  document.body.append(root);
  return root;
};

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

const halo = (target: Element | null) =>
  target?.querySelector(":scope > [data-permalink-ring]") ?? null;

beforeEach(() => {
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value: scrollIntoView,
  });
});

afterEach(() => {
  document.body.replaceChildren();
  scrollIntoView.mockClear();
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});

describe("recapTargetIn", () => {
  it("finds the row whose encoded target matches, even inside another target", () => {
    const root = render(
      '<li data-recap-target="item:0.1"><p>Launch Thursday.</p><div data-recap-target="annotation:2"><p>Was Friday.</p></div></li>',
    );

    expect(Option.map(recapTargetIn(root, "annotation:2"), (row) => row.localName)).toStrictEqual(
      Option.some("div"),
    );
    expect(Option.isNone(recapTargetIn(root, "item:0.2"))).toBe(true);
  });
});

describe("landOnRecapTarget", () => {
  it("scrolls to the row and rings it with the permalink ring", async () => {
    const root = render('<p data-recap-target="overview">The team picked Thursday.</p>');
    const overview = root.querySelector('[data-recap-target="overview"]');

    const leave = landOnRecapTarget({ root, key: "overview" });

    await nextFrame();

    expect(overview?.hasAttribute("data-navigation-target")).toBe(true);
    expect(halo(overview)?.getAttribute("aria-hidden")).toBe("true");
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "center" });
    leave();
  });

  it("waits for a row that renders later, like the debrief", async () => {
    const root = render("<p>The team picked Thursday.</p>");

    const leave = landOnRecapTarget({ root, key: "lede" });

    root.insertAdjacentHTML(
      "beforeend",
      '<aside data-recap-target="lede"><p>Seen before.</p></aside>',
    );
    await Promise.resolve();
    await nextFrame();

    expect(halo(root.querySelector('[data-recap-target="lede"]'))).not.toBeNull();
    leave();
  });

  it("takes the ring away when the landing ends", async () => {
    const root = render('<li data-recap-target="next:1"><p>Send the brief.</p></li>');
    const step = root.querySelector('[data-recap-target="next:1"]');
    const leave = landOnRecapTarget({ root, key: "next:1" });

    await nextFrame();
    leave();

    expect(step?.hasAttribute("data-navigation-target")).toBe(false);
    expect(halo(step)).toBeNull();
  });

  it("does nothing when the landing ends before the row appears", async () => {
    const root = render("<p>The team picked Thursday.</p>");

    landOnRecapTarget({ root, key: "carried:mem_1" })();
    root.insertAdjacentHTML("beforeend", '<li data-recap-target="carried:mem_1">Ship it.</li>');
    await Promise.resolve();
    await nextFrame();

    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(halo(root.querySelector('[data-recap-target="carried:mem_1"]'))).toBeNull();
  });
});
