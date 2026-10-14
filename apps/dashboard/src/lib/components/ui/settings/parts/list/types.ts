export interface SettingsFilterOption {
  readonly value: string;
  readonly label: string;
  readonly count?: string;
  readonly onselect: () => void;
}

export interface SettingsFilterGroup {
  readonly id: string;
  readonly heading?: string;
  readonly value: string;
  readonly options: ReadonlyArray<SettingsFilterOption>;
}
