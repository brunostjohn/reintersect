import type { ReactNode } from "react";
import type { EMAIL_BRAND_ASSETS } from "#theme";

export type EmailBrandAsset = keyof typeof EMAIL_BRAND_ASSETS;

export type EmailSpacing = "none" | "tight" | "block" | "section";

export type EmailTone = "ink" | "soft" | "muted";

export type EmailCallNoun = "meeting" | "call";

export interface EmailSender {
  readonly name: string;
  readonly seed: string;
  readonly photoUrl?: string | null;
}

export interface EmailWorkspace {
  readonly name: string;
  readonly seed: string;
  readonly logoUrl?: string | null;
}

export interface EmailManageLink {
  readonly href: string;
  readonly label: string;
}

export interface EmailShellProps {
  readonly assetOrigin: string;
  readonly preview: string;
  readonly why: string;
  readonly manage?: EmailManageLink;
  readonly sender?: EmailSender;
  readonly children: ReactNode;
}

export interface EmailTypeStep {
  readonly size: number;
  readonly line: number;
  readonly weight: number;
  readonly tracking?: string;
}

export interface EmailButtonStep {
  readonly size: number;
  readonly weight: number;
  readonly padY: number;
  readonly padX: number;
}

export interface EmailGutter {
  readonly top: number;
  readonly side: number;
  readonly bottom: number;
}

export interface EmailScale {
  readonly display: EmailTypeStep;
  readonly title: EmailTypeStep;
  readonly body: EmailTypeStep;
  readonly meta: EmailTypeStep;
  readonly fine: EmailTypeStep;
  readonly code: EmailTypeStep;
  readonly button: EmailButtonStep;
  readonly actionGap: number;
  readonly quoteInset: number;
  readonly gutter: EmailGutter;
  readonly spacing: Readonly<Record<EmailSpacing, number>>;
}

export interface EmailPalette {
  readonly background: string;
  readonly ink: string;
  readonly soft: string;
  readonly muted: string;
  readonly hairline: string;
  readonly underline: string;
}
