import type { ReactNode } from "react";
import type { EmailSpacing } from "#types";
import { useEmailShell } from "#context";
import { EMAIL_LIGHT, typeStyle } from "#theme";
import { Block } from "./Block";

interface QuoteProps {
  readonly children: ReactNode;
  readonly by?: string;
  readonly spacing?: EmailSpacing;
}

export const Quote = ({ children, by, spacing = "block" }: QuoteProps) => {
  const { scale } = useEmailShell();

  return (
    <Block spacing={spacing}>
      <table role="presentation" cellPadding={0} cellSpacing={0} border={0}>
        <tbody>
          <tr>
            <td
              className="em-rule"
              style={{
                paddingLeft: `${scale.quoteInset}px`,
                borderLeft: `2px solid ${EMAIL_LIGHT.underline}`,
              }}
            >
              <p
                className="em-soft"
                style={{ ...typeStyle(scale.body), margin: 0, color: EMAIL_LIGHT.soft }}
              >
                {children}
              </p>
              {by ? (
                <p
                  className="em-muted"
                  style={{
                    ...typeStyle(scale.meta),
                    margin: `${scale.spacing.tight}px 0 0`,
                    color: EMAIL_LIGHT.muted,
                  }}
                >
                  {by}
                </p>
              ) : null}
            </td>
          </tr>
        </tbody>
      </table>
    </Block>
  );
};
