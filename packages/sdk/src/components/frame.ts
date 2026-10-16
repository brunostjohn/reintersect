import type { ReintersectChild, ReintersectElement } from "@reintersect/jsx";
import type { SectionHandle } from "./handles";
import type { AudienceProps, IconName, Tone } from "./vocabulary";
import { audienceAttr, catalogElement, sectionAttr } from "./element";

export interface BlockProps {
  readonly summary: string;
  readonly children?: ReintersectChild;
}

export interface HeaderProps {
  readonly href?: string;
  readonly leading?: ReintersectElement;
  readonly trailing?: ReintersectChild;
  readonly children: ReintersectChild;
}

export interface SectionProps extends AudienceProps {
  readonly handle?: SectionHandle;
  readonly title?: string;
  readonly collapsed?: boolean;
  readonly children: ReintersectChild;
}

export interface FlowProps {
  readonly children: ReintersectChild;
}

export type StackProps = AudienceProps & FlowProps;

export type RowProps = StackProps;

interface CalloutBase extends AudienceProps, FlowProps {
  readonly title?: string;
}

export type CalloutProps =
  | (CalloutBase & { readonly tone?: "neutral"; readonly icon?: IconName })
  | (CalloutBase & { readonly tone: Exclude<Tone, "neutral">; readonly icon?: never });

export interface TabsProps extends AudienceProps, FlowProps {
  readonly label?: string;
}

export interface TabProps extends FlowProps {
  readonly label: string;
  readonly icon?: IconName;
  readonly count?: number;
}

export const Block = ({ children, summary }: BlockProps) =>
  catalogElement("uiBlock", { summary }, children);

export const Header = ({ children, href, leading, trailing }: HeaderProps) =>
  catalogElement("uiHeader", { href }, [
    leading === undefined ? null : catalogElement("uiHeaderLeading", {}, leading),
    catalogElement("uiHeaderTitle", {}, children),
    trailing === undefined ? null : catalogElement("uiHeaderTrailing", {}, trailing),
  ]);

export const Section = ({ audience, children, collapsed, handle, title }: SectionProps) =>
  catalogElement(
    "uiSection",
    {
      audience: audienceAttr(audience),
      collapsed,
      handle: handle === undefined ? undefined : sectionAttr("Section", "handle", handle),
      title,
    },
    children,
  );

export const Footer = ({ children }: FlowProps) => catalogElement("uiFooter", {}, children);

export const Divider = ({ audience }: AudienceProps) =>
  catalogElement("uiDivider", { audience: audienceAttr(audience) });

export const Stack = ({ audience, children }: StackProps) =>
  catalogElement("uiStack", { audience: audienceAttr(audience) }, children);

export const Row = ({ audience, children }: RowProps) =>
  catalogElement("uiRow", { audience: audienceAttr(audience) }, children);

export const Columns = ({ audience, children }: StackProps) =>
  catalogElement("uiColumns", { audience: audienceAttr(audience) }, children);

export const Column = ({ children }: FlowProps) => catalogElement("uiColumn", {}, children);

export const Callout = ({ audience, children, icon, title, tone }: CalloutProps) =>
  catalogElement("uiCallout", { audience: audienceAttr(audience), icon, title, tone }, children);

export const Tabs = ({ audience, children, label }: TabsProps) =>
  catalogElement("uiTabs", { audience: audienceAttr(audience), label }, children);

export const Tab = ({ children, count, icon, label }: TabProps) =>
  catalogElement("uiTab", { count, icon, label }, children);
