import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rebaseFollowers, shiftFollowers, stopFollowers, subNavFollowers } from "./subNavFollowers";

const clock = { progress: 0 };

class FakeKeyframeEffect {
  keyframes: Keyframe[];

  constructor(keyframes: Keyframe[]) {
    this.keyframes = keyframes;
  }

  setKeyframes(keyframes: Keyframe[]) {
    this.keyframes = keyframes;
  }

  getComputedTiming() {
    return { progress: clock.progress };
  }
}

interface FakeAnimation {
  readonly effect: FakeKeyframeEffect;
  readonly finished: Promise<void>;
  readonly cancel: () => void;
  playState: AnimationPlayState;
  finish: () => void;
}

const started = new Map<Element, FakeAnimation[]>();

const fakeAnimate = function fakeAnimate(this: Element, keyframes: Keyframe[]) {
  const deferred: { resolve: () => void } = { resolve: () => undefined };
  const finished = new Promise<void>((resolve) => {
    deferred.resolve = resolve;
  });
  const animation: FakeAnimation = {
    effect: new FakeKeyframeEffect(keyframes),
    finished,
    playState: "running",
    cancel: vi.fn(() => {
      animation.playState = "idle";
    }),
    finish: () => {
      animation.playState = "finished";
      deferred.resolve();
    },
  };

  started.set(this, [...(started.get(this) ?? []), animation]);

  return animation;
};

const offsets = (element: Element) => {
  const latest = started.get(element)?.at(-1);

  return latest?.playState === "idle"
    ? undefined
    : latest?.effect.keyframes.map(({ transform }) => transform);
};

const sidebar = () => {
  document.body.innerHTML = `
    <aside>
      <div data-sidebar="content">
        <div data-group="circles">
          <ul>
            <li data-row="product"></li>
            <li data-row="design"></li>
            <li data-row="launch"></li>
          </ul>
          <a data-row="see-all"></a>
        </div>
        <div data-group="people"></div>
      </div>
      <footer></footer>
    </aside>
  `;

  const pick = (selector: string) => {
    const element = document.querySelector(selector);

    if (element === null) throw new Error(`Missing ${selector}`);

    return element;
  };

  return {
    product: pick('[data-row="product"]'),
    design: pick('[data-row="design"]'),
    launch: pick('[data-row="launch"]'),
    seeAll: pick('[data-row="see-all"]'),
    people: pick('[data-group="people"]'),
  };
};

beforeEach(() => {
  clock.progress = 0;
  started.clear();
  vi.stubGlobal("KeyframeEffect", FakeKeyframeEffect);
  vi.spyOn(Element.prototype, "animate").mockImplementation(fakeAnimate as never);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("subNavFollowers", () => {
  it("collects everything after the row up to the sidebar's scroll root, in order", () => {
    const rows = sidebar();

    expect(subNavFollowers(rows.product)).toEqual([
      rows.design,
      rows.launch,
      rows.seeAll,
      rows.people,
    ]);
    expect(subNavFollowers(rows.launch)).toEqual([rows.seeAll, rows.people]);
  });

  it("moves nothing outside a sidebar", () => {
    document.body.innerHTML = "<ul><li></li><li></li></ul>";

    const item = document.querySelector("li");
    if (item === null) throw new Error("Missing the row");

    expect(subNavFollowers(item)).toEqual([]);
  });
});

describe("shiftFollowers", () => {
  it("slides followers from where the old layout had them back to rest", () => {
    const rows = sidebar();

    shiftFollowers([rows.design, rows.people], { from: -120, to: 0 });

    expect(offsets(rows.design)).toEqual(["translateY(-120px)", "translateY(0px)"]);
    expect(offsets(rows.people)).toEqual(["translateY(-120px)", "translateY(0px)"]);
  });

  it("adds a second move to the first from wherever it has got to", () => {
    const rows = sidebar();

    shiftFollowers([rows.launch], { from: 0, to: -120 });
    clock.progress = 0.5;
    shiftFollowers([rows.launch], { from: -80, to: 0 });

    expect(offsets(rows.launch)).toEqual(["translateY(-140px)", "translateY(-120px)"]);
  });

  it("rebases a held offset onto the new layout and lets it go once it reaches rest", () => {
    const rows = sidebar();

    shiftFollowers([rows.launch], { from: 0, to: -120 });

    const [closing] = started.get(rows.launch) ?? [];
    if (closing === undefined) throw new Error("Expected a follower animation");

    closing.finish();
    rebaseFollowers([rows.launch], 120);

    expect(closing.effect.keyframes).toEqual([
      { transform: "translateY(120px)" },
      { transform: "translateY(0px)" },
    ]);
    expect(closing.cancel).toHaveBeenCalled();
  });

  it("stops every follower it moved", () => {
    const rows = sidebar();

    shiftFollowers([rows.design, rows.launch], { from: -40, to: 0 });
    stopFollowers([rows.design, rows.launch]);

    expect(offsets(rows.design)).toBeUndefined();
    expect(offsets(rows.launch)).toBeUndefined();
  });
});
