export type CopyCategory = "text" | "attribute" | "call" | "field" | "sentence";

export type Category = CopyCategory | "catalog" | "warning" | "suppression" | "parse";

export interface Finding {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly text: string;
  readonly category: Category;
  readonly context: string;
  readonly ignored: boolean;
  readonly reason?: string;
}

export interface RawFinding {
  readonly offset: number;
  readonly text: string;
  readonly category: Category;
  readonly context: string;
}

export interface AttributeRoot {
  readonly kind: "attribute";
  readonly name: string;
}

export interface TextRoot {
  readonly kind: "text";
  readonly element: string;
}

export type RootContext = AttributeRoot | TextRoot;

export interface ScriptSegment {
  readonly start: number;
  readonly text: string;
  readonly kind: "statements" | "expression";
  readonly root?: RootContext;
}

export interface SuppressedRange {
  readonly start: number;
  readonly end: number;
  readonly reason: string;
}

export interface Directive {
  readonly line: number;
  readonly offset: number;
  readonly scope: "node" | "file";
  readonly style: "line" | "block";
  readonly reason: string;
}

export interface MarkupScan {
  readonly findings: ReadonlyArray<RawFinding>;
  readonly segments: ReadonlyArray<ScriptSegment>;
  readonly suppressed: ReadonlyArray<SuppressedRange>;
}

export interface SourceFile {
  readonly file: string;
  readonly source: string;
}

export interface FileScan {
  readonly findings: ReadonlyArray<Finding>;
  readonly references: ReadonlyArray<string>;
}

export interface CatalogFile {
  readonly path: string;
  readonly content: string;
}

export interface AuditOptions {
  readonly json: string | undefined;
  readonly frequency: boolean;
  readonly verbose: boolean;
  readonly roots: ReadonlyArray<string>;
}
