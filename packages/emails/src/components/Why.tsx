import type { EmailManageLink } from "#types";
import { useEmailShell } from "#context";
import { EMAIL_LIGHT, EMAIL_POSTAL_ADDRESS, typeStyle } from "#theme";
import { TextLink } from "./TextLink";

interface WhyProps {
  readonly why: string;
  readonly manage?: EmailManageLink;
}

export const Why = ({ why, manage }: WhyProps) => {
  const { scale } = useEmailShell();
  const finePrint = { ...typeStyle(scale.fine), color: EMAIL_LIGHT.muted };
  const lineGap = { margin: `0 0 ${scale.spacing.tight}px` };

  return (
    <>
      <p className="em-muted" style={{ ...finePrint, ...lineGap }}>
        {why}
      </p>
      {manage ? (
        <p className="em-muted" style={{ ...finePrint, ...lineGap }}>
          <TextLink href={manage.href} tone="muted">
            {manage.label}
          </TextLink>
        </p>
      ) : null}
      <p className="em-muted" style={{ ...finePrint, margin: 0 }}>
        {EMAIL_POSTAL_ADDRESS}
      </p>
    </>
  );
};
