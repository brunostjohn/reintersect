import { Array, Schema } from "effect";

export const ConnectorHistoryDaysSchema = Schema.Literal(30, 90, 365);

export type ConnectorHistoryDays = Schema.Schema.Type<typeof ConnectorHistoryDaysSchema>;

export const FREE_IMPORT_WINDOW_DAYS = 30;

const FREE_IMPORT_WINDOWS: ReadonlyArray<ConnectorHistoryDays> = [FREE_IMPORT_WINDOW_DAYS];
const PAID_IMPORT_WINDOWS: ReadonlyArray<ConnectorHistoryDays> = [30, 90, 365];

export const importWindowForPlan = (paid: boolean) =>
  paid ? PAID_IMPORT_WINDOWS : FREE_IMPORT_WINDOWS;

export interface ImportWindowPlanOptions {
  readonly days: number;
  readonly paid: boolean;
}

export const importWindowAllowed = ({ days, paid }: ImportWindowPlanOptions) =>
  Array.some(importWindowForPlan(paid), (allowed) => allowed === days);

export interface ClampImportWindowOptions {
  readonly days: ConnectorHistoryDays;
  readonly paid: boolean;
}

export const clampImportWindow = ({ days, paid }: ClampImportWindowOptions) =>
  importWindowAllowed({ days, paid }) ? days : FREE_IMPORT_WINDOW_DAYS;
