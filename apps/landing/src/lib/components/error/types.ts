export interface ErrorCopy {
  headline: string;
  paragraph: string;
}

export interface ErrorAction {
  id: "home" | "access" | "retry";
  href: string;
  label: string;
  primary: boolean;
  home: boolean;
  reload: boolean;
}

export interface ScatterOffset {
  dx: number;
  dy: number;
  rotate: number;
}
