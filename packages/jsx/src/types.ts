import type {
  ReintersectCodeBlockLanguage,
  ReintersectEmojiName,
  ReintersectMimeType,
} from "./documentValues.generated";

declare const reintersectElementBrand: unique symbol;
declare const reintersectDocumentInputBrand: unique symbol;

/** An opaque authoring value produced by Reintersect JSX components. */
export interface ReintersectElement {
  readonly [reintersectElementBrand]: true;
}

/** A rendered in-memory document that may still contain binary asset sources. */
export interface ReintersectDocumentInput {
  readonly [reintersectDocumentInputBrand]: true;
}

/** Controls how an authoring element is rendered before an SDK request. */
export interface RenderReintersectOptions {
  /** Reject freestanding inline content instead of inferring paragraphs. @defaultValue `false` */
  readonly strict?: boolean;
}

/** Any value accepted as ordinary Reintersect JSX content. */
export type ReintersectChild =
  | ReintersectElement
  | ReadonlyArray<ReintersectChild>
  | string
  | number
  | boolean
  | null
  | undefined;

/** Children accepted by containers that require structural elements rather than text. */
export type ReintersectStructuredChild =
  | ReintersectElement
  | ReadonlyArray<ReintersectStructuredChild>
  | false
  | null
  | undefined;

/** Plain values accepted by text-only components such as {@link CodeBlock}. */
export type ReintersectTextChild =
  | ReadonlyArray<ReintersectTextChild>
  | string
  | number
  | boolean
  | null
  | undefined;

/** Props for components with optional ordinary children. */
export interface ReintersectChildrenProps {
  /** Content rendered inside the component. */
  readonly children?: ReintersectChild;
}

/** Props for components that require ordinary children. */
export interface ReintersectRequiredChildrenProps {
  /** Content rendered inside the component. */
  readonly children: ReintersectChild;
}

/** Props for components whose children must be structural elements. */
export interface ReintersectStructuredChildrenProps {
  /** Structural content rendered inside the component. */
  readonly children: ReintersectStructuredChild;
}

/** Props for components that accept only plain textual children. */
export interface ReintersectTextChildrenProps {
  /** Plain text, finite numbers, arrays, or nullable conditional content. */
  readonly children?: ReintersectTextChild;
}

/** Props accepted by {@link OrderedList}. */
export interface OrderedListProps extends ReintersectStructuredChildrenProps {
  /** The first displayed number. Must be a positive integer. @defaultValue `1` */
  readonly start?: number;
}

/** Props accepted by {@link Heading}. */
export interface HeadingProps extends ReintersectChildrenProps {
  /** The heading depth. @defaultValue `1` */
  readonly level?: 1 | 2 | 3;
}

/** Props accepted by {@link CodeBlock}. */
export interface CodeBlockProps extends ReintersectTextChildrenProps {
  /** A supported syntax-highlighting language or alias. */
  readonly language?: ReintersectCodeBlockLanguage;
}

/** Props accepted by {@link Emoji}. */
export interface EmojiProps {
  /** The canonical stored emoji name. */
  readonly name: ReintersectEmojiName;
}

/** Resource kinds that can be referenced with {@link Mention}. */
export type ReintersectMentionType = "circle" | "conversation" | "person";

interface MentionByIdProps {
  /** The canonical resource identifier. */
  readonly id: string;
  readonly slug?: never;
  /** The kind of resource being mentioned. */
  readonly type: ReintersectMentionType;
}

interface CircleMentionBySlugProps {
  readonly id?: never;
  /** An exact, case-sensitive circle slug. */
  readonly slug: string;
  readonly type: "circle";
}

/** Props accepted by {@link Mention}; exactly one of `id` or circle-only `slug` is required. */
export type MentionProps = MentionByIdProps | CircleMentionBySlugProps;

/** Binary sources accepted by source-backed {@link Image} and {@link File} components. */
export type ReintersectAssetSource = ArrayBuffer | Blob | Uint8Array;

/** References an asset that has already been uploaded. */
export interface ReintersectExistingAssetProps {
  /** The existing asset identifier. */
  readonly assetId: string;
  readonly name?: never;
  readonly source?: never;
  readonly type?: never;
}

/** Describes a new binary asset that the SDK uploads before submitting a reply. */
export interface ReintersectSourceAssetProps<
  Source extends ReintersectAssetSource = ReintersectAssetSource,
> {
  readonly assetId?: never;
  /** The display filename, including its extension when appropriate. */
  readonly name: string;
  /** The bytes or Blob to upload. */
  readonly source: Source;
  /** The canonical MIME type, which must agree with a typed Blob source. */
  readonly type: ReintersectMimeType;
}

export interface ImageSharedProps {
  /** Accessible alternative text for the image. */
  readonly alt?: string;
}

/** Props accepted by {@link Image}. */
export type ImageProps<Source extends ReintersectAssetSource = ReintersectAssetSource> =
  ImageSharedProps & (ReintersectExistingAssetProps | ReintersectSourceAssetProps<Source>);

/** Props accepted by {@link File}. */
export type FileProps<Source extends ReintersectAssetSource = ReintersectAssetSource> =
  | ReintersectExistingAssetProps
  | ReintersectSourceAssetProps<Source>;

/** Props accepted by {@link Link}. */
export interface LinkProps extends ReintersectRequiredChildrenProps {
  /** A safe HTTP, HTTPS, email, telephone, relative-path, query, or fragment destination. */
  readonly href: string;
  /** Optional advisory title for the destination. */
  readonly title?: string;
}

export type ReintersectFalsy = false | 0 | 0n | "" | null | undefined;
export type ReintersectTruthy<Value> = Exclude<Value, ReintersectFalsy>;

/** Props accepted by {@link Show}. */
export interface ShowProps<Value> {
  /** Static content or a function receiving the narrowed truthy value. */
  readonly children: ReintersectChild | ((value: ReintersectTruthy<Value>) => ReintersectChild);
  /** Content used when `when` is falsy. */
  readonly fallback?: ReintersectChild;
  /** The value whose JavaScript truthiness selects children or fallback. */
  readonly when: Value;
}

/** Props accepted by {@link For}. */
export interface ForProps<Item> {
  /** Creates content for each item and zero-based index. */
  readonly children: (item: Item, index: number) => ReintersectChild;
  /** The readonly items to render; falsy values select the fallback. */
  readonly each: ReadonlyArray<Item> | false | null | undefined;
  /** Content used when the collection is absent or empty. */
  readonly fallback?: ReintersectChild;
}

export interface RuntimeProps {
  readonly children?: ReintersectChild;
  readonly [name: string]: unknown;
}

export type { ReintersectCodeBlockLanguage, ReintersectEmojiName, ReintersectMimeType };
