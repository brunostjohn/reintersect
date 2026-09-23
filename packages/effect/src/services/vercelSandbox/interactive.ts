import { Redacted, Schema } from "effect";

export interface VercelPtyStartFrame {
  readonly type: "start";
  readonly command: string;
  readonly args: ReadonlyArray<string>;
  readonly env: ReadonlyArray<string>;
  readonly cwd: string;
  readonly cols: number;
  readonly rows: number;
}

export interface VercelPtyResizeFrame {
  readonly type: "resize";
  readonly cols: number;
  readonly rows: number;
}

export const VercelPtyExitFrame = Schema.Struct({
  type: Schema.Literal("exit"),
  code: Schema.Number,
});
export type VercelPtyExitFrame = typeof VercelPtyExitFrame.Type;

export const interactiveHealthUrl = (url: string) => `https://${new URL(url).host}/health`;

export const interactiveSocketUrl = (url: string, token: Redacted.Redacted<string>) =>
  `${url}?token=${encodeURIComponent(Redacted.value(token))}`;
