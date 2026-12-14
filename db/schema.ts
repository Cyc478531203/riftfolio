import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import type { Game } from "../domain/games";
import type { Patch } from "../domain/patches";

export const matches = sqliteTable(
  "matches",
  {
    account: text().notNull(),
    matchId: text().notNull(),
    data: text({ mode: "json" }).$type<Game>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.account, table.matchId] })],
);

export const records = sqliteTable(
  "records",
  {
    owner: text().notNull(),
    key: text().notNull(),
    value: text().notNull(),
    updated: integer().notNull(),
  },
  (table) => [primaryKey({ columns: [table.owner, table.key] })],
);

export const releases = sqliteTable("releases", {
  version: text().primaryKey(),
  data: text({ mode: "json" }).$type<Patch>().notNull(),
  checked: integer().notNull(),
});
