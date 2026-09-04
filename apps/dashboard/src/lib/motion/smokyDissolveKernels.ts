// biome-ignore-all lint/complexity/noExcessiveCognitiveComplexity: bilinear remap is one kernel
export const LATTICE_STEP_PX = 4;

const NOISE_GRID_SIZE = 64;
const NOISE_LCG_MULTIPLIER = 1_664_525;
const NOISE_LCG_INCREMENT = 1_013_904_223;
const NOISE_LCG_MODULUS = 4_294_967_296;
const NOISE_LCG_HALF_RANGE = 2_147_483_648;
const NOISE_COARSE_SCALE = 28;
const NOISE_FINE_SCALE = 14;
const NOISE_FINE_WEIGHT = 0.5;
const NOISE_FINE_OFFSET_X = 37.7;
const NOISE_FINE_OFFSET_Y = 11.3;
const NOISE_OCTAVE_NORMALISER = 1.5;

export interface NoiseField {
  readonly x: Float32Array;
  readonly y: Float32Array;
}

export const seedNoiseField = (seed: number): NoiseField => {
  const cells = NOISE_GRID_SIZE * NOISE_GRID_SIZE;
  const x = new Float32Array(cells);
  const y = new Float32Array(cells);
  let state = Math.abs(Math.trunc(seed)) % NOISE_LCG_MODULUS;

  for (let index = 0; index < cells; index += 1) {
    state = (state * NOISE_LCG_MULTIPLIER + NOISE_LCG_INCREMENT) % NOISE_LCG_MODULUS;
    x[index] = state / NOISE_LCG_HALF_RANGE - 1;
    state = (state * NOISE_LCG_MULTIPLIER + NOISE_LCG_INCREMENT) % NOISE_LCG_MODULUS;
    y[index] = state / NOISE_LCG_HALF_RANGE - 1;
  }

  return { x, y };
};

const smoothStep = (t: number) => t * t * (3 - 2 * t);

const wrapCell = (value: number) => ((value % NOISE_GRID_SIZE) + NOISE_GRID_SIZE) % NOISE_GRID_SIZE;

const gridAt = (grid: Float32Array, x: number, y: number) => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = smoothStep(x - xi);
  const fy = smoothStep(y - yi);
  const x0 = wrapCell(xi);
  const x1 = (x0 + 1) % NOISE_GRID_SIZE;
  const row0 = wrapCell(yi) * NOISE_GRID_SIZE;
  const row1 = ((wrapCell(yi) + 1) % NOISE_GRID_SIZE) * NOISE_GRID_SIZE;
  const top = grid[row0 + x0] + (grid[row0 + x1] - grid[row0 + x0]) * fx;
  const bottom = grid[row1 + x0] + (grid[row1 + x1] - grid[row1 + x0]) * fx;

  return top + (bottom - top) * fy;
};

export const sampleNoise = (grid: Float32Array, px: number, py: number) =>
  (gridAt(grid, px / NOISE_COARSE_SCALE, py / NOISE_COARSE_SCALE) +
    NOISE_FINE_WEIGHT *
      gridAt(
        grid,
        px / NOISE_FINE_SCALE + NOISE_FINE_OFFSET_X,
        py / NOISE_FINE_SCALE + NOISE_FINE_OFFSET_Y,
      )) /
  NOISE_OCTAVE_NORMALISER;

export interface LatticeOffsetsOptions {
  readonly noise: NoiseField;
  readonly offsetsX: Float32Array;
  readonly offsetsY: Float32Array;
  readonly latticeWidth: number;
  readonly latticeHeight: number;
  readonly padDevice: number;
  readonly pixelRatio: number;
  readonly displacementPx: number;
  readonly driftX: number;
  readonly driftY: number;
}

export const computeLatticeOffsets = ({
  noise,
  offsetsX,
  offsetsY,
  latticeWidth,
  latticeHeight,
  padDevice,
  pixelRatio,
  displacementPx,
  driftX,
  driftY,
}: LatticeOffsetsOptions) => {
  const halfDevice = (displacementPx / 2) * pixelRatio;

  for (let ly = 0; ly < latticeHeight; ly += 1) {
    const py = (ly * LATTICE_STEP_PX - padDevice) / pixelRatio;
    for (let lx = 0; lx < latticeWidth; lx += 1) {
      const px = (lx * LATTICE_STEP_PX - padDevice) / pixelRatio;
      const index = ly * latticeWidth + lx;
      offsetsX[index] = halfDevice * sampleNoise(noise.x, px - driftX, py - driftY);
      offsetsY[index] = halfDevice * sampleNoise(noise.y, px - driftX, py - driftY);
    }
  }
};

export interface BoxBlurOptions {
  readonly source: Uint8ClampedArray;
  readonly destination: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
}

export interface BoxBlurVerticalOptions extends BoxBlurOptions {
  readonly straight: boolean;
}

const UNPREMULTIPLY_MIN_ALPHA = 0.5;
const UNPREMULTIPLY_MAX_ALPHA = 254.6;
const BILINEAR_CORNER_X = [0, 1, 0, 1];
const BILINEAR_CORNER_Y = [0, 0, 1, 1];

export const boxBlurHorizontal = ({
  source,
  destination,
  width,
  height,
  radius,
}: BoxBlurOptions) => {
  const inverse = 1 / (2 * radius + 1);

  for (let y = 0; y < height; y += 1) {
    const base = y * width * 4;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let sumA = 0;
    for (let x = 0; x <= radius && x < width; x += 1) {
      const i = base + x * 4;
      sumR += source[i];
      sumG += source[i + 1];
      sumB += source[i + 2];
      sumA += source[i + 3];
    }
    for (let x = 0; x < width; x += 1) {
      const out = base + x * 4;
      destination[out] = sumR * inverse;
      destination[out + 1] = sumG * inverse;
      destination[out + 2] = sumB * inverse;
      destination[out + 3] = sumA * inverse;
      const ahead = x + radius + 1;
      if (ahead < width) {
        const i = base + ahead * 4;
        sumR += source[i];
        sumG += source[i + 1];
        sumB += source[i + 2];
        sumA += source[i + 3];
      }
      const behind = x - radius;
      if (behind >= 0) {
        const i = base + behind * 4;
        sumR -= source[i];
        sumG -= source[i + 1];
        sumB -= source[i + 2];
        sumA -= source[i + 3];
      }
    }
  }
};

export const boxBlurVertical = ({
  source,
  destination,
  width,
  height,
  radius,
  straight,
}: BoxBlurVerticalOptions) => {
  const stride = width * 4;
  const inverse = 1 / (2 * radius + 1);

  for (let x = 0; x < width; x += 1) {
    const base = x * 4;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let sumA = 0;
    for (let y = 0; y <= radius && y < height; y += 1) {
      const i = base + y * stride;
      sumR += source[i];
      sumG += source[i + 1];
      sumB += source[i + 2];
      sumA += source[i + 3];
    }
    for (let y = 0; y < height; y += 1) {
      const out = base + y * stride;
      const alpha = sumA * inverse;
      const unpremultiply =
        straight && alpha > UNPREMULTIPLY_MIN_ALPHA && alpha < UNPREMULTIPLY_MAX_ALPHA;
      const gain = unpremultiply ? 255 / alpha : 1;
      destination[out] = sumR * inverse * gain;
      destination[out + 1] = sumG * inverse * gain;
      destination[out + 2] = sumB * inverse * gain;
      destination[out + 3] = alpha;
      const ahead = y + radius + 1;
      if (ahead < height) {
        const i = base + ahead * stride;
        sumR += source[i];
        sumG += source[i + 1];
        sumB += source[i + 2];
        sumA += source[i + 3];
      }
      const behind = y - radius;
      if (behind >= 0) {
        const i = base + behind * stride;
        sumR -= source[i];
        sumG -= source[i + 1];
        sumB -= source[i + 2];
        sumA -= source[i + 3];
      }
    }
  }
};

export interface RemapOptions {
  readonly destination: Uint8ClampedArray;
  readonly destinationWidth: number;
  readonly destinationHeight: number;
  readonly step: number;
  readonly straight: boolean;
  readonly source: Uint8ClampedArray;
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  readonly offsetsX: Float32Array;
  readonly offsetsY: Float32Array;
  readonly latticeWidth: number;
  readonly padDevice: number;
}

export const remapDisplaced = ({
  destination,
  destinationWidth,
  destinationHeight,
  step,
  straight,
  source,
  sourceWidth,
  sourceHeight,
  offsetsX,
  offsetsY,
  latticeWidth,
  padDevice,
}: RemapOptions) => {
  const inverseLattice = 1 / LATTICE_STEP_PX;

  for (let yDest = 0; yDest < destinationHeight; yDest += 1) {
    const yWork = yDest * step;
    const latticeY = yWork * inverseLattice;
    const latticeRow = Math.trunc(latticeY);
    const fy = latticeY - latticeRow;
    const rowTop = latticeRow * latticeWidth;
    const rowBottom = rowTop + latticeWidth;
    for (let xDest = 0; xDest < destinationWidth; xDest += 1) {
      const cursor = (yDest * destinationWidth + xDest) * 4;
      const xWork = xDest * step;
      const latticeX = xWork * inverseLattice;
      const latticeColumn = Math.trunc(latticeX);
      const fx = latticeX - latticeColumn;
      const top = rowTop + latticeColumn;
      const bottom = rowBottom + latticeColumn;
      const shiftX =
        (offsetsX[top] + (offsetsX[top + 1] - offsetsX[top]) * fx) * (1 - fy) +
        (offsetsX[bottom] + (offsetsX[bottom + 1] - offsetsX[bottom]) * fx) * fy;
      const shiftY =
        (offsetsY[top] + (offsetsY[top + 1] - offsetsY[top]) * fx) * (1 - fy) +
        (offsetsY[bottom] + (offsetsY[bottom + 1] - offsetsY[bottom]) * fx) * fy;
      const sampleX = xWork - padDevice + shiftX;
      const sampleY = yWork - padDevice + shiftY;
      const originX = Math.floor(sampleX);
      const originY = Math.floor(sampleY);
      if (originX < -1 || originX > sourceWidth - 1 || originY < -1 || originY > sourceHeight - 1) {
        destination[cursor] = 0;
        destination[cursor + 1] = 0;
        destination[cursor + 2] = 0;
        destination[cursor + 3] = 0;
        continue;
      }
      const u = sampleX - originX;
      const v = sampleY - originY;
      let red = 0;
      let green = 0;
      let blue = 0;
      let alpha = 0;
      for (let corner = 0; corner < BILINEAR_CORNER_X.length; corner += 1) {
        const cornerX = originX + BILINEAR_CORNER_X[corner];
        const cornerY = originY + BILINEAR_CORNER_Y[corner];
        if (cornerX < 0 || cornerY < 0 || cornerX >= sourceWidth || cornerY >= sourceHeight) {
          continue;
        }
        const weightX = BILINEAR_CORNER_X[corner] === 0 ? 1 - u : u;
        const weightY = BILINEAR_CORNER_Y[corner] === 0 ? 1 - v : v;
        const weight = weightX * weightY;
        const index = (cornerY * sourceWidth + cornerX) * 4;
        red += source[index] * weight;
        green += source[index + 1] * weight;
        blue += source[index + 2] * weight;
        alpha += source[index + 3] * weight;
      }
      const unpremultiply =
        straight && alpha > UNPREMULTIPLY_MIN_ALPHA && alpha < UNPREMULTIPLY_MAX_ALPHA;
      const gain = unpremultiply ? 255 / alpha : 1;
      destination[cursor] = red * gain;
      destination[cursor + 1] = green * gain;
      destination[cursor + 2] = blue * gain;
      destination[cursor + 3] = alpha;
    }
  }
};

export const premultiply = (pixels: Uint8ClampedArray) => {
  const premultiplied = new Uint8ClampedArray(pixels.length);

  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3];
    premultiplied[i] = (pixels[i] * alpha) / 255;
    premultiplied[i + 1] = (pixels[i + 1] * alpha) / 255;
    premultiplied[i + 2] = (pixels[i + 2] * alpha) / 255;
    premultiplied[i + 3] = alpha;
  }

  return premultiplied;
};
