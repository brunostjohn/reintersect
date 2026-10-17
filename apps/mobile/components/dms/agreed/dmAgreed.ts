import { Option, pipe } from "effect";

export interface DmAgreedSource {
  readonly agreedAt: number | null;
  readonly agreedClearedAt: number | null;
  readonly agreedStatement: string | null;
  readonly agreedMessageId: string | null;
}

export interface DmAgreed {
  readonly agreedAt: number;
  readonly statement: string | null;
  readonly messageId: string | null;
}

export const dmAgreed = (state: DmAgreedSource | null | undefined) =>
  pipe(
    Option.fromNullable(state),
    Option.flatMap((source) =>
      Option.map(Option.fromNullable(source.agreedAt), (agreedAt) => ({ source, agreedAt })),
    ),
    Option.filter(
      ({ source, agreedAt }) =>
        source.agreedClearedAt === null || source.agreedClearedAt < agreedAt,
    ),
    Option.map(
      ({ source, agreedAt }): DmAgreed => ({
        agreedAt,
        statement: source.agreedStatement,
        messageId: source.agreedMessageId,
      }),
    ),
    Option.getOrNull,
  );
