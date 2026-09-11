import { describe, expect, it } from "vitest";
import { createPebbleDynamics } from "./dynamics";
import {
  SCULPTURE_DOTS,
  SCULPTURE_HEIGHT,
  SCULPTURE_RADIUS_X,
  SCULPTURE_RADIUS_Y,
  SCULPTURE_WIDTH,
} from "./geometry";

const idleFrame = {
  deltaMs: 1000 / 60,
  pointerX: 0,
  pointerY: 0,
  pointerActive: false,
  scrollDelta: 0,
  impulseX: 0,
  impulseY: 0,
};

const restTransform = {
  x: 0,
  y: 0,
  z: 0,
  rotationX: 0,
  rotationY: 0,
  rotationZ: 0,
};

describe("individual pebble dynamics", () => {
  it("keeps the exact rest layout with no frames requested at idle", () => {
    const dynamics = createPebbleDynamics();
    const result = dynamics.step(idleFrame);

    expect(result.active).toBe(false);
    expect(result.transforms).toEqual(SCULPTURE_DOTS.map(() => restTransform));
  });

  it.each([30, 60, 120])("settles a local hover and returns exactly to rest at %i fps", (fps) => {
    const dynamics = createPebbleDynamics();
    const frame = {
      ...idleFrame,
      deltaMs: 1000 / fps,
      pointerActive: true,
      pointerX: -20,
      pointerY: SCULPTURE_HEIGHT / 2 - SCULPTURE_DOTS[0].y,
    };
    expect(dynamics.step(frame).active).toBe(true);
    Array.from({ length: fps * 3 }).forEach(() => {
      dynamics.step(frame);
    });
    const hovered = dynamics.step(frame);
    const [first] = hovered.transforms;
    expect(hovered.active).toBe(false);
    expect(first?.x).toBeGreaterThan(10);
    expect(first?.z).toBeGreaterThan(5);
    expect(first?.rotationY).toBeLessThan(-0.05);
    expect(hovered.transforms.at(-1)).toEqual(restTransform);

    const stationary = structuredClone(hovered.transforms);
    expect(dynamics.step(frame)).toEqual({ transforms: stationary, active: false });
    expect(dynamics.step({ ...frame, pointerActive: false }).active).toBe(true);
    Array.from({ length: fps * 3 }).forEach(() => {
      dynamics.step({ ...frame, pointerActive: false });
    });
    expect(dynamics.step({ ...frame, pointerActive: false })).toEqual({
      transforms: SCULPTURE_DOTS.map(() => restTransform),
      active: false,
    });
  });

  it("presses the rim nearest the pointer away from the camera and stays level when centred", () => {
    const settleCentrePebble = (pointerX: number, pointerY: number) => {
      const dynamics = createPebbleDynamics();
      const frame = { ...idleFrame, pointerActive: true, pointerX, pointerY };
      Array.from({ length: 180 }).forEach(() => {
        dynamics.step(frame);
      });
      const result = dynamics.step(frame);
      expect(result.active).toBe(false);
      const [, , , centre] = result.transforms;
      if (!centre) throw new Error("Expected the centre pebble");

      return centre;
    };

    const below = settleCentrePebble(0, -24);
    expect(below.rotationX).toBeGreaterThan(0);
    expect(-SCULPTURE_RADIUS_Y * Math.sin(below.rotationX)).toBeLessThan(0);
    expect(Math.abs(below.rotationY)).toBeLessThan(0.01);

    const left = settleCentrePebble(-24, 0);
    expect(left.rotationY).toBeLessThan(0);
    expect(SCULPTURE_RADIUS_X * Math.sin(left.rotationY)).toBeLessThan(0);
    expect(Math.abs(left.rotationX)).toBeLessThan(0.01);

    const centred = settleCentrePebble(0, 0);
    expect(Math.abs(centred.rotationX)).toBeLessThan(0.01);
    expect(Math.abs(centred.rotationY)).toBeLessThan(0.01);

    [below.rotationX, left.rotationY].forEach((tilt) => {
      const degrees = (Math.abs(tilt) * 180) / Math.PI;
      expect(degrees).toBeGreaterThanOrEqual(8);
      expect(degrees).toBeLessThanOrEqual(11);
    });
  });

  it("gives every pebble a scroll impulse with individual rocking and then comes to rest", () => {
    const dynamics = createPebbleDynamics();
    const result = dynamics.step({ ...idleFrame, scrollDelta: 100 });

    expect(result.active).toBe(true);
    expect(result.transforms.every((transform) => transform.y < -1)).toBe(true);
    expect(result.transforms.every((transform) => transform.rotationX > 0)).toBe(true);
    expect(new Set(result.transforms.map((transform) => transform.rotationZ)).size).toBeGreaterThan(
      5,
    );

    Array.from({ length: 180 }).forEach(() => {
      dynamics.step(idleFrame);
    });
    expect(dynamics.step(idleFrame)).toEqual({
      transforms: SCULPTURE_DOTS.map(() => restTransform),
      active: false,
    });
  });

  it("adds a sideways flick impulse that decays back to rest", () => {
    const dynamics = createPebbleDynamics();
    const impact = dynamics.step({ ...idleFrame, impulseX: 100 });

    expect(impact.active).toBe(true);
    const flicked = structuredClone(impact.transforms);
    expect(flicked.every((transform) => transform.x > 1)).toBe(true);

    const drifting = dynamics.step(idleFrame).transforms;
    flicked.forEach((transform, index) => {
      expect(drifting[index]?.x).toBeGreaterThan(transform.x);
    });

    Array.from({ length: 180 }).forEach(() => {
      dynamics.step(idleFrame);
    });
    expect(dynamics.step(idleFrame)).toEqual({
      transforms: SCULPTURE_DOTS.map(() => restTransform),
      active: false,
    });
  });

  it("clamps an extreme flick like the scroll impulse", () => {
    const dynamics = createPebbleDynamics();

    [100_000, -100_000, 100_000].forEach((impulseX) => {
      const result = dynamics.step({ ...idleFrame, impulseX });
      result.transforms.forEach((transform) => {
        expect(Object.values(transform).every(Number.isFinite)).toBe(true);
        expect(Math.hypot(transform.x, transform.y, transform.z)).toBeLessThanOrEqual(28.001);
        [transform.rotationX, transform.rotationY, transform.rotationZ].forEach((rotation) => {
          expect(Math.abs(rotation)).toBeLessThanOrEqual((12 * Math.PI) / 180);
        });
      });
    });
  });

  it("a vertical flick behaves like an over-scroll impulse", () => {
    const scrolled = createPebbleDynamics();
    const flicked = createPebbleDynamics();

    expect(flicked.step({ ...idleFrame, impulseY: 90 })).toEqual(
      scrolled.step({ ...idleFrame, scrollDelta: 90 }),
    );
    Array.from({ length: 30 }).forEach(() => {
      expect(flicked.step(idleFrame)).toEqual(scrolled.step(idleFrame));
    });
  });

  it("stops requesting motion frames after hovering within the densely spaced rows", () => {
    const dynamics = createPebbleDynamics();

    SCULPTURE_DOTS.forEach(({ x, y }) => {
      const frame = {
        ...idleFrame,
        pointerActive: true,
        pointerX: x - SCULPTURE_WIDTH / 2 + 20,
        pointerY: SCULPTURE_HEIGHT / 2 - y + 20,
      };
      Array.from({ length: 180 }).forEach(() => {
        dynamics.step(frame);
      });
      expect(dynamics.step(frame).active).toBe(false);
    });
  });

  it.each([-120, -100, -80, 80, 100, 120])(
    "rocks each pebble visibly by four to six degrees after a %i pixel scroll impulse",
    (scrollDelta) => {
      const dynamics = createPebbleDynamics();
      const impact = dynamics.step({ ...idleFrame, scrollDelta });
      impact.transforms.forEach((transform, index) => {
        expect(transform.rotationY * scrollDelta * (index % 2 === 0 ? 1 : -1)).toBeGreaterThan(0);
      });

      const rotations = Array.from({ length: 45 }, () =>
        dynamics
          .step(idleFrame)
          .transforms.map(
            (transform) =>
              (Math.hypot(transform.rotationX, transform.rotationY, transform.rotationZ) * 180) /
              Math.PI,
          ),
      );
      SCULPTURE_DOTS.forEach((_, index) => {
        const peak = Math.max(...rotations.map((frame) => frame[index] ?? 0));
        expect(peak).toBeGreaterThanOrEqual(4);
        expect(peak).toBeLessThanOrEqual(6);
      });
    },
  );

  it("keeps movement and individual tilt bounded without intersecting neighboring pebbles", () => {
    const dynamics = createPebbleDynamics();

    Array.from({ length: 360 }).forEach((_, frame) => {
      const result = dynamics.step({
        ...idleFrame,
        pointerActive: true,
        pointerX: Math.sin(frame * 0.12) * 150,
        pointerY: Math.cos(frame * 0.07) * 170,
        scrollDelta: Math.sin(frame * 0.03) * 500,
      });
      result.transforms.forEach((transform, index) => {
        expect(Math.hypot(transform.x, transform.y, transform.z)).toBeLessThanOrEqual(28.001);
        [transform.rotationX, transform.rotationY, transform.rotationZ].forEach((rotation) => {
          expect(Math.abs(rotation)).toBeLessThanOrEqual((12 * Math.PI) / 180);
        });

        const center = SCULPTURE_DOTS[index];
        if (!center) throw new Error("Expected a rest center for every pebble");

        result.transforms.slice(index + 1).forEach((other, offset) => {
          const otherCenter = SCULPTURE_DOTS[index + offset + 1];
          if (!otherCenter) throw new Error("Expected a rest center for every pebble");

          const dx = center.x + transform.x - otherCenter.x - other.x;
          const dy = -center.y + transform.y + otherCenter.y - other.y;
          expect(Math.hypot(dx, dy)).toBeGreaterThan(68.4);
        });
      });
    });
  });

  it("remains finite and recoverable after delayed frames and extreme accumulated scroll", () => {
    const dynamics = createPebbleDynamics();

    [0, 16, 5000, 16, 60_000, 16].forEach((deltaMs, index) => {
      const result = dynamics.step({
        ...idleFrame,
        deltaMs,
        scrollDelta: (index % 2 === 0 ? 1 : -1) * 1e9,
        pointerActive: true,
        pointerX: SCULPTURE_DOTS[4].x - SCULPTURE_WIDTH / 2,
        pointerY: SCULPTURE_HEIGHT / 2 - SCULPTURE_DOTS[4].y,
      });
      result.transforms.forEach((transform) => {
        expect(Object.values(transform).every(Number.isFinite)).toBe(true);
        expect(Math.hypot(transform.x, transform.y, transform.z)).toBeLessThanOrEqual(28.001);
      });
    });

    Array.from({ length: 240 }).forEach(() => {
      dynamics.step(idleFrame);
    });
    expect(dynamics.step(idleFrame)).toEqual({
      transforms: SCULPTURE_DOTS.map(() => restTransform),
      active: false,
    });
  });
});
