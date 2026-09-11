import type { PebbleTransform, SculptureFrame, SculptureScene } from "./types";
import {
  ACESFilmicToneMapping,
  DirectionalLight,
  LatheGeometry,
  MathUtils,
  Mesh,
  MeshPhysicalMaterial,
  OrthographicCamera,
  PointLight,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
} from "three";
import { createPebbleDynamics } from "./dynamics";
import {
  SCULPTURE_DOTS,
  SCULPTURE_DURATION_MS,
  SCULPTURE_HEIGHT,
  SCULPTURE_RADIUS_X,
  SCULPTURE_RADIUS_Y,
  SCULPTURE_WIDTH,
} from "./geometry";
import { createSculptureEnvironment } from "./material";

const createDiskGeometry = (compact: boolean) => {
  const bevel = 4.8;
  const halfDepth = 7;
  const faceRadius = SCULPTURE_RADIUS_X - bevel;
  const bevelSteps = compact ? 5 : 9;
  const faceSteps = compact ? 5 : 9;
  const profile = [
    new Vector2(0, -halfDepth),
    ...Array.from({ length: bevelSteps + 1 }, (_, index) => {
      const angle = -Math.PI / 2 + (index / bevelSteps) * (Math.PI / 2);

      return new Vector2(
        faceRadius + Math.cos(angle) * bevel,
        -halfDepth + bevel + Math.sin(angle) * bevel,
      );
    }),
    ...Array.from({ length: bevelSteps + 1 }, (_, index) => {
      const angle = (index / bevelSteps) * (Math.PI / 2);

      return new Vector2(
        faceRadius + Math.cos(angle) * bevel,
        halfDepth - bevel + Math.sin(angle) * bevel,
      );
    }),
    ...Array.from({ length: faceSteps }, (_, index) => {
      const radius = faceRadius * (1 - (index + 1) / faceSteps);

      return new Vector2(radius, halfDepth + 3.6 * (1 - (radius / faceRadius) ** 2));
    }),
  ];
  const geometry = new LatheGeometry(profile, compact ? 48 : 80);
  geometry.rotateX(Math.PI / 2);
  geometry.scale(1, SCULPTURE_RADIUS_Y / SCULPTURE_RADIUS_X, 1);
  geometry.computeBoundingSphere();

  return geometry;
};

const ENTRANCE_SCATTER: readonly PebbleTransform[] = SCULPTURE_DOTS.map((_, index) => ({
  x: Math.sin(index * 2.4) * 12,
  y: Math.cos(index * 1.7) * 14,
  z: 24 + Math.sin(index * 2.1) * 56,
  rotationX: Math.sin(index * 1.8) * 0.43,
  rotationY: Math.cos(index * 2.4) * 0.56,
  rotationZ: 0,
}));

interface CreateSculptureSceneOptions {
  canvas: HTMLCanvasElement;
  scatter?: readonly PebbleTransform[];
}

export const createSculptureScene = ({
  canvas,
  scatter = ENTRANCE_SCATTER,
}: CreateSculptureSceneOptions): SculptureScene => {
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  const resources: Array<{ dispose: () => void }> = [renderer];
  const state = { width: 0, height: 0, pixelRatio: 0, disposed: false };
  const dispose = () => {
    if (state.disposed) return;

    state.disposed = true;
    resources.toReversed().forEach((resource) => {
      resource.dispose();
    });
    renderer.forceContextLoss();
  };

  try {
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setClearColor(0x00_00_00, 0);

    const geometry = createDiskGeometry(false);
    resources.push(geometry);
    const compactGeometry = createDiskGeometry(true);
    resources.push(compactGeometry);
    const material = new MeshPhysicalMaterial({
      color: "#49424f",
      metalness: 0.94,
      roughness: 0.29,
      clearcoat: 0.32,
      clearcoatRoughness: 0.22,
    });
    resources.push(material);
    const environment = createSculptureEnvironment(renderer);
    resources.push(environment);

    const scene = new Scene();
    scene.environment = environment.texture;
    scene.environmentIntensity = 1.1;
    const camera = new OrthographicCamera(-197, 197, 210.5, -210.5, 1, 1500);
    camera.position.z = 750;
    const dynamics = createPebbleDynamics();
    const disks = SCULPTURE_DOTS.map(({ x, y }, index) => {
      const mesh = new Mesh(geometry, material);
      const target = { x: x - SCULPTURE_WIDTH / 2, y: SCULPTURE_HEIGHT / 2 - y };
      const start = scatter[index] ?? ENTRANCE_SCATTER[index];
      scene.add(mesh);

      return { mesh, target, start, index };
    });

    const key = new DirectionalLight("#f5f0fc", 2.4);
    key.position.set(-160, 230, 260);
    const rim = new DirectionalLight("#d5cbdc", 0.65);
    rim.position.set(220, 70, 90);
    const violet = new PointLight("#773aed", 60_000, 600, 2);
    violet.position.set(190, -45, 38);
    scene.add(key, rim, violet);

    const render = ({
      elapsedMs,
      deltaMs,
      pointerX,
      pointerY,
      pointerCanvasX,
      pointerCanvasY,
      pointerActive,
      scrollDelta,
      impulseX,
      impulseY,
      width,
      height,
      compact,
    }: SculptureFrame) => {
      if (state.disposed || width <= 0 || height <= 0) return false;

      const pixelRatio = Math.min(
        canvas.ownerDocument.defaultView?.devicePixelRatio ?? 1,
        compact ? 2 : 1.5,
      );

      if (state.width !== width || state.height !== height || state.pixelRatio !== pixelRatio) {
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(width, height, false);
        state.width = width;
        state.height = height;
        state.pixelRatio = pixelRatio;

        const aspect = width / height;
        const frameHeight = Math.max(421, 394 / aspect);
        camera.left = (-frameHeight * aspect) / 2;
        camera.right = (frameHeight * aspect) / 2;
        camera.top = frameHeight / 2;
        camera.bottom = -frameHeight / 2;
        camera.updateProjectionMatrix();
      }

      const x = compact ? 0 : MathUtils.clamp(pointerX, -1, 1);
      const y = compact ? 0 : MathUtils.clamp(pointerY, -1, 1);
      violet.position.set(190 + x * 22, -45 - y * 18, 38);
      const motion = dynamics.step({
        deltaMs,
        pointerX: camera.left + ((pointerCanvasX + 1) / 2) * (camera.right - camera.left),
        pointerY: camera.top - ((pointerCanvasY + 1) / 2) * (camera.top - camera.bottom),
        pointerActive,
        scrollDelta,
        impulseX,
        impulseY,
      });

      disks.forEach(({ mesh, target, start, index }) => {
        const transform = motion.transforms[index];
        if (!(transform && start)) return;

        const delay = index * 24;
        const progress = MathUtils.clamp(
          (elapsedMs - delay) / (SCULPTURE_DURATION_MS - delay),
          0,
          1,
        );
        const separation = (1 - progress) ** 3;
        mesh.geometry = compact ? compactGeometry : geometry;
        mesh.position.set(
          target.x + start.x * separation + transform.x,
          target.y + start.y * separation + transform.y,
          start.z * separation + transform.z,
        );
        mesh.rotation.set(
          start.rotationX * separation + transform.rotationX,
          start.rotationY * separation + transform.rotationY,
          start.rotationZ * separation + transform.rotationZ,
        );
      });
      renderer.render(scene, camera);

      return (elapsedMs > 0 && elapsedMs < SCULPTURE_DURATION_MS) || motion.active;
    };

    return { render, dispose };
  } catch (error) {
    dispose();

    throw error;
  }
};
