<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "@reintersect/ui/utils";
  import { watch } from "runed";
  import { on } from "svelte/events";
  import {
    Color,
    Mesh,
    OrthographicCamera,
    PlaneGeometry,
    Scene,
    ShaderMaterial,
    Vector2,
    Vector3,
    WebGLRenderer,
  } from "three";
  import { fragmentShader as fragment } from "$lib/components/ui/settings/billing/planCards/lightPillar/fragmentShader";
  import { vertexShader } from "$lib/components/ui/settings/billing/planCards/lightPillar/vertexShader";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    topColor?: string;
    bottomColor?: string;
    intensity?: number;
    rotationSpeed?: number;
    interactive?: boolean;
    class?: string;
    glowAmount?: number;
    pillarWidth?: number;
    pillarHeight?: number;
    noiseIntensity?: number;
    mixBlendMode?: string;
    pillarRotation?: number;
    quality?: "low" | "medium" | "high";
  }

  const {
    topColor = "#5227FF",
    bottomColor = "#FF9FFC",
    intensity = 1.0,
    rotationSpeed = 0.3,
    interactive = false,
    class: className = "",
    glowAmount = 0.005,
    pillarWidth = 3.0,
    pillarHeight = 0.4,
    noiseIntensity = 0.5,
    mixBlendMode = "screen",
    pillarRotation = 0,
    quality = "high",
    ...rest
  }: Props = $props();

  let canvasContainer = $state<HTMLDivElement | null>(null);
  let canvas = $state<HTMLCanvasElement | null>(null);

  const WIDTH_MULTIPLIER = 0.005;
  const HEIGHT_MULTIPLIER = 0.01;

  const calculateOffset = (width: number, height: number) => {
    if (width <= 882) {
      return width * WIDTH_MULTIPLIER;
    }
    return width * WIDTH_MULTIPLIER - height * HEIGHT_MULTIPLIER;
  };

  let webglSupported = $state(true);

  const mouse = new Vector2(0, 0);

  const parseColor = (hex: string) => {
    const color = new Color(hex);
    return new Vector3(color.r, color.g, color.b);
  };

  watch(
    [
      () => topColor,
      () => bottomColor,
      () => intensity,
      () => rotationSpeed,
      () => interactive,
      () => glowAmount,
      () => pillarWidth,
      () => pillarHeight,
      () => noiseIntensity,
      () => pillarRotation,
      () => webglSupported,
      () => quality,
      () => canvasContainer,
      () => canvas,
    ],
    () => {
      if (!(webglSupported && canvasContainer && canvas)) return;

      const width = canvasContainer.clientWidth;
      const height = canvasContainer.clientHeight;

      const scene = new Scene();
      const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

      const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
        navigator.userAgent,
      );
      const isLowEndDevice =
        isMobile || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);

      let effectiveQuality = quality as "low" | "medium" | "high";
      if (isLowEndDevice && quality === "high") effectiveQuality = "medium";
      if (isMobile && quality !== "low") effectiveQuality = "low";

      const qualitySettings = {
        low: {
          iterations: 24,
          waveIterations: 1,
          pixelRatio: 0.5,
          precision: "mediump",
          stepMultiplier: 1.5,
        },
        medium: {
          iterations: 40,
          waveIterations: 2,
          pixelRatio: 0.65,
          precision: "mediump",
          stepMultiplier: 1.2,
        },
        high: {
          iterations: 80,
          waveIterations: 4,
          pixelRatio: Math.min(window.devicePixelRatio, 2),
          precision: "highp",
          stepMultiplier: 1.0,
        },
      };

      const settings = qualitySettings[effectiveQuality] || qualitySettings.medium;

      let renderer: WebGLRenderer;
      try {
        renderer = new WebGLRenderer({
          antialias: false,
          alpha: true,
          powerPreference: effectiveQuality === "high" ? "high-performance" : "low-power",
          precision: settings.precision,
          stencil: false,
          depth: false,
          canvas: canvas,
        });
      } catch {
        webglSupported = false;
        return;
      }

      renderer.setSize(width, height);
      renderer.setPixelRatio(settings.pixelRatio);

      const fragmentShader = fragment({
        precision: settings.precision,
        stepMultiplier: settings.stepMultiplier,
        iterations: settings.iterations,
        waveIterations: settings.waveIterations,
      });

      const pillarRotRad = (pillarRotation * Math.PI) / 180;
      const waveSin = Math.sin(0.4);
      const waveCos = Math.cos(0.4);

      const material = new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uResolution: { value: new Vector2(width, height) },
          uMouse: { value: mouse },
          uPillarOffset: {
            value: calculateOffset(canvasContainer.clientWidth, canvasContainer.clientHeight),
          },
          uTopColor: { value: parseColor(topColor) },
          uBottomColor: { value: parseColor(bottomColor) },
          uIntensity: { value: intensity },
          uInteractive: { value: interactive },
          uGlowAmount: { value: glowAmount },
          uPillarWidth: { value: pillarWidth },
          uPillarHeight: { value: pillarHeight },
          uNoiseIntensity: { value: noiseIntensity },
          uRotCos: { value: 1.0 },
          uRotSin: { value: 0.0 },
          uPillarRotCos: { value: Math.cos(pillarRotRad) },
          uPillarRotSin: { value: Math.sin(pillarRotRad) },
          uWaveSin: { value: waveSin },
          uWaveCos: { value: waveCos },
        },
        transparent: true,
        depthWrite: false,
        depthTest: false,
      });

      const geometry = new PlaneGeometry(2, 2);
      const mesh = new Mesh(geometry, material);
      scene.add(mesh);

      let mouseMoveTimeout: ReturnType<typeof setTimeout> | null = null;

      const handleMouseMove = (e: MouseEvent) => {
        if (!canvasContainer) return;
        if (!interactive) return;
        if (mouseMoveTimeout) return;

        mouseMoveTimeout = setTimeout(() => {
          mouseMoveTimeout = null;
        }, 16);

        const rect = canvasContainer.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        mouse.set(x, y);
      };

      const offMouseMove = interactive
        ? on(canvasContainer, "mousemove", handleMouseMove)
        : () => {};

      let lastTime = performance.now();
      const targetFps = effectiveQuality === "low" ? 30 : 60;
      const frameTime = 1000 / targetFps;

      let rafId: number | null = null;
      let time = 0;

      const animate = (currentTime: number) => {
        if (!canvasContainer) return;

        const deltaTime = currentTime - lastTime;

        if (deltaTime >= frameTime) {
          time += 0.016 * rotationSpeed;
          const t = time;
          material.uniforms.uTime.value = t;
          material.uniforms.uRotCos.value = Math.cos(t * 0.3);
          material.uniforms.uRotSin.value = Math.sin(t * 0.3);
          renderer.render(scene, camera);
          lastTime = currentTime - (deltaTime % frameTime);
        }

        rafId = requestAnimationFrame(animate);
      };

      rafId = requestAnimationFrame(animate);

      let resizeTimeout: ReturnType<typeof setTimeout> | null = null;
      const handleResize = () => {
        if (resizeTimeout) {
          clearTimeout(resizeTimeout);
        }

        resizeTimeout = setTimeout(() => {
          if (!canvasContainer) return;
          const newWidth = canvasContainer.clientWidth;
          const newHeight = canvasContainer.clientHeight;
          renderer.setSize(newWidth, newHeight);
          material.uniforms.uResolution.value.set(newWidth, newHeight);
          material.uniforms.uPillarOffset.value = calculateOffset(
            canvasContainer.clientWidth,
            canvasContainer.clientHeight,
          );
        }, 150);
      };

      const offResize = on(window, "resize", handleResize);

      return () => {
        offMouseMove();
        offResize();
        if (rafId) cancelAnimationFrame(rafId);
        if (resizeTimeout) clearTimeout(resizeTimeout);
        if (mouseMoveTimeout) clearTimeout(mouseMoveTimeout);

        renderer.dispose();
        renderer.forceContextLoss();
        material.dispose();
        geometry.dispose();
      };
    },
  );
</script>

{#if webglSupported}
  <div
    {...rest}
    aria-hidden="true"
    bind:this={canvasContainer}
    class={cn("pointer-events-none absolute left-0 top-0 h-full w-full", className)}
    style={`mix-blend-mode: ${mixBlendMode};`}
  >
    <canvas bind:this={canvas} class="pointer-events-none h-full w-full"></canvas>
  </div>
{:else}
<!-- fallback -->
{/if}
