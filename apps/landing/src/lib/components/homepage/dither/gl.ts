export const DITHER_CONTEXT_ATTRIBUTES: WebGLContextAttributes = {
  alpha: true,
  premultipliedAlpha: true,
  antialias: false,
  depth: false,
  stencil: false,
  powerPreference: "low-power",
  failIfMajorPerformanceCaveat: true,
};

const compileShader = (gl: WebGL2RenderingContext, type: number, source: string) => {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Dither shader could not be created");

  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;

  const log = gl.getShaderInfoLog(shader) ?? "Dither shader failed to compile";
  gl.deleteShader(shader);
  throw new Error(log);
};

interface LinkDitherProgramOptions {
  gl: WebGL2RenderingContext;
  vertex: string;
  fragment: string;
}

const attachShaders = (
  { gl, vertex, fragment }: LinkDitherProgramOptions,
  program: WebGLProgram,
) => {
  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vertex);

  try {
    const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, fragment);
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    gl.deleteShader(fragmentShader);
  } finally {
    gl.deleteShader(vertexShader);
  }
};

export const linkDitherProgram = (options: LinkDitherProgramOptions) => {
  const { gl } = options;
  const program = gl.createProgram();
  if (!program) throw new Error("Dither program could not be created");

  try {
    attachShaders(options, program);
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;

    throw new Error(gl.getProgramInfoLog(program) ?? "Dither program failed to link");
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  }
};
