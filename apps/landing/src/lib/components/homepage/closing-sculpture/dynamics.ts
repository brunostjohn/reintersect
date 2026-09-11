import type { PebbleTransform } from "./types";
import { SCULPTURE_DOTS, SCULPTURE_HEIGHT, SCULPTURE_WIDTH } from "./geometry";

const MAX_DISPLACEMENT = 28;
const MAX_ROTATION = (12 * Math.PI) / 180;
const PRESSURE_TILT = (14 * Math.PI) / 180;
const TRANSFORM_KEYS = ["x", "y", "z", "rotationX", "rotationY", "rotationZ"] as const;
const CONSTRAINT_PASSES = Array.from({ length: 8 }, (_, index) => index);
const MAX_SUBSTEPS = 8;
const SUBSTEP_INDICES = Array.from({ length: MAX_SUBSTEPS }, (_, index) => index);
const REST_CENTERS = SCULPTURE_DOTS.map(({ x, y }) => ({
  x: x - SCULPTURE_WIDTH / 2,
  y: SCULPTURE_HEIGHT / 2 - y,
}));
const NEIGHBORS = REST_CENTERS.flatMap((first, index) =>
  REST_CENTERS.slice(index + 1).flatMap((second, offset) => {
    const dx = second.x - first.x;
    const dy = second.y - first.y;
    const distance = Math.hypot(dx, dy);

    return distance < 128
      ? [{ first: index, second: index + offset + 1, x: dx / distance, y: dy / distance, distance }]
      : [];
  }),
);

const createTransform = () => ({
  x: 0,
  y: 0,
  z: 0,
  rotationX: 0,
  rotationY: 0,
  rotationZ: 0,
});

const constrainTransforms = (transforms: PebbleTransform[]) => {
  CONSTRAINT_PASSES.forEach(() => {
    NEIGHBORS.forEach(({ first, second, x, y, distance }) => {
      const a = transforms[first];
      const b = transforms[second];
      if (!(a && b)) return;

      const gap = distance + (b.x - a.x) * x + (b.y - a.y) * y;
      const correction = Math.max(0, 71 - gap) / 2;
      a.x -= x * correction;
      a.y -= y * correction;
      b.x += x * correction;
      b.y += y * correction;
    });
    transforms.forEach((transform) => {
      const scale = Math.min(
        1,
        MAX_DISPLACEMENT / Math.hypot(transform.x, transform.y, transform.z),
      );
      transform.x *= scale;
      transform.y *= scale;
      transform.z *= scale;
      transform.rotationX = Math.max(-MAX_ROTATION, Math.min(MAX_ROTATION, transform.rotationX));
      transform.rotationY = Math.max(-MAX_ROTATION, Math.min(MAX_ROTATION, transform.rotationY));
      transform.rotationZ = Math.max(-MAX_ROTATION, Math.min(MAX_ROTATION, transform.rotationZ));
    });
  });
};

interface StepPebbleDynamicsOptions {
  deltaMs: number;
  pointerX: number;
  pointerY: number;
  pointerActive: boolean;
  scrollDelta: number;
  impulseX: number;
  impulseY: number;
}

export const createPebbleDynamics = () => {
  const transforms = REST_CENTERS.map(createTransform);
  const velocities = REST_CENTERS.map(createTransform);

  const step = ({
    deltaMs,
    pointerX,
    pointerY,
    pointerActive,
    scrollDelta,
    impulseX,
    impulseY,
  }: StepPebbleDynamicsOptions) => {
    const targets = REST_CENTERS.map((center, index) => {
      const dx = center.x - pointerX;
      const dy = center.y - pointerY;
      const distance = Math.hypot(dx, dy);
      const influence = pointerActive ? Math.max(0, 1 - distance / 132) ** 2 : 0;
      if (influence === 0) return createTransform();

      const directionX = dx / Math.max(distance, 20);
      const directionY = dy / Math.max(distance, 20);

      return {
        x: directionX * influence * 26,
        y: directionY * influence * 26,
        z: influence * 18,
        rotationX: directionY * influence * PRESSURE_TILT,
        rotationY: -directionX * influence * PRESSURE_TILT,
        rotationZ: Math.sin(index * 2.4) * influence * 0.055,
      };
    });
    constrainTransforms(targets);

    const scroll = Math.max(-160, Math.min(160, scrollDelta + impulseY));
    const sweep = Math.max(-160, Math.min(160, impulseX));
    velocities.forEach((velocity, index) => {
      velocity.x = Math.max(
        -400,
        Math.min(400, velocity.x + sweep * (2.4 + Math.sin(index * 1.7) * 0.2)),
      );
      velocity.y = Math.max(
        -240,
        Math.min(240, velocity.y - scroll * (2.4 + Math.sin(index * 1.7) * 0.2)),
      );
      velocity.rotationX = Math.max(
        -3.2,
        Math.min(3.2, velocity.rotationX + scroll * (0.94 + Math.sin(index * 1.7) * 0.06) * 0.034),
      );
      velocity.rotationY = Math.max(
        -1.3,
        Math.min(1.3, velocity.rotationY + scroll * (index % 2 === 0 ? 1 : -1) * 0.012),
      );
      velocity.rotationZ = Math.max(
        -0.7,
        Math.min(0.7, velocity.rotationZ + (scroll + sweep) * Math.sin(index * 2.4) * 0.003),
      );
    });

    const duration = Math.max(0, Math.min(64, deltaMs)) / 1000;
    const substeps = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(duration * 120)));
    const dt = duration / substeps;
    SUBSTEP_INDICES.forEach((substep) => {
      if (substep >= substeps) return;

      transforms.forEach((transform, index) => {
        const target = targets[index];
        const velocity = velocities[index];
        if (!(target && velocity)) return;

        TRANSFORM_KEYS.forEach((key) => {
          velocity[key] += ((target[key] - transform[key]) * 180 - velocity[key] * 19) * dt;
          transform[key] += velocity[key] * dt;
        });
      });
      constrainTransforms(transforms);
    });

    const active = transforms.some((transform, index) => {
      const target = targets[index];
      const velocity = velocities[index];
      if (!(target && velocity)) return false;

      return TRANSFORM_KEYS.some((key) => {
        const tolerance = key.startsWith("rotation") ? 0.0002 : 0.025;

        return (
          Math.abs(transform[key] - target[key]) > tolerance ||
          Math.abs(velocity[key]) > tolerance * 4
        );
      });
    });

    if (!active) {
      transforms.forEach((transform, index) => {
        const target = targets[index];
        const velocity = velocities[index];
        if (!(target && velocity)) return;

        TRANSFORM_KEYS.forEach((key) => {
          transform[key] = target[key];
          velocity[key] = 0;
        });
      });
    }

    return { transforms, active };
  };

  return { step };
};
