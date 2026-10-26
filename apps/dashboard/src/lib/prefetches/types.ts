export interface WarmImage {
  readonly src: string;
  readonly srcset?: string;
  readonly sizes?: string;
  readonly sources?: readonly { readonly type: string; readonly srcset: string }[];
}
