import { createContext, useContext } from "react";
import type { Role } from "@/domain/champions";
import type { Game, Player } from "@/domain/games";
import type { Patch } from "@/domain/patches";

export type Section =
  | "个人概览"
  | "英雄研究"
  | "对局档案"
  | "个人数据库"
  | "BP 沙盘"
  | "版本动态";
export interface Workspace {
  player: Pick<Player, "id" | "name">;
  role: Role;
  count: number;
  current: Game[];
  previous: Game[];
  games: Game[];
  records: Record<string, string>;
  save: (key: string, value: string) => Promise<boolean>;
  navigate: (section: Section) => void;
  study: (id: string, enemy?: string) => void;
  detail: (game: Game) => void;
  patches: Patch[];
}
export const WorkspaceContext = createContext<Workspace | null>(null);
export function useWorkspace() {
  return useContext(WorkspaceContext)!;
}
