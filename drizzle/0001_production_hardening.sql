CREATE TABLE IF NOT EXISTS `application_migrations` (
	`id` text PRIMARY KEY NOT NULL,
	`applied_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`provider` text NOT NULL,
	`expires_at` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`last_seen_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`revoked_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `session_expiry_idx` ON `sessions` (`expires_at`,`revoked_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `auth_transactions` (
	`state_hash` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`nonce` text,
	`code_verifier` text,
	`return_to` text DEFAULT '/' NOT NULL,
	`expires_at` text NOT NULL,
	`consumed_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `auth_transaction_expiry_idx` ON `auth_transactions` (`expires_at`,`consumed_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `saml_request_cache` (
	`cache_key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`expires_at` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `saml_request_expiry_idx` ON `saml_request_cache` (`expires_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `rate_limits` (
	`bucket` text NOT NULL,
	`key_hash` text NOT NULL,
	`count` integer NOT NULL,
	`reset_at` text NOT NULL,
	PRIMARY KEY (`bucket`,`key_hash`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `booking_cancellations` (
	`booking_id` text PRIMARY KEY NOT NULL,
	`cancelled_by` text NOT NULL,
	`cancelled_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cancelled_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `seat_block_days` (
	`block_id` text NOT NULL,
	`seat_id` text NOT NULL,
	`block_date` text NOT NULL,
	PRIMARY KEY (`block_id`,`block_date`),
	FOREIGN KEY (`block_id`) REFERENCES `seat_blocks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`seat_id`) REFERENCES `seats`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `seat_block_day_uq` ON `seat_block_days` (`seat_id`,`block_date`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `seat_block_active_idx` ON `seat_blocks` (`seat_id`,`archived_at`,`starts_on`,`ends_on`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `maintenance_resolutions` (
	`report_id` text PRIMARY KEY NOT NULL,
	`resolved_by` text NOT NULL,
	`resolved_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`report_id`) REFERENCES `maintenance_reports`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`resolved_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
