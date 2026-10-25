import { afterEach, describe, expect, it, vi } from "vitest";
import { DITHER_PRESETS } from "./presets";
import { createDitherProgram } from "./program";

const FRAME = { left: 140, top: 180, right: 1297, bottom: 1240 };
const AVOID = [{ left: 20, top: 30, right: 400, bottom: 160 }];
const VIEW = { pixelRatio: 2, intensity: 1, order: 1, find: null, frame: FRAME, avoid: AVOID };

interface ContextOptions {
  failingShader?: number;
  links?: boolean;
  lost?: boolean;
}

const createContext = ({ failingShader = 0, links = true, lost = false }: ContextOptions = {}) => {
  const loseContext = vi.fn<() => void>();
  const gl = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    COMPILE_STATUS: 3,
    LINK_STATUS: 4,
    TRIANGLES: 5,
    BLEND: 6,
    DEPTH_TEST: 7,
    createShader: vi.fn((type: number) => ({ type })),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn((shader: { type: number }) => shader.type !== failingShader),
    getShaderInfoLog: vi.fn(() => "compile failed"),
    deleteShader: vi.fn(),
    createProgram: vi.fn(() => ({ program: true })),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => links),
    getProgramInfoLog: vi.fn(() => "link failed"),
    deleteProgram: vi.fn(),
    getUniformLocation: vi.fn((_program: unknown, name: string) => ({ name })),
    useProgram: vi.fn(),
    uniform1f: vi.fn(),
    uniform1i: vi.fn(),
    uniform2f: vi.fn(),
    uniform4f: vi.fn(),
    uniform4fv: vi.fn(),
    disable: vi.fn(),
    viewport: vi.fn(),
    drawArrays: vi.fn(),
    isContextLost: vi.fn(() => lost),
    getExtension: vi.fn(() => ({ loseContext })),
  };

  return { gl, loseContext };
};

const createCanvas = (context: ReturnType<typeof createContext>["gl"] | null) => {
  const canvas = document.createElement("canvas");
  Object.defineProperty(canvas, "getContext", { value: vi.fn(() => context) });
  return canvas;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("dither program", () => {
  it("returns null without a WebGL2 context", () => {
    const canvas = createCanvas(null);

    expect(createDitherProgram({ canvas, preset: DITHER_PRESETS.hero })).toBeNull();
  });

  it.each([
    ["vertex", 1, 1],
    ["fragment", 2, 2],
  ])(
    "throws and deletes partial resources when the %s shader fails to compile",
    (_stage, failingShader, deletedShaders) => {
      const { gl } = createContext({ failingShader });
      const canvas = createCanvas(gl);

      expect(() => createDitherProgram({ canvas, preset: DITHER_PRESETS.hero })).toThrow(
        "compile failed",
      );
      expect(gl.deleteShader).toHaveBeenCalledTimes(deletedShaders);
      expect(gl.deleteProgram).toHaveBeenCalledOnce();
      expect(gl.useProgram).not.toHaveBeenCalled();
    },
  );

  it("throws and deletes the program when linking fails", () => {
    const { gl } = createContext({ links: false });
    const canvas = createCanvas(gl);

    expect(() => createDitherProgram({ canvas, preset: DITHER_PRESETS.hero })).toThrow(
      "link failed",
    );
    expect(gl.deleteProgram).toHaveBeenCalledOnce();
  });

  it("uploads the preset once and sizes the backing store to whole cells", () => {
    const { gl } = createContext();
    const canvas = createCanvas(gl);
    const preset = DITHER_PRESETS.hero;
    const program = createDitherProgram({ canvas, preset });
    if (!program) throw new Error("Expected a dither program");

    expect(gl.uniform4fv).toHaveBeenCalledWith(
      { name: "u_inkDeep" },
      new Float32Array(preset.inkDeep),
    );
    program.render({ elapsedMs: 0, width: 1437, height: 1300, ...VIEW });
    const cellSize = preset.cell / VIEW.pixelRatio;
    const columns = Math.ceil(1437 / cellSize);
    const rows = Math.ceil(1300 / cellSize);
    expect(canvas.width).toBe(columns);
    expect(canvas.height).toBe(rows);
    expect(canvas.style.width).toBe(`${columns * cellSize}px`);
    expect(canvas.style.height).toBe(`${rows * cellSize}px`);
    expect(gl.uniform1f).toHaveBeenCalledWith({ name: "u_cell" }, cellSize);
    expect(gl.uniform1f).toHaveBeenCalledWith({ name: "u_intensity" }, 1);
    expect(gl.uniform1f).toHaveBeenCalledWith({ name: "u_pattern" }, 1);
    expect(gl.uniform1i).toHaveBeenCalledWith({ name: "u_avoidCount" }, 1);
    const uploaded = gl.uniform4fv.mock.calls.find(([location]) => location.name === "u_avoid[0]");
    expect(Array.from(uploaded?.[1] as Float32Array).slice(0, 4)).toEqual([20, 30, 400, 160]);
    expect(gl.viewport).toHaveBeenCalledWith(0, 0, columns, rows);
    expect(gl.uniform2f).toHaveBeenCalledWith({ name: "u_resolution" }, columns, rows);
    expect(gl.uniform4f).toHaveBeenCalledWith({ name: "u_frame" }, 140, 180, 1297, 1240);
    expect(gl.drawArrays).toHaveBeenCalledWith(gl.TRIANGLES, 0, 3);
  });

  it("uploads scaled time in seconds and skips resize work when the size is unchanged", () => {
    const { gl } = createContext();
    const canvas = createCanvas(gl);
    const program = createDitherProgram({ canvas, preset: DITHER_PRESETS.hero });
    if (!program) throw new Error("Expected a dither program");

    program.render({ elapsedMs: 0, width: 1437, height: 1300, ...VIEW });
    program.render({ elapsedMs: 2500, width: 1437, height: 1300, ...VIEW });
    expect(gl.viewport).toHaveBeenCalledOnce();
    expect(gl.uniform1f).toHaveBeenLastCalledWith({ name: "u_time" }, 2.5);
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);
  });

  it("uploads the order and a find patch only for a find-capable preset", () => {
    const { gl } = createContext();
    const canvas = createCanvas(gl);
    const preset = DITHER_PRESETS.knows;
    const program = createDitherProgram({ canvas, preset });
    if (!program) throw new Error("Expected a dither program");

    expect(gl.uniform2f).toHaveBeenCalledWith(
      { name: "u_findShape" },
      (preset.find?.width ?? 0) / 2,
      preset.find?.gain,
    );
    program.render({
      elapsedMs: 0,
      width: 1437,
      height: 1300,
      ...VIEW,
      order: 0.25,
      find: { x: 0.4, strength: 0.75 },
    });
    expect(gl.uniform1f).toHaveBeenCalledWith({ name: "u_order" }, 0.25);
    expect(gl.uniform2f).toHaveBeenLastCalledWith({ name: "u_find" }, 0.4, 0.75);
  });

  it("ignores a find patch on a preset without one", () => {
    const { gl } = createContext();
    const canvas = createCanvas(gl);
    const program = createDitherProgram({ canvas, preset: DITHER_PRESETS.waiting });
    if (!program) throw new Error("Expected a dither program");

    expect(gl.uniform2f).toHaveBeenCalledWith({ name: "u_findShape" }, 0, 0);
    program.render({
      elapsedMs: 0,
      width: 1437,
      height: 1300,
      ...VIEW,
      find: { x: 0.4, strength: 1 },
    });
    expect(gl.uniform1f).toHaveBeenCalledWith({ name: "u_order" }, 1);
    expect(gl.uniform2f).toHaveBeenLastCalledWith({ name: "u_find" }, 0.4, 0);
  });

  it("freezes time for a static preset", () => {
    const { gl } = createContext();
    const canvas = createCanvas(gl);
    const program = createDitherProgram({
      canvas,
      preset: { ...DITHER_PRESETS.waiting, speed: 0 },
    });
    if (!program) throw new Error("Expected a dither program");

    program.render({ elapsedMs: 9000, width: 800, height: 600, ...VIEW });
    expect(gl.uniform1f).toHaveBeenLastCalledWith({ name: "u_time" }, 0);
  });

  it("skips drawing while the context is lost or the stage has no size", () => {
    const { gl } = createContext({ lost: true });
    const canvas = createCanvas(gl);
    const program = createDitherProgram({ canvas, preset: DITHER_PRESETS.hero });
    if (!program) throw new Error("Expected a dither program");

    program.render({ elapsedMs: 0, width: 1437, height: 1300, ...VIEW });
    gl.isContextLost.mockReturnValue(false);
    program.render({ elapsedMs: 0, width: 0, height: 1300, ...VIEW });
    expect(gl.drawArrays).not.toHaveBeenCalled();
  });

  it("deletes the program and loses the context once on dispose", () => {
    const { gl, loseContext } = createContext();
    const canvas = createCanvas(gl);
    const program = createDitherProgram({ canvas, preset: DITHER_PRESETS.hero });
    if (!program) throw new Error("Expected a dither program");

    program.dispose();
    program.dispose();
    program.render({ elapsedMs: 0, width: 1437, height: 1300, ...VIEW });
    expect(gl.deleteProgram).toHaveBeenCalledOnce();
    expect(loseContext).toHaveBeenCalledOnce();
    expect(gl.drawArrays).not.toHaveBeenCalled();
  });
});
