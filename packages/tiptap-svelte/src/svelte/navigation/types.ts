export type NavigationTarget =
  | { kind: "person"; id: string; href: string }
  | { kind: "circle"; id: string; slug: string; href: string }
  | { kind: "agent"; id: string; href: string }
  | { kind: "post"; id: string; teamId: string; replyId?: string; href: string };
