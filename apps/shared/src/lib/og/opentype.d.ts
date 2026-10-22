declare module "@shuding/opentype.js" {
  interface OpentypeRenderOptions {
    readonly kerning?: boolean;
  }

  interface OpentypeGlyph {
    readonly index: number;
    readonly advanceWidth?: number;
  }

  interface OpentypeFont {
    readonly unitsPerEm: number;
    charToGlyph(char: string): OpentypeGlyph;
  }

  const opentype: {
    readonly Font: {
      readonly prototype: { defaultRenderOptions: OpentypeRenderOptions };
    };
    parse(buffer: ArrayBuffer): OpentypeFont;
  };

  export default opentype;
}
