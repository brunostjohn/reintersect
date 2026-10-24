import type { ModelProvider, Prisma } from "@reintersect/database";
import type { Option } from "effect";
import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";

export type AccountColumns = Pick<
  Prisma.ThirdPartyModelAuthUncheckedCreateInput,
  | "accountEmail"
  | "tokenExpiresAt"
  | "refreshFailedAt"
  | "accountKind"
  | "organizationName"
  | "planType"
  | "planName"
>;

export interface PersonalAccountMatch {
  readonly providerAccountIds: ReadonlyArray<string>;
  readonly accountKeyPrefix: Option.Option<string>;
  readonly login: Option.Option<string>;
}

export interface PersistAccountRowOptions<MP extends ModelProvider> {
  readonly provider: MP;
  readonly providerAccountId: string;
  readonly columns: AccountColumns;
  readonly specifics: SpecificsWithoutDBAKeys<MP>;
}
