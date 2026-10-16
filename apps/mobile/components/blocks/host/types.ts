import type {
  IntegrationBlockResult,
  IntegrationBlockTalliesResult,
  IntegrationBlockViewerValuesResult,
} from "@reintersect/zero";

export type OriginBlockSource = Omit<NonNullable<IntegrationBlockResult>, "app">;

export type ViewerValueRows = ReadonlyArray<IntegrationBlockViewerValuesResult[number]>;

export type TallyRows = ReadonlyArray<IntegrationBlockTalliesResult[number]>;

export interface HostedBlock extends OriginBlockSource {
  readonly viewerValues: ViewerValueRows;
  readonly tallies: TallyRows;
}

export interface BlockRowHost {
  readonly rowKey?: string;
  readonly width: number;
  readonly blocks?: ReadonlyArray<HostedBlock>;
}
