import type { ReintersectChildrenProps, ReintersectStructuredChildrenProps } from "./types";

/** Props accepted by {@link Video}. */
export interface VideoProps {
  /** An uploaded video asset identifier. */
  readonly assetId: string;
}

/** Props accepted by {@link VideoMoment}. */
export interface VideoMomentProps {
  /** The uploaded video asset identifier. */
  readonly assetId: string;
  /** A short label shown after the timestamp, at most 200 characters. */
  readonly label: string;
  /** The moment's offset in whole milliseconds, from 0 to 86,400,000. */
  readonly timeMs: number;
}

/** Props accepted by {@link CustomEmoji}. */
export interface CustomEmojiProps {
  /** The workspace custom emoji identifier. */
  readonly id: string;
  /** The lowercase emoji name: 2 to 32 letters, digits, or `_`, `+`, `.`, `-`. */
  readonly name: string;
}

/** Providers whose objects can be referenced with {@link Reference}. */
export type ReintersectReferenceProvider =
  | "github"
  | "granola"
  | "integration"
  | "linear"
  | "reintersect"
  | "web";

/** How a {@link Reference} appears: an inline chip, a block card, or a plain link. */
export type ReintersectReferenceDisplay = "block" | "chip" | "link";

/** Props accepted by {@link Reference}. */
export interface ReferenceProps {
  /** How the reference appears. @defaultValue `"chip"` */
  readonly display?: ReintersectReferenceDisplay;
  /** The provider's identifier; integration references use `<appId>:<kind>:<externalId>`. */
  readonly identifier: string;
  /** The provider that owns the referenced object. */
  readonly provider: ReintersectReferenceProvider;
  /** An optional title, at most 1,024 characters; links use it as their text. */
  readonly title?: string;
  /** The object's absolute `https` URL. */
  readonly url: string;
}

/** Props accepted by {@link Table} and {@link TableRow}. */
export type TableProps = ReintersectStructuredChildrenProps;

/** Horizontal alignment of a table cell's content. */
export type ReintersectTableCellAlign = "center" | "left" | "right";

/** Props accepted by {@link TableHeader} and {@link TableCell}. */
export interface TableCellProps extends ReintersectChildrenProps {
  /** The content alignment. */
  readonly align?: ReintersectTableCellAlign;
  /** The number of columns the cell spans, from 1 to 20. @defaultValue `1` */
  readonly colspan?: number;
  /** The number of rows the cell spans, from 1 to 20. @defaultValue `1` */
  readonly rowspan?: number;
}
