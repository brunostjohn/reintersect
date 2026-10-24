import type { IntegrationReferenceDetails } from "@reintersect/effect/schema/externalReferences";
import type {
  BlockUiNode,
  MenuItemAttr,
  MenuItemAttrs,
  Person,
  SelectOption,
  StatusState,
  TabAttrs,
  TableAttrs,
  TimeAttrs,
  Tone,
} from "#isomorphic/blockUi/index.ts";

export type IntegrationBlockMode =
  | { readonly kind: "interactive" }
  | { readonly kind: "static" }
  | { readonly kind: "cannot-act"; readonly reason: string };

export interface IntegrationBlockView {
  readonly id: string;
  readonly revision: number;
  readonly final: boolean;
}

export type IntegrationBlockInactiveReason = "uninstalled" | "retired";

export interface IntegrationBlockAudienceSlot {
  readonly slot: string;
  readonly tree: unknown;
}

export interface BlockUiAttribution {
  readonly name: string;
  readonly iconUrl?: string;
  readonly iconSrcset?: string;
  readonly iconTransformedAt?: number | null;
  readonly href?: string;
  readonly workspace?: string;
  readonly system?: boolean;
}

export type BlockUiAttributionIcon = Pick<
  BlockUiAttribution,
  "iconUrl" | "iconSrcset" | "iconTransformedAt"
>;

export interface BlockUiFrameHost {
  readonly attribution?: BlockUiAttribution;
  readonly bare?: boolean;
  readonly fromDevInstall?: boolean;
  readonly headingBase?: 2 | 3 | 4;
  readonly inactive?: IntegrationBlockInactiveReason;
}

export interface BlockUiImageRequest {
  readonly assetId: string;
  readonly width: number | undefined;
  readonly sizes: string;
}

export interface BlockUiImageSources {
  readonly src: string;
  readonly srcset?: string;
  readonly sizes?: string;
}

export interface BlockUiAssetAdapter {
  readonly imageUrl: (assetId: string) => string | undefined;
  readonly imageSources?: (request: BlockUiImageRequest) => BlockUiImageSources | undefined;
}

export interface IntegrationBlockRow extends IntegrationBlockView {
  readonly tree: unknown;
  readonly summary: string;
  readonly reopenable: boolean;
  readonly canReopen: boolean;
  readonly audienceSlots: ReadonlyArray<IntegrationBlockAudienceSlot>;
  readonly staleAfter: number | null;
  readonly readOnly?: boolean;
  readonly inactive?: IntegrationBlockInactiveReason;
  readonly attribution?: BlockUiAttribution;
  readonly developerMemberId?: string;
}

export type IntegrationBlockInputValue = string | boolean | ReadonlyArray<string> | null;

export interface IntegrationBlockInputValues {
  readonly [input: string]: IntegrationBlockInputValue;
}

export interface IntegrationBlockViewerValue {
  readonly input: string;
  readonly value: IntegrationBlockInputValue;
}

export interface IntegrationBlockVoter {
  readonly memberId: string;
  readonly name: string | undefined;
  readonly imageUrl: string | undefined;
}

export interface IntegrationBlockTally {
  readonly input: string;
  readonly value: string;
  readonly count: number;
  readonly voters: ReadonlyArray<IntegrationBlockVoter>;
}

export interface IntegrationBlockArgs {
  readonly blockId: string;
}

export interface DispatchNotice {
  readonly tone: Tone;
  readonly text: string;
}

export type DispatchFailureReason =
  | "stale"
  | "closed"
  | "forbidden"
  | "unavailable"
  | "uninstalled"
  | "failed";

export interface DispatchCompleted {
  readonly status: "completed";
  readonly notice?: DispatchNotice;
  readonly fieldErrors?: { readonly [input: string]: string };
  readonly openUrl?: string;
}

export interface DispatchFailed {
  readonly status: "failed";
  readonly reason: DispatchFailureReason;
}

export type DispatchOutcome = DispatchCompleted | DispatchFailed;

export interface DispatchOptions {
  readonly blockId: string;
  readonly revision: number;
  readonly ref: string;
  readonly input?: IntegrationBlockInputValues;
}

export interface SetViewerValueOptions {
  readonly blockId: string;
  readonly input: string;
  readonly value: IntegrationBlockInputValue;
}

export interface SearchOptionsRequest {
  readonly blockId: string;
  readonly revision: number;
  readonly ref: string;
  readonly query: string;
}

export interface IntegrationBlockSearchOption {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
}

export type SearchOutcome =
  | { readonly status: "completed"; readonly options: ReadonlyArray<IntegrationBlockSearchOption> }
  | { readonly status: "failed" };

export interface IntegrationBlockActionsAdapter {
  readonly dispatch: (options: DispatchOptions) => Promise<DispatchOutcome>;
  readonly setViewerValue: (options: SetViewerValueOptions) => void;
  readonly reopen: (blockId: string) => void;
  readonly searchOptions: (request: SearchOptionsRequest) => Promise<SearchOutcome>;
  readonly refresh?: (blockId: string) => void;
}

export type OptionSearchState =
  | { readonly status: "idle" }
  | {
      readonly status: "searching" | "failed" | "completed";
      readonly query: string;
      readonly options: ReadonlyArray<IntegrationBlockSearchOption>;
    };

export type ChoiceResultsSource = "none" | "host" | "integration";

export interface ChoiceResult {
  readonly count: number;
  readonly fill: number;
  readonly voters: ReadonlyArray<IntegrationBlockVoter>;
  readonly leading: boolean;
}

export interface ChoiceResults {
  readonly byValue: { readonly [value: string]: ChoiceResult };
  readonly respondents: number | undefined;
}

export interface ChoiceOptionView {
  readonly value: string;
  readonly label: string;
  readonly description: string | undefined;
  readonly result: ChoiceResult | undefined;
}

export type ChoiceAppearance = "list" | "segmented" | "chips";

export interface SelectOptionGroup {
  readonly heading: string;
  readonly options: ReadonlyArray<SelectOption>;
}

export type FormFieldKind = "text" | "date" | "choice" | "toggle" | "select";

export interface FormFieldSpec {
  readonly name: string;
  readonly kind: FormFieldKind;
  readonly required: boolean;
  readonly initial: IntegrationBlockInputValue;
}

export interface MenuEntry {
  readonly key: number;
  readonly item: MenuItemAttrs | undefined;
}

export interface TabEntry {
  readonly key: string;
  readonly tab: TabAttrs;
  readonly panel: BlockUiNode;
}

export type TableColumn = TableAttrs["columns"][number];

export type TableRow = TableAttrs["rows"][number];

export type SortDirection = "ascending" | "descending";

export interface TableSort {
  readonly key: string;
  readonly direction: SortDirection;
}

export type TableCellView =
  | { readonly kind: "empty" }
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "number"; readonly value: number }
  | { readonly kind: "status"; readonly state: StatusState; readonly label?: string }
  | { readonly kind: "person"; readonly person: Person }
  | { readonly kind: "time"; readonly datetime: string; readonly dateOnly: boolean }
  | { readonly kind: "badge"; readonly label: string; readonly tone?: Tone }
  | { readonly kind: "link"; readonly label: string; readonly href: string };

export interface StackedTableField {
  readonly column: TableColumn;
  readonly view: TableCellView;
}

export interface StackedTableRow {
  readonly key: string;
  readonly titleColumn: TableColumn;
  readonly title: TableCellView;
  readonly fields: ReadonlyArray<StackedTableField>;
  readonly href: string | undefined;
  readonly menu: ReadonlyArray<MenuItemAttr> | undefined;
}

export type ChartSlot = 1 | 2 | 3 | 4 | 5;

export interface ChartRow {
  readonly label: string;
  readonly [key: string]: string | number;
}

export type ToneRole = Tone;

export type StatusGlyph =
  | "circle-dot"
  | "circle-dashed"
  | "loader-circle"
  | "circle-check"
  | "triangle-alert"
  | "circle-x"
  | "circle-check-big"
  | "circle-slash"
  | "circle-minus"
  | "ban";

export interface StatusPresentation {
  readonly tone: ToneRole;
  readonly glyph: StatusGlyph;
  readonly text: () => string;
}

export interface StatusText {
  readonly visible: string;
  readonly spoken: string;
}

export type TimeFormat = NonNullable<TimeAttrs["format"]>;

export type IntegrationGrantedDetails = Extract<IntegrationReferenceDetails, { access: "granted" }>;

export type IntegrationWithheldAccess = Exclude<IntegrationReferenceDetails["access"], "granted">;
