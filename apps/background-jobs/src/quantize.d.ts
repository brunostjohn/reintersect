declare module "@lokesh.dhakar/quantize" {
  interface ColorMap {
    palette(): Array<[number, number, number]>;
  }

  function quantize(
    pixels: ReadonlyArray<readonly [number, number, number]>,
    maxColors: number,
  ): ColorMap | false;

  export = quantize;
}
