import type { DitherImageFrame, DitherImagePreset, DitherImageProgram } from "./types";
import { DITHER_CONTEXT_ATTRIBUTES, linkDitherProgram } from "./gl";
import { DITHER_IMAGE_FRAGMENT_SHADER } from "./image-shader";
import { DITHER_PATTERN_CODES, DITHER_VERTEX_SHADER } from "./shader";

interface CreateDitherImageProgramOptions {
  canvas: HTMLCanvasElement;
  preset: DitherImagePreset;
  image: TexImageSource | null;
}

const FLAT_PIXEL = new Uint8Array([255, 255, 255, 255]);

const uploadTexture = (gl: WebGL2RenderingContext, image: TexImageSource | null) => {
  const texture = gl.createTexture();
  if (!texture) throw new Error("Dither texture could not be created");

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (image) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, FLAT_PIXEL);
  return texture;
};

export const createDitherImageProgram = ({
  canvas,
  preset,
  image,
}: CreateDitherImageProgramOptions): DitherImageProgram | null => {
  const gl = canvas.getContext("webgl2", DITHER_CONTEXT_ATTRIBUTES);
  if (!gl) return null;

  const program = linkDitherProgram({
    gl,
    vertex: DITHER_VERTEX_SHADER,
    fragment: DITHER_IMAGE_FRAGMENT_SHADER,
  });
  const texture = uploadTexture(gl, image);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const resolution = uniform("u_resolution");
  const cell = uniform("u_cell");
  const light = uniform("u_light");
  const lightRadius = uniform("u_lightRadius");
  const inner = uniform("u_inner");
  const time = uniform("u_time");
  // biome-ignore lint/correctness/useHookAtTopLevel: WebGL program binding, not a React hook
  gl.useProgram(program);
  gl.uniform1i(uniform("u_image"), 0);
  gl.uniform1f(uniform("u_mode"), image ? 0 : 1);
  gl.uniform1f(uniform("u_pattern"), DITHER_PATTERN_CODES[preset.pattern]);
  gl.uniform1f(uniform("u_lightGain"), preset.lightGain);
  gl.uniform1f(uniform("u_black"), preset.black);
  gl.uniform1f(uniform("u_white"), preset.white);
  gl.uniform1f(uniform("u_gamma"), preset.gamma);
  gl.uniform1f(uniform("u_gain"), preset.gain);
  gl.uniform1f(uniform("u_breath"), preset.breath);
  gl.uniform1f(uniform("u_bright"), preset.bright);
  gl.uniform1f(uniform("u_high"), preset.high);
  gl.uniform1f(uniform("u_noiseScale"), preset.noiseScale);
  gl.uniform2f(uniform("u_drift"), preset.drift[0], preset.drift[1]);
  gl.uniform4fv(uniform("u_ground"), new Float32Array(preset.ground));
  gl.uniform4fv(uniform("u_inkDeep"), new Float32Array(preset.inkDeep));
  gl.uniform4fv(uniform("u_inkBright"), new Float32Array(preset.inkBright));
  gl.uniform4fv(uniform("u_inkHigh"), new Float32Array(preset.inkHigh));
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);

  const runtime = { columns: 0, rows: 0, cellSize: 0, disposed: false };

  const render = (frame: DitherImageFrame) => {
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

    const reach = preset.lightRadius + (preset.haloRadius - preset.lightRadius) * frame.open;
    gl.uniform1f(lightRadius, reach * Math.max(frame.width, frame.height));
    gl.uniform1f(inner, frame.lensCore);
    gl.uniform2f(light, frame.light.x, frame.light.y);
    gl.uniform1f(time, (frame.elapsedMs * preset.speed) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const dispose = () => {
    if (runtime.disposed) return;

    runtime.disposed = true;
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };

  return { render, dispose };
};
