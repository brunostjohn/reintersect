import type { ReintersectChild } from "@reintersect/jsx";
import type {
  AudienceProps,
  IconName,
  NumberDisplayProps,
  PersonSpec,
  StatusSpec,
  StatusState,
  Tone,
} from "./vocabulary";
import { audienceAttr, catalogElement } from "./element";

export type BadgeProps =
  | {
      readonly label: string;
      readonly tone?: "neutral";
      readonly icon?: IconName;
      readonly swatch?: never;
    }
  | {
      readonly label: string;
      readonly tone: Exclude<Tone, "neutral">;
      readonly icon?: never;
      readonly swatch?: never;
    }
  | {
      readonly label: string;
      readonly swatch: `#${string}`;
      readonly tone?: never;
      readonly icon?: never;
    };

export interface ListProps extends AudienceProps {
  readonly children: ReintersectChild;
}

export interface MetaItemProps {
  readonly icon?: IconName;
  readonly children: ReintersectChild;
}

export interface FactProps {
  readonly label: string;
  readonly children: ReintersectChild;
}

export interface MetricDelta {
  readonly value: number;
  readonly percent?: boolean;
  readonly goodWhen?: "up" | "down";
}

interface MetricBase {
  readonly label: string;
  readonly value: number;
  readonly delta?: MetricDelta;
  readonly trend?: ReadonlyArray<number>;
}

export type MetricProps = MetricBase & NumberDisplayProps;

interface ProgressBase extends AudienceProps {
  readonly value: number;
  readonly label?: string;
}

export type ProgressProps = ProgressBase &
  (
    | { readonly max?: number; readonly unit?: never }
    | { readonly max: number; readonly unit: string }
  );

export interface AvatarStackProps extends AudienceProps {
  readonly people: ReadonlyArray<PersonSpec>;
  readonly label?: string;
}

export interface ItemProps {
  readonly href?: string;
  readonly leading?: ReintersectChild;
  readonly description?: ReintersectChild;
  readonly trailing?: ReintersectChild;
  readonly children: ReintersectChild;
}

export interface StepProps {
  readonly label: string;
  readonly state: StatusState;
  readonly description?: string;
}

const slot = (name: string, content: ReintersectChild | undefined) =>
  content === undefined ? null : catalogElement(name, {}, content);

export const Badge = ({ icon, label, swatch, tone }: BadgeProps) =>
  catalogElement("uiBadge", { icon, label, swatch, tone });

export const Status = ({ label, state }: StatusSpec) =>
  catalogElement("uiStatus", { label, state });

export const Person = ({ avatarSrc, href, memberId, name }: PersonSpec) =>
  catalogElement("uiPerson", { avatarSrc, href, memberId, name });

export const MetaList = ({ audience, children }: ListProps) =>
  catalogElement("uiMetaList", { audience: audienceAttr(audience) }, children);

export const MetaItem = ({ children, icon }: MetaItemProps) =>
  catalogElement("uiMetaItem", { icon }, children);

export const Facts = ({ audience, children }: ListProps) =>
  catalogElement("uiFacts", { audience: audienceAttr(audience) }, children);

export const Fact = ({ children, label }: FactProps) =>
  catalogElement("uiFact", { label }, children);

export const Metrics = ({ audience, children }: ListProps) =>
  catalogElement("uiMetrics", { audience: audienceAttr(audience) }, children);

export const Metric = ({ currency, delta, format, label, trend, unit, value }: MetricProps) =>
  catalogElement("uiMetric", { currency, delta, format, label, trend, unit, value });

export const Progress = ({ audience, label, max, unit, value }: ProgressProps) =>
  catalogElement("uiProgress", { audience: audienceAttr(audience), label, max, unit, value });

export const AvatarStack = ({ audience, label, people }: AvatarStackProps) =>
  catalogElement("uiAvatarStack", { audience: audienceAttr(audience), label, people });

export const ItemList = ({ audience, children }: ListProps) =>
  catalogElement("uiItemList", { audience: audienceAttr(audience) }, children);

export const Item = ({ children, description, href, leading, trailing }: ItemProps) =>
  catalogElement("uiItem", { href }, [
    slot("uiItemLeading", leading),
    catalogElement("uiItemTitle", {}, children),
    slot("uiItemDescription", description),
    slot("uiItemTrailing", trailing),
  ]);

export const Steps = ({ audience, children }: ListProps) =>
  catalogElement("uiSteps", { audience: audienceAttr(audience) }, children);

export const Step = ({ description, label, state }: StepProps) =>
  catalogElement("uiStep", { description, label, state });
