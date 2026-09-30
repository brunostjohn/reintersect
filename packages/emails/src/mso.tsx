import { EMAIL_COLUMN_WIDTH } from "#theme";

const MSO_COLUMN_OPEN = `<!--[if mso]><table role="presentation" width="${EMAIL_COLUMN_WIDTH}" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->`;

const MSO_COLUMN_CLOSE = "<!--[if mso]></td></tr></table><![endif]-->";

const MSO_GHOST = /<div data-em-mso-ghost="">(<!--\[if mso\]>[\s\S]*?<!\[endif\]-->)<\/div>/gu;

interface MsoGhostProps {
  readonly markup: string;
}

const MsoGhost = ({ markup }: MsoGhostProps) => (
  // biome-ignore lint/security/noDangerouslySetInnerHtml: Outlook's conditional comments cannot be rendered as React nodes
  <div data-em-mso-ghost="" dangerouslySetInnerHTML={{ __html: markup }} />
);

export const MsoColumnOpen = () => <MsoGhost markup={MSO_COLUMN_OPEN} />;

export const MsoColumnClose = () => <MsoGhost markup={MSO_COLUMN_CLOSE} />;

export const unwrapMsoGhosts = (html: string) => html.replace(MSO_GHOST, "$1");
