import type { ReintersectChild, ReintersectCodeBlockLanguage } from "@reintersect/jsx";
import type { AudienceProps, DateValue, IconName, Tone } from "./vocabulary";
import { CodeBlock, Heading as DocumentHeading } from "@reintersect/jsx";
import { audienceAttr, catalogElement, isoDate } from "./element";

export interface TextProps extends AudienceProps {
  readonly muted?: boolean;
  readonly maxLines?: 1 | 2 | 3;
  readonly children: ReintersectChild;
}

export interface HeadingProps extends AudienceProps {
  readonly level?: 1 | 2 | 3;
  readonly children: ReintersectChild;
}

export interface ProseProps extends AudienceProps {
  readonly children: ReintersectChild;
}

export interface CodeProps extends AudienceProps {
  readonly language?: ReintersectCodeBlockLanguage;
  readonly children: string | ReadonlyArray<string>;
}

export interface QuoteProps extends AudienceProps {
  readonly by?: string;
  readonly at?: DateValue;
  readonly href?: string;
  readonly children: ReintersectChild;
}

export interface TimeProps {
  readonly datetime: DateValue;
  readonly format?: "relative" | "date" | "datetime" | "time";
}

export interface DurationProps {
  readonly ms: number;
}

export type IconProps =
  | { readonly name: IconName; readonly label?: string; readonly tone?: never }
  | { readonly name: IconName; readonly label: string; readonly tone: Tone };

export const Text = ({ audience, children, maxLines, muted }: TextProps) =>
  catalogElement("uiText", { audience: audienceAttr(audience), maxLines, muted }, children);

export const Heading = ({ audience, children, level = 2 }: HeadingProps) =>
  catalogElement(
    "uiProse",
    { audience: audienceAttr(audience) },
    DocumentHeading({ children, level }),
  );

export const Prose = ({ audience, children }: ProseProps) =>
  catalogElement("uiProse", { audience: audienceAttr(audience) }, children);

export const Code = ({ audience, children, language }: CodeProps) =>
  catalogElement(
    "uiProse",
    { audience: audienceAttr(audience) },
    CodeBlock({ children, ...(language === undefined ? {} : { language }) }),
  );

export const Quote = ({ at, audience, by, children, href }: QuoteProps) =>
  catalogElement(
    "uiQuote",
    { at: isoDate(at), audience: audienceAttr(audience), by, href },
    children,
  );

export const Time = ({ datetime, format }: TimeProps) =>
  catalogElement("uiTime", { datetime: isoDate(datetime), format });

export const Duration = ({ ms }: DurationProps) => catalogElement("uiDuration", { ms });

export const Icon = ({ label, name, tone }: IconProps) =>
  catalogElement("uiIcon", { label, name, tone });
