declare module "@shuding/opentype.js" {
  interface OpentypeRenderOptions {
    readonly kerning?: boolean;
  }

  const opentype: {
    readonly Font: {
      readonly prototype: { defaultRenderOptions: OpentypeRenderOptions };
    };
  };

  export default opentype;
}
