export interface MenuOpenState {
  readonly dropdownOpen: boolean;
  readonly contextMenuOpen: boolean;
  close: () => void;
}

export interface ActionSheetState {
  readonly closing: boolean;
  close: (afterClose?: () => void) => void;
}

export interface ActionSheetRadioState {
  readonly value: string | undefined;
  name: string;
  select: (value: string) => void;
}
