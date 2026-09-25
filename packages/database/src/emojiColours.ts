export interface EmojiColourMapPayload {
  readonly backgroundStyle: ReadonlyArray<string>;
  readonly textStyle: string;
  readonly borderStyleReacted: ReadonlyArray<string>;
  readonly borderStyleUnreacted: ReadonlyArray<string>;
}
