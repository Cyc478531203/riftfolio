CREATE TABLE `matches` (
	`account` text NOT NULL,
	`matchId` text NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`account`, `matchId`)
);
--> statement-breakpoint
CREATE TABLE `records` (
	`owner` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`updated` integer NOT NULL,
	PRIMARY KEY(`owner`, `key`)
);
--> statement-breakpoint
CREATE TABLE `releases` (
	`version` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`checked` integer NOT NULL
);
