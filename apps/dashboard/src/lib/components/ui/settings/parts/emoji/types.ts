export type CustomEmojiScope =
  | { readonly kind: "workspace" }
  | { readonly kind: "circle"; readonly teamId: string; readonly teamName: string };

export type CustomEmojiNameIssue = "format" | "reserved" | "taken";

export type CustomEmojiUploadIssue = "tooLarge" | "unsupportedType";
