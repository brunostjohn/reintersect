import type { DitherFrame, DitherPreset, DitherProgram } from "./types";
import { DITHER_CONTEXT_ATTRIBUTES, linkDitherProgram } from "./gl";
import {
  DITHER_FRAGMENT_SHADER,
  DITHER_MAX_AVOID,
  DITHER_PATTERN_CODES,
  DITHER_VERTEX_SHADER,
} from "./shader";

interface CreateDitherProgramOptions {
  canvas: HTMLCanvasElement;
  preset: DitherPreset;
}

export const createDitherProgram = ({
  canvas,
  preset,
}: CreateDitherProgramOptions): DitherProgram | null => {
  const gl = canvas.getContext("webgl2", DITHER_CONTEXT_ATTRIBUTES);
  if (!gl) return null;

  const program = linkDitherProgram({
    gl,
    vertex: DITHER_VERTEX_SHADER,
    fragment: DITHER_FRAGMENT_SHADER,
  });
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const resolution = uniform("u_resolution");
  const cell = uniform("u_cell");
  const frameRect = uniform("u_frame");
  const avoidRects = uniform("u_avoid[0]");
  const avoidCount = uniform("u_avoidCount");
  const intensity = uniform("u_intensity");
  const time = uniform("u_time");
  const order = uniform("u_order");
  const find = uniform("u_find");
  const avoidBuffer = new Float32Array(DITHER_MAX_AVOID * 4);
  // biome-ignore lint/correctness/useHookAtTopLevel: WebGL program binding, not a React hook
  gl.useProgram(program);
  gl.uniform1f(uniform("u_pattern"), DITHER_PATTERN_CODES[preset.pattern]);
  gl.uniform1f(uniform("u_origin"), preset.origin);
  gl.uniform2f(uniform("u_radius"), preset.radius[0], preset.radius[1]);
  gl.uniform1f(uniform("u_feather"), preset.feather);
  gl.uniform1f(uniform("u_noiseScale"), preset.noiseScale);
  gl.uniform2f(uniform("u_drift"), preset.drift[0], preset.drift[1]);
  gl.uniform1f(uniform("u_gain"), preset.gain);
  gl.uniform1f(uniform("u_bright"), preset.bright);
  gl.uniform4fv(uniform("u_inkDeep"), new Float32Array(preset.inkDeep));
  gl.uniform4fv(uniform("u_inkBright"), new Float32Array(preset.inkBright));
  gl.uniform2f(uniform("u_findShape"), (preset.find?.width ?? 0) / 2, preset.find?.gain ?? 0);
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);

  const runtime = { columns: 0, rows: 0, cellSize: 0, disposed: false };

  const render = (frame: DitherFrame) => {
    if (runtime.disposed || frame.width <= 0 || frame.height <= 0 || gl.isContextLost()) return;

    const cellSize = preset.cell / Math.max(frame.pixelRatio, 1);
    const columns = Math.max(1, Math.ceil(frame.width / cellSize));
    const rows = Math.max(1, Math.ceil(frame.height / cellSize));
    if (columns !== runtime.columns || rows !== runtime.rows || cellSize !== runtime.cellSize) {
      runtime.columns = columns;
      runtime.rows = rows;
      runtime.cellSize = cellSize;
      canvas.width = columns;
      canvas.height = rows;
      canvas.style.width = `${columns * cellSize}px`;
      canvas.style.height = `${rows * cellSize}px`;
      gl.viewport(0, 0, columns, rows);
      gl.uniform2f(resolution, columns, rows);
      gl.uniform1f(cell, cellSize);
    }

    const { left, top, right, bottom } = frame.frame;
    gl.uniform4f(frameRect, left, top, right, bottom);
    const count = Math.min(frame.avoid.length, DITHER_MAX_AVOID);
    frame.avoid.forEach((rect, index) => {
      if (index >= count) return;

      const offset = index * 4;
      avoidBuffer[offset] = rect.left;
      avoidBuffer[offset + 1] = rect.top;
      avoidBuffer[offset + 2] = rect.right;
      avoidBuffer[offset + 3] = rect.bottom;
    });
    gl.uniform4fv(avoidRects, avoidBuffer);
    gl.uniform1i(avoidCount, count);
    gl.uniform1f(intensity, frame.intensity);
    gl.uniform1f(order, frame.order);
    gl.uniform2f(find, frame.find?.x ?? 0, preset.find && frame.find ? frame.find.strength : 0);
    gl.uniform1f(time, (frame.elapsedMs * preset.speed) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const dispose = () => {
    if (runtime.disposed) return;

    runtime.disposed = true;
    gl.deleteProgram(program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };

  return { render, dispose };
};
