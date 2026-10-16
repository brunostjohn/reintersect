import type { Schema } from "effect";
import type { BlockUiNodeName } from "#isomorphic/blockUi/names.ts";
import { ButtonAttrsSchema, MenuAttrsSchema, MenuItemAttrsSchema } from "./button.ts";
import { ChartAttrsSchema } from "./chart.ts";
import {
  AppAvatarStackAttrsSchema,
  AppImageAttrsSchema,
  AppPersonAttrsSchema,
  AvatarStackAttrsSchema,
  BadgeAttrsSchema,
  DurationAttrsSchema,
  FileAttrsSchema,
  IconAttrsSchema,
  ImageAttrsSchema,
  MetricAttrsSchema,
  PersonAttrsSchema,
  ProgressAttrsSchema,
  ReferenceAttrsSchema,
  StatusAttrsSchema,
  StepAttrsSchema,
  TimeAttrsSchema,
} from "./data.ts";
import {
  ChoiceAttrsSchema,
  ChoiceGroupAttrsSchema,
  DateTimePickerAttrsSchema,
  FormAttrsSchema,
  SelectAttrsSchema,
  TextInputAttrsSchema,
  ToggleAttrsSchema,
} from "./inputs.ts";
import {
  AudienceSlotAttrsSchema,
  BlockRootAttrsSchema,
  CalloutAttrsSchema,
  ColumnsAttrsSchema,
  FactAttrsSchema,
  HeaderAttrsSchema,
  ItemAttrsSchema,
  MetaItemAttrsSchema,
  QuoteAttrsSchema,
  RowAttrsSchema,
  SectionAttrsSchema,
  StackAttrsSchema,
  TabAttrsSchema,
  TabsAttrsSchema,
  TextAttrsSchema,
} from "./layout.ts";
import { AppTableAttrsSchema, TableAttrsSchema } from "./table.ts";
import { AudienceOnlyAttrsSchema, NoAttrsSchema } from "./vocabulary.ts";

export * from "./button.ts";
export * from "./chart.ts";
export * from "./data.ts";
export * from "./inputs.ts";
export * from "./layout.ts";
export * from "./reused.ts";
export * from "./table.ts";
export * from "./text.ts";
export * from "./vocabulary.ts";

export const BLOCK_UI_ATTRS_SCHEMAS = {
  uiBlock: BlockRootAttrsSchema,
  uiHeader: HeaderAttrsSchema,
  uiHeaderLeading: NoAttrsSchema,
  uiHeaderTitle: NoAttrsSchema,
  uiHeaderTrailing: NoAttrsSchema,
  uiSection: SectionAttrsSchema,
  uiFooter: NoAttrsSchema,
  uiStack: StackAttrsSchema,
  uiRow: RowAttrsSchema,
  uiColumns: ColumnsAttrsSchema,
  uiColumn: NoAttrsSchema,
  uiActions: AudienceOnlyAttrsSchema,
  uiMenu: MenuAttrsSchema,
  uiMenuItem: MenuItemAttrsSchema,
  uiMenuSeparator: NoAttrsSchema,
  uiMetaList: AudienceOnlyAttrsSchema,
  uiMetaItem: MetaItemAttrsSchema,
  uiFacts: AudienceOnlyAttrsSchema,
  uiFact: FactAttrsSchema,
  uiMetrics: AudienceOnlyAttrsSchema,
  uiMetric: MetricAttrsSchema,
  uiItemList: AudienceOnlyAttrsSchema,
  uiItem: ItemAttrsSchema,
  uiItemLeading: NoAttrsSchema,
  uiItemTitle: NoAttrsSchema,
  uiItemDescription: NoAttrsSchema,
  uiItemTrailing: NoAttrsSchema,
  uiSteps: AudienceOnlyAttrsSchema,
  uiStep: StepAttrsSchema,
  uiCallout: CalloutAttrsSchema,
  uiForm: FormAttrsSchema,
  uiTabs: TabsAttrsSchema,
  uiTab: TabAttrsSchema,
  uiChoiceGroup: ChoiceGroupAttrsSchema,
  uiChoice: ChoiceAttrsSchema,
  uiSelect: SelectAttrsSchema,
  uiDivider: AudienceOnlyAttrsSchema,
  uiProgress: ProgressAttrsSchema,
  uiAvatarStack: AppAvatarStackAttrsSchema,
  uiTable: AppTableAttrsSchema,
  uiChart: ChartAttrsSchema,
  uiImage: AppImageAttrsSchema,
  uiFile: FileAttrsSchema,
  uiReference: ReferenceAttrsSchema,
  uiButton: ButtonAttrsSchema,
  uiToggle: ToggleAttrsSchema,
  uiTextInput: TextInputAttrsSchema,
  uiDateTimePicker: DateTimePickerAttrsSchema,
  uiUnsupported: NoAttrsSchema,
  uiAudienceSlot: AudienceSlotAttrsSchema,
  uiText: TextAttrsSchema,
  uiProse: AudienceOnlyAttrsSchema,
  uiQuote: QuoteAttrsSchema,
  uiTime: TimeAttrsSchema,
  uiDuration: DurationAttrsSchema,
  uiIcon: IconAttrsSchema,
  uiBadge: BadgeAttrsSchema,
  uiStatus: StatusAttrsSchema,
  uiPerson: AppPersonAttrsSchema,
  uiUnsupportedInline: NoAttrsSchema,
} satisfies { readonly [Name in BlockUiNodeName]: Schema.Schema.AnyNoContext };

export const BLOCK_UI_STORED_ATTRS_SCHEMAS = {
  ...BLOCK_UI_ATTRS_SCHEMAS,
  uiAvatarStack: AvatarStackAttrsSchema,
  uiTable: TableAttrsSchema,
  uiImage: ImageAttrsSchema,
  uiPerson: PersonAttrsSchema,
} satisfies { readonly [Name in BlockUiNodeName]: Schema.Schema.AnyNoContext };

export type BlockUiNodeAttrs = {
  readonly [Name in BlockUiNodeName]: Schema.Schema.Type<(typeof BLOCK_UI_ATTRS_SCHEMAS)[Name]>;
};

export type StoredBlockUiNodeAttrs = {
  readonly [Name in BlockUiNodeName]: Schema.Schema.Type<
    (typeof BLOCK_UI_STORED_ATTRS_SCHEMAS)[Name]
  >;
};
