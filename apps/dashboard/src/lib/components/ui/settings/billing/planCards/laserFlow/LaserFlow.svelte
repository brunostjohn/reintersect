<script lang="ts">
  /** biome-ignore-all lint/suspicious/noBitwiseOperators: webgl shit */

  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "@reintersect/ui/utils";
  import { watch } from "runed";
  import { on } from "svelte/events";
  import {
    BufferAttribute,
    BufferGeometry,
    Clock,
    type IUniform,
    Mesh,
    NormalBlending,
    OrthographicCamera,
    RawShaderMaterial,
    Scene,
    SRGBColorSpace,
    Vector2,
    Vector3,
    Vector4,
    WebGLRenderer,
  } from "three";
  import { fragmentShader } from "$lib/components/ui/settings/billing/planCards/laserFlow/fragmentShader";
  import { vertexShader } from "$lib/components/ui/settings/billing/planCards/laserFlow/vertexShader";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    class?: string;
    wispDensity?: number;
    dpr?: number;
    mouseSmoothTime?: number;
    mouseTiltStrength?: number;
    horizontalBeamOffset?: number;
    verticalBeamOffset?: number;
    flowSpeed?: number;
    verticalSizing?: number;
    horizontalSizing?: number;
    fogIntensity?: number;
    fogScale?: number;
    wispSpeed?: number;
    wispIntensity?: number;
    flowStrength?: number;
    decay?: number;
    falloffStart?: number;
    fogFallSpeed?: number;
    color?: string;
  }

  const {
    class: className,
    wispDensity = 1,
    dpr,
    mouseSmoothTime = 0.0,
    mouseTiltStrength = 0.01,
    horizontalBeamOffset = 0.1,
    verticalBeamOffset = 0.0,
    flowSpeed = 0.35,
    verticalSizing = 2.0,
    horizontalSizing = 0.5,
    fogIntensity = 0.45,
    fogScale = 0.3,
    wispSpeed = 15.0,
    wispIntensity = 5.0,
    flowStrength = 0.25,
    decay = 1.1,
    falloffStart = 1.2,
    fogFallSpeed = 0.6,
    color = "#FF79C6",
    ...restProps
  }: Props = $props();

  let container = $state<HTMLDivElement | null>(null);
  let canvas = $state<HTMLCanvasElement | null>(null);

  let renderer: WebGLRenderer | null = null;
  let uniforms: Record<string, IUniform> | null = null;
  let hasFaded = false;
  let rect: DOMRect | null = null;
  let baseDpr = 1;
  let currentDpr = 1;
  let lastSize = { width: 0, height: 0, dpr: 0 };
  let fpsSamples: number[] = [];
  let lastFpsCheck = performance.now();
  let emaDt = 16.7;
  let paused = false;
  let inView = true;

  const hexToRGB = (hex: string) => {
    let c = hex.trim();
    if (c[0] === "#") c = c.slice(1);
    if (c.length === 3)
      c = c
        .split("")
        .map((x) => x + x)
        .join("");
    const n = parseInt(c, 16) || 0xff_ff_ff;
    return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
  };

  watch([() => dpr, () => canvas, () => container], () => {
    if (!(canvas && container)) return;

    renderer = new WebGLRenderer({
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      failIfMajorPerformanceCaveat: false,
      logarithmicDepthBuffer: false,
      canvas,
    });

    baseDpr = Math.min(dpr ?? (window.devicePixelRatio || 1), 2);
    currentDpr = baseDpr;

    renderer.setPixelRatio(currentDpr);
    renderer.shadowMap.enabled = false;
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.setClearColor(0x00_00_00, 1);

    const scene = new Scene();
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    );

    uniforms = {
      iTime: { value: 0 },
      iResolution: { value: new Vector3(1, 1, 1) },
      iMouse: { value: new Vector4(0, 0, 0, 0) },
      uWispDensity: { value: wispDensity },
      uTiltScale: { value: mouseTiltStrength },
      uFlowTime: { value: 0 },
      uFogTime: { value: 0 },
      uBeamXFrac: { value: horizontalBeamOffset },
      uBeamYFrac: { value: verticalBeamOffset },
      uFlowSpeed: { value: flowSpeed },
      uVLenFactor: { value: verticalSizing },
      uHLenFactor: { value: horizontalSizing },
      uFogIntensity: { value: fogIntensity },
      uFogScale: { value: fogScale },
      uWSpeed: { value: wispSpeed },
      uWIntensity: { value: wispIntensity },
      uFlowStrength: { value: flowStrength },
      uDecay: { value: decay },
      uFalloffStart: { value: falloffStart },
      uFogFallSpeed: { value: fogFallSpeed },
      uColor: { value: new Vector3(1, 1, 1) },
      uFade: { value: hasFaded ? 1 : 0 },
    };

    const material = new RawShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      transparent: false,
      depthTest: false,
      depthWrite: false,
      blending: NormalBlending,
    });

    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    scene.add(mesh);

    const clock = new Clock();
    let prevTime = 0;
    let fade = hasFaded ? 1 : 0;

    const mouseTarget = new Vector2(0, 0);
    const mouseSmooth = new Vector2(0, 0);

    const setSizeNow = () => {
      if (!(container && renderer && canvas)) return;

      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      const pr = currentDpr;

      const last = lastSize;
      const sizeChanged = Math.abs(w - last.width) > 0.5 || Math.abs(h - last.height) > 0.5;
      const dprChanged = Math.abs(pr - last.dpr) > 0.01;
      if (!(sizeChanged || dprChanged)) {
        return;
      }

      lastSize = { width: w, height: h, dpr: pr };
      renderer.setPixelRatio(pr);
      renderer.setSize(w, h);
      uniforms?.iResolution?.value.set(w * pr, h * pr, pr);
      rect = canvas.getBoundingClientRect();

      if (!paused) {
        renderer.render(scene, camera);
      }
    };

    let resizeRaf = 0;
    const scheduleResize = () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(setSizeNow);
    };

    setSizeNow();
    const ro = new ResizeObserver(scheduleResize);
    ro.observe(container);

    const io = new IntersectionObserver(
      ([entry]) => {
        inView = entry?.isIntersecting ?? true;
      },
      { root: null, threshold: 0 },
    );
    io.observe(container);

    const onVis = () => {
      paused = document.hidden;
    };
    const offVis = on(document, "visibilitychange", onVis);

    const updateMouse = (clientX: number, clientY: number) => {
      if (!rect) return;

      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const ratio = currentDpr;
      const hb = rect.height * ratio;
      mouseTarget.set(x * ratio, hb - y * ratio);
    };

    const onMove = (e: MouseEvent) => updateMouse(e.clientX, e.clientY);
    const onLeave = () => mouseTarget.set(0, 0);

    const offPointerMove = on(canvas, "pointermove", onMove);
    const offPointerDown = on(canvas, "pointerdown", onMove);
    const offPointerEnter = on(canvas, "pointerenter", onMove);
    const offPointerLeave = on(canvas, "pointerleave", onLeave);

    const onCtxLost = (e: Event) => {
      e.preventDefault();
      paused = true;
    };
    const onCtxRestored = (e: Event) => {
      paused = false;
      scheduleResize();
    };

    const offCtxLost = on(canvas, "webglcontextlost", onCtxLost);
    const offCtxRestored = on(canvas, "webglcontextrestored", onCtxRestored);

    let raf = 0;

    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const dprFloor = 0.6;
    const lowerThresh = 50;
    const upperThresh = 58;
    let lastDprChangeRef = 0;
    const dprChangeCooldown = 2000;

    const adjustDprIfNeeded = (now: number) => {
      const elapsed = now - lastFpsCheck;
      if (elapsed < 750) return;

      const samples = fpsSamples;
      if (samples.length === 0) {
        lastFpsCheck = now;
        return;
      }
      const avgFps = samples.reduce((a, b) => a + b, 0) / samples.length;

      let next = currentDpr;
      const base = baseDpr;

      if (avgFps < lowerThresh) {
        next = clamp(currentDpr * 0.85, dprFloor, base);
      } else if (avgFps > upperThresh && currentDpr < base) {
        next = clamp(currentDpr * 1.1, dprFloor, base);
      }

      if (Math.abs(next - currentDpr) > 0.01 && now - lastDprChangeRef > dprChangeCooldown) {
        currentDpr = next;
        lastDprChangeRef = now;
        setSizeNow();
      }

      fpsSamples = [];
      lastFpsCheck = now;
    };

    const animate = () => {
      raf = requestAnimationFrame(animate);
      if (paused || !inView || !renderer || !uniforms) return;

      const t = clock.getElapsedTime();
      const dt = Math.max(0, t - prevTime);
      prevTime = t;

      const dtMs = dt * 1000;
      emaDt = emaDt * 0.9 + dtMs * 0.1;
      const instFps = 1000 / Math.max(1, emaDt);
      fpsSamples.push(instFps);

      uniforms.iTime.value = t;

      const cdt = Math.min(0.033, Math.max(0.001, dt));
      uniforms.uFlowTime.value += cdt;
      uniforms.uFogTime.value += cdt;

      if (!hasFaded) {
        const fadeDur = 1.0;
        fade = Math.min(1, fade + cdt / fadeDur);
        uniforms.uFade.value = fade;
        if (fade >= 1) hasFaded = true;
      }

      const tau = Math.max(1e-3, mouseSmoothTime);
      const alpha = 1 - Math.exp(-cdt / tau);
      mouseSmooth.lerp(mouseTarget, alpha);
      uniforms?.iMouse?.value.set(mouseSmooth.x, mouseSmooth.y, 0, 0);

      renderer.render(scene, camera);

      adjustDprIfNeeded(performance.now());
    };

    animate();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      offVis();
      offPointerMove();
      offPointerDown();
      offPointerEnter();
      offPointerLeave();
      offCtxLost();
      offCtxRestored();
      geometry.dispose();
      material.dispose();
      renderer?.dispose();
    };
  });

  watch(
    [
      () => wispDensity,
      () => mouseTiltStrength,
      () => horizontalBeamOffset,
      () => verticalBeamOffset,
      () => flowSpeed,
      () => verticalSizing,
      () => horizontalSizing,
      () => fogIntensity,
      () => fogScale,
      () => wispSpeed,
      () => wispIntensity,
      () => flowStrength,
      () => decay,
      () => falloffStart,
      () => fogFallSpeed,
      () => color,
    ],
    () => {
      if (!uniforms) return;

      uniforms.uWispDensity.value = wispDensity;
      uniforms.uTiltScale.value = mouseTiltStrength;
      uniforms.uBeamXFrac.value = horizontalBeamOffset;
      uniforms.uBeamYFrac.value = verticalBeamOffset;
      uniforms.uFlowSpeed.value = flowSpeed;
      uniforms.uVLenFactor.value = verticalSizing;
      uniforms.uHLenFactor.value = horizontalSizing;
      uniforms.uFogIntensity.value = fogIntensity;
      uniforms.uFogScale.value = fogScale;
      uniforms.uWSpeed.value = wispSpeed;
      uniforms.uWIntensity.value = wispIntensity;
      uniforms.uFlowStrength.value = flowStrength;
      uniforms.uDecay.value = decay;
      uniforms.uFalloffStart.value = falloffStart;
      uniforms.uFogFallSpeed.value = fogFallSpeed;

      const { r, g, b } = hexToRGB(color || "#FFFFFF");
      uniforms.uColor.value.set(r, g, b);
    },
  );
</script>

<div
  {...restProps}
  aria-hidden="true"
  class={cn("pointer-events-none relative h-full w-full", className)}
  bind:this={container}
>
  <canvas bind:this={canvas} class="pointer-events-none h-full w-full"></canvas>
</div>
