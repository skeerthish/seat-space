import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const timestamps = {
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
};

export const applicationMigrations = sqliteTable("application_migrations", {
  id: text("id").primaryKey(),
  appliedAt: text("applied_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const organisations = sqliteTable("organisations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  archivedAt: text("archived_at"),
  ...timestamps,
});

export const officeLocations = sqliteTable("office_locations", {
  id: text("id").primaryKey(),
  organisationId: text("organisation_id").notNull().references(() => organisations.id),
  name: text("name").notNull(),
  city: text("city").notNull(),
  timezone: text("timezone").notNull(),
  archivedAt: text("archived_at"),
  ...timestamps,
});

export const buildings = sqliteTable("buildings", {
  id: text("id").primaryKey(),
  locationId: text("location_id").notNull().references(() => officeLocations.id),
  name: text("name").notNull(),
  address: text("address").notNull(),
  archivedAt: text("archived_at"),
  ...timestamps,
});

export const floors = sqliteTable("floors", {
  id: text("id").primaryKey(),
  buildingId: text("building_id").notNull().references(() => buildings.id),
  name: text("name").notNull(),
  level: integer("level").notNull(),
  floorPlanUrl: text("floor_plan_url").notNull(),
  mapWidth: integer("map_width").notNull(),
  mapHeight: integer("map_height").notNull(),
  archivedAt: text("archived_at"),
  ...timestamps,
});

export const zones = sqliteTable("zones", {
  id: text("id").primaryKey(),
  floorId: text("floor_id").notNull().references(() => floors.id),
  name: text("name").notNull(),
  type: text("type").notNull(),
  departmentId: text("department_id"),
  archivedAt: text("archived_at"),
  ...timestamps,
});

export const departments = sqliteTable("departments", {
  id: text("id").primaryKey(),
  organisationId: text("organisation_id").notNull().references(() => organisations.id),
  name: text("name").notNull(),
  colour: text("colour").notNull(),
  archivedAt: text("archived_at"),
  ...timestamps,
});

export const teams = sqliteTable("teams", {
  id: text("id").primaryKey(),
  departmentId: text("department_id").notNull().references(() => departments.id),
  name: text("name").notNull(),
  archivedAt: text("archived_at"),
  ...timestamps,
});

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  organisationId: text("organisation_id").notNull().references(() => organisations.id),
  departmentId: text("department_id").references(() => departments.id),
  teamId: text("team_id").references(() => teams.id),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  role: text("role", { enum: ["employee", "workplace_manager", "admin"] }).notNull(),
  avatarColour: text("avatar_colour").notNull(),
  jobTitle: text("job_title").notNull(),
  privacyMode: text("privacy_mode", { enum: ["visible", "team_only", "private"] }).notNull().default("visible"),
  disabledAt: text("disabled_at"),
  archivedAt: text("archived_at"),
  ...timestamps,
});

export const authenticationIdentities = sqliteTable("authentication_identities", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id),
  provider: text("provider").notNull(),
  providerSubject: text("provider_subject").notNull(),
  lastLoginAt: text("last_login_at"),
  ...timestamps,
}, (table) => [uniqueIndex("auth_provider_subject_uq").on(table.provider, table.providerSubject)]);

export const sessions = sqliteTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  lastSeenAt: text("last_seen_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  revokedAt: text("revoked_at"),
}, (table) => [index("session_expiry_idx").on(table.expiresAt, table.revokedAt)]);

export const authTransactions = sqliteTable("auth_transactions", {
  stateHash: text("state_hash").primaryKey(),
  provider: text("provider").notNull(),
  nonce: text("nonce"),
  codeVerifier: text("code_verifier"),
  returnTo: text("return_to").notNull().default("/"),
  expiresAt: text("expires_at").notNull(),
  consumedAt: text("consumed_at"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [index("auth_transaction_expiry_idx").on(table.expiresAt, table.consumedAt)]);

export const samlRequestCache = sqliteTable("saml_request_cache", {
  cacheKey: text("cache_key").primaryKey(),
  value: text("value").notNull(),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [index("saml_request_expiry_idx").on(table.expiresAt)]);

export const rateLimits = sqliteTable("rate_limits", {
  bucket: text("bucket").notNull(),
  keyHash: text("key_hash").notNull(),
  count: integer("count").notNull(),
  resetAt: text("reset_at").notNull(),
}, (table) => [primaryKey({ columns: [table.bucket, table.keyHash] })]);

export const seats = sqliteTable("seats", {
  id: text("id").primaryKey(),
  floorId: text("floor_id").notNull().references(() => floors.id),
  zoneId: text("zone_id").notNull().references(() => zones.id),
  label: text("label").notNull(),
  x: real("x").notNull(),
  y: real("y").notNull(),
  status: text("status", { enum: ["available", "unavailable", "maintenance", "assigned"] }).notNull().default("available"),
  deskType: text("desk_type").notNull().default("standard"),
  accessible: integer("accessible", { mode: "boolean" }).notNull().default(false),
  monitorCount: integer("monitor_count").notNull().default(1),
  dockingStation: integer("docking_station", { mode: "boolean" }).notNull().default(true),
  standingDesk: integer("standing_desk", { mode: "boolean" }).notNull().default(false),
  windowSeat: integer("window_seat", { mode: "boolean" }).notNull().default(false),
  quietArea: integer("quiet_area", { mode: "boolean" }).notNull().default(false),
  powerAvailable: integer("power_available", { mode: "boolean" }).notNull().default(true),
  notes: text("notes").notNull().default(""),
  archivedAt: text("archived_at"),
  ...timestamps,
}, (table) => [
  uniqueIndex("seat_floor_label_uq").on(table.floorId, table.label),
  index("seat_floor_zone_idx").on(table.floorId, table.zoneId),
]);

export const seatAmenities = sqliteTable("seat_amenities", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  icon: text("icon").notNull(),
  ...timestamps,
});

export const seatAmenityLinks = sqliteTable("seat_amenity_links", {
  seatId: text("seat_id").notNull().references(() => seats.id, { onDelete: "cascade" }),
  amenityId: text("amenity_id").notNull().references(() => seatAmenities.id, { onDelete: "cascade" }),
}, (table) => [primaryKey({ columns: [table.seatId, table.amenityId] })]);

export const bookingPolicies = sqliteTable("booking_policies", {
  id: text("id").primaryKey(),
  organisationId: text("organisation_id").notNull().references(() => organisations.id),
  maxDurationHours: integer("max_duration_hours").notNull(),
  maxDaysAdvance: integer("max_days_advance").notNull(),
  maxActiveBookings: integer("max_active_bookings").notNull(),
  openingHour: integer("opening_hour").notNull(),
  closingHour: integer("closing_hour").notNull(),
  cancellationDeadlineHours: integer("cancellation_deadline_hours").notNull(),
  allowWeekends: integer("allow_weekends", { mode: "boolean" }).notNull().default(false),
  allowRecurring: integer("allow_recurring", { mode: "boolean" }).notNull().default(false),
  updatedBy: text("updated_by").references(() => users.id),
  ...timestamps,
});

export const bookings = sqliteTable("bookings", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id),
  seatId: text("seat_id").notNull().references(() => seats.id),
  bookingDate: text("booking_date").notNull(),
  startHour: integer("start_hour").notNull(),
  endHour: integer("end_hour").notNull(),
  period: text("period").notNull(),
  status: text("status", { enum: ["confirmed", "cancelled", "completed", "no_show"] }).notNull().default("confirmed"),
  createdBy: text("created_by").notNull().references(() => users.id),
  adminNote: text("admin_note"),
  overrideReason: text("override_reason"),
  cancelledAt: text("cancelled_at"),
  cancelledBy: text("cancelled_by").references(() => users.id),
  ...timestamps,
}, (table) => [
  index("booking_date_status_idx").on(table.bookingDate, table.status),
  index("booking_user_date_idx").on(table.userId, table.bookingDate),
  index("booking_seat_date_idx").on(table.seatId, table.bookingDate),
]);

export const bookingSlots = sqliteTable("booking_slots", {
  bookingId: text("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
  seatId: text("seat_id").notNull().references(() => seats.id),
  userId: text("user_id").notNull().references(() => users.id),
  bookingDate: text("booking_date").notNull(),
  hour: integer("hour").notNull(),
}, (table) => [
  primaryKey({ columns: [table.bookingId, table.hour] }),
  uniqueIndex("booking_slot_seat_uq").on(table.seatId, table.bookingDate, table.hour),
  uniqueIndex("booking_slot_user_uq").on(table.userId, table.bookingDate, table.hour),
]);

export const seatBlocks = sqliteTable("seat_blocks", {
  id: text("id").primaryKey(),
  seatId: text("seat_id").notNull().references(() => seats.id),
  startsOn: text("starts_on").notNull(),
  endsOn: text("ends_on").notNull(),
  reason: text("reason").notNull(),
  createdBy: text("created_by").notNull().references(() => users.id),
  archivedAt: text("archived_at"),
  ...timestamps,
}, (table) => [index("seat_block_active_idx").on(table.seatId, table.archivedAt, table.startsOn, table.endsOn)]);

export const seatBlockDays = sqliteTable("seat_block_days", {
  blockId: text("block_id").notNull().references(() => seatBlocks.id, { onDelete: "cascade" }),
  seatId: text("seat_id").notNull().references(() => seats.id),
  blockDate: text("block_date").notNull(),
}, (table) => [
  primaryKey({ columns: [table.blockId, table.blockDate] }),
  uniqueIndex("seat_block_day_uq").on(table.seatId, table.blockDate),
]);

export const maintenanceReports = sqliteTable("maintenance_reports", {
  id: text("id").primaryKey(),
  seatId: text("seat_id").notNull().references(() => seats.id),
  reportedBy: text("reported_by").notNull().references(() => users.id),
  description: text("description").notNull(),
  status: text("status").notNull(),
  resolvedBy: text("resolved_by").references(() => users.id),
  resolvedAt: text("resolved_at"),
  ...timestamps,
});

export const maintenanceResolutions = sqliteTable("maintenance_resolutions", {
  reportId: text("report_id").primaryKey().references(() => maintenanceReports.id, { onDelete: "cascade" }),
  resolvedBy: text("resolved_by").notNull().references(() => users.id),
  resolvedAt: text("resolved_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const notifications = sqliteTable("notifications", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id),
  type: text("type").notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  readAt: text("read_at"),
  ...timestamps,
}, (table) => [index("notification_user_created_idx").on(table.userId, table.createdAt)]);

export const auditLogs = sqliteTable("audit_logs", {
  id: text("id").primaryKey(),
  actingUserId: text("acting_user_id").notNull().references(() => users.id),
  affectedUserId: text("affected_user_id").references(() => users.id),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  previousValues: text("previous_values"),
  newValues: text("new_values"),
  reason: text("reason"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [index("audit_created_idx").on(table.createdAt)]);

export const favouriteSeats = sqliteTable("favourite_seats", {
  userId: text("user_id").notNull().references(() => users.id),
  seatId: text("seat_id").notNull().references(() => seats.id),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [primaryKey({ columns: [table.userId, table.seatId] })]);

export const bookingCancellations = sqliteTable("booking_cancellations", {
  bookingId: text("booking_id").primaryKey().references(() => bookings.id, { onDelete: "cascade" }),
  cancelledBy: text("cancelled_by").notNull().references(() => users.id),
  cancelledAt: text("cancelled_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});
