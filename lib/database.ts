import { env } from "cloudflare:workers";

export type Viewer = {
  id: string;
  name: string;
  email: string;
  role: "employee" | "workplace_manager" | "admin";
  jobTitle: string;
  departmentId: string | null;
  department: string | null;
  team: string | null;
  avatarColour: string;
  disabledAt: string | null;
};

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS organisations (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, archived_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS office_locations (id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id), name TEXT NOT NULL, city TEXT NOT NULL, timezone TEXT NOT NULL, archived_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS buildings (id TEXT PRIMARY KEY, location_id TEXT NOT NULL REFERENCES office_locations(id), name TEXT NOT NULL, address TEXT NOT NULL, archived_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS floors (id TEXT PRIMARY KEY, building_id TEXT NOT NULL REFERENCES buildings(id), name TEXT NOT NULL, level INTEGER NOT NULL, floor_plan_url TEXT NOT NULL, map_width INTEGER NOT NULL, map_height INTEGER NOT NULL, archived_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS departments (id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id), name TEXT NOT NULL, colour TEXT NOT NULL, archived_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS teams (id TEXT PRIMARY KEY, department_id TEXT NOT NULL REFERENCES departments(id), name TEXT NOT NULL, archived_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id), department_id TEXT REFERENCES departments(id), team_id TEXT REFERENCES teams(id), name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, role TEXT NOT NULL CHECK(role IN ('employee','workplace_manager','admin')), avatar_colour TEXT NOT NULL, job_title TEXT NOT NULL, privacy_mode TEXT NOT NULL DEFAULT 'visible', disabled_at TEXT, archived_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS authentication_identities (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), provider TEXT NOT NULL, provider_subject TEXT NOT NULL, last_login_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(provider, provider_subject))`,
  `CREATE TABLE IF NOT EXISTS zones (id TEXT PRIMARY KEY, floor_id TEXT NOT NULL REFERENCES floors(id), name TEXT NOT NULL, type TEXT NOT NULL, department_id TEXT, archived_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS seats (id TEXT PRIMARY KEY, floor_id TEXT NOT NULL REFERENCES floors(id), zone_id TEXT NOT NULL REFERENCES zones(id), label TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, status TEXT NOT NULL DEFAULT 'available', desk_type TEXT NOT NULL DEFAULT 'standard', accessible INTEGER NOT NULL DEFAULT 0, monitor_count INTEGER NOT NULL DEFAULT 1, docking_station INTEGER NOT NULL DEFAULT 1, standing_desk INTEGER NOT NULL DEFAULT 0, window_seat INTEGER NOT NULL DEFAULT 0, quiet_area INTEGER NOT NULL DEFAULT 0, power_available INTEGER NOT NULL DEFAULT 1, notes TEXT NOT NULL DEFAULT '', archived_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(floor_id, label))`,
  `CREATE TABLE IF NOT EXISTS seat_amenities (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, icon TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS seat_amenity_links (seat_id TEXT NOT NULL REFERENCES seats(id) ON DELETE CASCADE, amenity_id TEXT NOT NULL REFERENCES seat_amenities(id) ON DELETE CASCADE, PRIMARY KEY(seat_id, amenity_id))`,
  `CREATE TABLE IF NOT EXISTS booking_policies (id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id), max_duration_hours INTEGER NOT NULL, max_days_advance INTEGER NOT NULL, max_active_bookings INTEGER NOT NULL, opening_hour INTEGER NOT NULL, closing_hour INTEGER NOT NULL, cancellation_deadline_hours INTEGER NOT NULL, allow_weekends INTEGER NOT NULL DEFAULT 0, allow_recurring INTEGER NOT NULL DEFAULT 0, updated_by TEXT REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS bookings (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), seat_id TEXT NOT NULL REFERENCES seats(id), booking_date TEXT NOT NULL, start_hour INTEGER NOT NULL, end_hour INTEGER NOT NULL, period TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'confirmed', created_by TEXT NOT NULL REFERENCES users(id), admin_note TEXT, override_reason TEXT, cancelled_at TEXT, cancelled_by TEXT REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS booking_slots (booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE, seat_id TEXT NOT NULL REFERENCES seats(id), user_id TEXT NOT NULL REFERENCES users(id), booking_date TEXT NOT NULL, hour INTEGER NOT NULL, PRIMARY KEY(booking_id, hour), UNIQUE(seat_id, booking_date, hour), UNIQUE(user_id, booking_date, hour))`,
  `CREATE TABLE IF NOT EXISTS seat_blocks (id TEXT PRIMARY KEY, seat_id TEXT NOT NULL REFERENCES seats(id), starts_on TEXT NOT NULL, ends_on TEXT NOT NULL, reason TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), archived_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS maintenance_reports (id TEXT PRIMARY KEY, seat_id TEXT NOT NULL REFERENCES seats(id), reported_by TEXT NOT NULL REFERENCES users(id), description TEXT NOT NULL, status TEXT NOT NULL, resolved_by TEXT REFERENCES users(id), resolved_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), type TEXT NOT NULL, title TEXT NOT NULL, message TEXT NOT NULL, read_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY, acting_user_id TEXT NOT NULL REFERENCES users(id), affected_user_id TEXT REFERENCES users(id), action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, previous_values TEXT, new_values TEXT, reason TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS favourite_seats (user_id TEXT NOT NULL REFERENCES users(id), seat_id TEXT NOT NULL REFERENCES seats(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id, seat_id))`,
  `CREATE INDEX IF NOT EXISTS seat_floor_zone_idx ON seats(floor_id, zone_id)`,
  `CREATE INDEX IF NOT EXISTS booking_date_status_idx ON bookings(booking_date, status)`,
  `CREATE INDEX IF NOT EXISTS booking_user_date_idx ON bookings(user_id, booking_date)`,
  `CREATE INDEX IF NOT EXISTS booking_seat_date_idx ON bookings(seat_id, booking_date)`,
  `CREATE INDEX IF NOT EXISTS notification_user_created_idx ON notifications(user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS audit_created_idx ON audit_logs(created_at)`,
];

function getD1(): D1Database {
  if (!env.DB) throw new Error("Database binding is unavailable.");
  return env.DB;
}

function localDate(offsetDays = 0) {
  const date = new Date(Date.now() + offsetDays * 86_400_000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Perth",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const ORGANISATION_ID = "org-uwa";
const LOCATION_ID = "loc-crawley";
const BUILDING_ID = "bld-uwa";
const ADMIN_ID = "usr-admin";

type SeedSeat = {
  id: string;
  label: string;
  x: number;
  y: number;
  zoneId: string;
  status: string;
  accessible: number;
  monitorCount: number;
  dockingStation: number;
  standingDesk: number;
  windowSeat: number;
  quietArea: number;
  deskType: string;
};

function seedSeats(): SeedSeat[] {
  const result: SeedSeat[] = [];
  let n = 1;
  const push = (x: number, y: number, zoneId: string, deskType = "standard") => {
    const label = `S-${String(n).padStart(3, "0")}`;
    result.push({
      id: `seat-${String(n).padStart(3, "0")}`,
      label,
      x,
      y,
      zoneId,
      status: "available",
      accessible: n % 19 === 0 ? 1 : 0,
      monitorCount: 1,
      dockingStation: n % 7 === 0 ? 0 : 1,
      standingDesk: n % 11 === 0 ? 1 : 0,
      windowSeat: y < 9 || x > 91 ? 1 : 0,
      quietArea: zoneId === "zone-focus" ? 1 : 0,
      deskType,
    });
    n += 1;
  };

  const topXs = [2.1, 7.2, 10.6, 15.7, 19.2, 24.2, 27.3, 32.4, 36, 41, 44.2, 49.3, 52.6, 57.6, 60.8, 65.8, 69.1, 74.2, 77.4, 82.5, 85.8, 90.8, 94.1, 98.4];
  for (const x of topXs) {
    push(x, 5.2, x < 51 ? "zone-focus" : "zone-north");
    push(x, 17.2, x < 51 ? "zone-focus" : "zone-north");
    push(x, 23.8, x < 51 ? "zone-focus" : "zone-north");
    push(x, 35.1, x < 51 ? "zone-focus" : "zone-north");
  }

  const huddle = [
    [2.1, 65.2], [7.1, 65.2], [10.5, 65.2], [15.1, 65.2],
    [2.1, 79], [7.1, 79], [10.5, 79], [15.1, 79],
    [2.1, 86], [7.1, 86], [10.5, 86], [15.1, 86],
    [2.1, 96], [7.1, 96], [10.5, 96], [15.1, 96],
  ];
  for (const [x, y] of huddle) push(x, y, "zone-huddle", "collaboration");

  const benchXs = [20.3, 25.8, 33.5, 39.1, 47.3, 52.8, 61.1, 66.6];
  for (const x of benchXs) {
    for (const y of [66.3, 75.2, 84.1, 93.2]) push(x, y, "zone-studio", "bench");
  }
  return result;
}

async function seedDatabase(db: D1Database) {
  const statements: D1PreparedStatement[] = [];
  const p = (sql: string, ...values: unknown[]) => db.prepare(sql).bind(...values);
  statements.push(
    p("INSERT INTO organisations (id,name,slug) VALUES (?,?,?)", ORGANISATION_ID, "The University of Western Australia", "uwa"),
    p("INSERT INTO office_locations (id,organisation_id,name,city,timezone) VALUES (?,?,?,?,?)", LOCATION_ID, ORGANISATION_ID, "Crawley Campus", "Crawley", "Australia/Perth"),
    p("INSERT INTO buildings (id,location_id,name,address) VALUES (?,?,?,?)", BUILDING_ID, LOCATION_ID, "Campus workspace", "Crawley, WA"),
    p("INSERT INTO floors (id,building_id,name,level,floor_plan_url,map_width,map_height) VALUES (?,?,?,?,?,?,?)", "floor-03", BUILDING_ID, "Level 2", 2, "/office-floor.png", 1808, 860),
    p("INSERT INTO users (id,organisation_id,department_id,team_id,name,email,role,avatar_colour,job_title,privacy_mode) VALUES (?,?,?,?,?,?,?,?,?,?)", ADMIN_ID, ORGANISATION_ID, null, null, "Admin", "admin@uwa.local", "admin", "#27348B", "Administrator", "visible"),
    p("INSERT INTO authentication_identities (id,user_id,provider,provider_subject) VALUES (?,?,?,?)", "auth-usr-admin", ADMIN_ID, "development", "admin@uwa.local"),
  );
  const zones = [
    ["zone-focus", "Focus zone", "quiet", null],
    ["zone-north", "North zone", "standard", null],
    ["zone-huddle", "Huddle Suites", "collaboration", null],
    ["zone-studio", "Shared workspace", "collaboration", null],
  ];
  for (const zone of zones) statements.push(p("INSERT INTO zones (id,floor_id,name,type,department_id) VALUES (?,?,?,?,?)", zone[0], "floor-03", zone[1], zone[2], zone[3]));
  const amenities = [["amen-monitor", "Monitor", "monitor"], ["amen-dock", "USB-C dock", "dock"], ["amen-power", "Power", "power"], ["amen-standing", "Sit–stand", "standing"]];
  for (const amenity of amenities) statements.push(p("INSERT INTO seat_amenities (id,name,icon) VALUES (?,?,?)", ...amenity));
  const seats = seedSeats();
  for (const seat of seats) {
    statements.push(p("INSERT INTO seats (id,floor_id,zone_id,label,x,y,status,desk_type,accessible,monitor_count,docking_station,standing_desk,window_seat,quiet_area,power_available,notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", seat.id, "floor-03", seat.zoneId, seat.label, seat.x, seat.y, seat.status, seat.deskType, seat.accessible, seat.monitorCount, seat.dockingStation, seat.standingDesk, seat.windowSeat, seat.quietArea, 1, seat.deskType === "bench" ? "Shared oak collaboration bench" : "Height-adjustable ergonomic workstation"));
    statements.push(p("INSERT INTO seat_amenity_links (seat_id,amenity_id) VALUES (?,?)", seat.id, "amen-monitor"));
    if (seat.dockingStation) statements.push(p("INSERT INTO seat_amenity_links (seat_id,amenity_id) VALUES (?,?)", seat.id, "amen-dock"));
    statements.push(p("INSERT INTO seat_amenity_links (seat_id,amenity_id) VALUES (?,?)", seat.id, "amen-power"));
    if (seat.standingDesk) statements.push(p("INSERT INTO seat_amenity_links (seat_id,amenity_id) VALUES (?,?)", seat.id, "amen-standing"));
  }
  statements.push(p("INSERT INTO booking_policies (id,organisation_id,max_duration_hours,max_days_advance,max_active_bookings,opening_hour,closing_hour,cancellation_deadline_hours,allow_weekends,allow_recurring,updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)", "policy-default", ORGANISATION_ID, 10, 30, 8, 8, 18, 2, 0, 1, ADMIN_ID));
  await db.batch(statements);
}

async function migrateLegacyDemoData(db: D1Database) {
  const legacyOrganisation = await db.prepare("SELECT id FROM organisations WHERE id<>? LIMIT 1").bind(ORGANISATION_ID).first<{ id: string }>();
  if (!legacyOrganisation) {
    await db.prepare("UPDATE seats SET monitor_count=1,updated_at=CURRENT_TIMESTAMP WHERE monitor_count<>1").run();
    return;
  }
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO organisations (id,name,slug) VALUES (?,?,?)").bind(ORGANISATION_ID, "The University of Western Australia", "uwa"),
    db.prepare("INSERT OR IGNORE INTO office_locations (id,organisation_id,name,city,timezone) VALUES (?,?,?,?,?)").bind(LOCATION_ID, ORGANISATION_ID, "Crawley Campus", "Crawley", "Australia/Perth"),
    db.prepare("INSERT OR IGNORE INTO buildings (id,location_id,name,address) VALUES (?,?,?,?)").bind(BUILDING_ID, LOCATION_ID, "Campus workspace", "Crawley, WA"),
    db.prepare("UPDATE floors SET building_id=?,updated_at=CURRENT_TIMESTAMP").bind(BUILDING_ID),
    db.prepare("UPDATE zones SET department_id=NULL,updated_at=CURRENT_TIMESTAMP"),
    db.prepare("UPDATE booking_policies SET organisation_id=?,updated_by=NULL,updated_at=CURRENT_TIMESTAMP").bind(ORGANISATION_ID),
    db.prepare("DELETE FROM booking_slots"),
    db.prepare("DELETE FROM bookings"),
    db.prepare("DELETE FROM maintenance_reports"),
    db.prepare("DELETE FROM seat_blocks"),
    db.prepare("DELETE FROM favourite_seats"),
    db.prepare("DELETE FROM notifications"),
    db.prepare("DELETE FROM audit_logs"),
    db.prepare("DELETE FROM authentication_identities"),
    db.prepare("DELETE FROM users"),
    db.prepare("DELETE FROM teams"),
    db.prepare("DELETE FROM departments"),
    db.prepare("INSERT INTO users (id,organisation_id,department_id,team_id,name,email,role,avatar_colour,job_title,privacy_mode) VALUES (?,?,?,?,?,?,?,?,?,?)").bind(ADMIN_ID, ORGANISATION_ID, null, null, "Admin", "admin@uwa.local", "admin", "#27348B", "Administrator", "visible"),
    db.prepare("INSERT INTO authentication_identities (id,user_id,provider,provider_subject) VALUES (?,?,?,?)").bind("auth-usr-admin", ADMIN_ID, "development", "admin@uwa.local"),
    db.prepare("UPDATE booking_policies SET updated_by=?,updated_at=CURRENT_TIMESTAMP").bind(ADMIN_ID),
    db.prepare("UPDATE seats SET status='available',monitor_count=1,updated_at=CURRENT_TIMESTAMP"),
    db.prepare("DELETE FROM buildings WHERE id<>?").bind(BUILDING_ID),
    db.prepare("DELETE FROM office_locations WHERE id<>?").bind(LOCATION_ID),
    db.prepare("DELETE FROM organisations WHERE id<>?").bind(ORGANISATION_ID),
  ]);
}

async function migrateUwaWorkspaceData(db: D1Database) {
  const oldStudioLabels = await db.prepare("SELECT COUNT(*) AS count FROM seats WHERE floor_id='floor-03' AND zone_id='zone-studio' AND label IN ('S-109','S-110','S-111','S-112')").first<{ count: number }>();

  if ((oldStudioLabels?.count ?? 0) > 0) {
    await db.batch([
      db.prepare("UPDATE seats SET label='legacy-' || label,updated_at=CURRENT_TIMESTAMP WHERE floor_id='floor-03' AND zone_id='zone-studio' AND label GLOB 'S-[0-9][0-9][0-9]'"),
      db.prepare("UPDATE seats SET label=printf('S-%03d',CAST(replace(label,'legacy-S-','') AS INTEGER)+4),updated_at=CURRENT_TIMESTAMP WHERE floor_id='floor-03' AND zone_id='zone-studio' AND label GLOB 'legacy-S-[0-9][0-9][0-9]'"),
    ]);
  }

  const missingHuddleSeats = [
    ["seat-huddle-109", "S-109", 2.1],
    ["seat-huddle-110", "S-110", 7.1],
    ["seat-huddle-111", "S-111", 10.5],
    ["seat-huddle-112", "S-112", 15.1],
  ] as const;
  const statements: D1PreparedStatement[] = [
    db.prepare("UPDATE floors SET name='Level 2',level=2,updated_at=CURRENT_TIMESTAMP WHERE id='floor-03'"),
    db.prepare("UPDATE seats SET monitor_count=1,updated_at=CURRENT_TIMESTAMP WHERE monitor_count<>1"),
  ];
  for (const [id, label, x] of missingHuddleSeats) {
    statements.push(
      db.prepare("INSERT OR IGNORE INTO seats (id,floor_id,zone_id,label,x,y,status,desk_type,accessible,monitor_count,docking_station,standing_desk,window_seat,quiet_area,power_available,notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(id, "floor-03", "zone-huddle", label, x, 96, "available", "collaboration", 0, 1, 1, 0, 0, 0, 1, "Height-adjustable ergonomic workstation"),
      db.prepare("INSERT OR IGNORE INTO seat_amenity_links (seat_id,amenity_id) SELECT ?,? WHERE EXISTS (SELECT 1 FROM seats WHERE id=?)").bind(id, "amen-monitor", id),
      db.prepare("INSERT OR IGNORE INTO seat_amenity_links (seat_id,amenity_id) SELECT ?,? WHERE EXISTS (SELECT 1 FROM seats WHERE id=?)").bind(id, "amen-dock", id),
      db.prepare("INSERT OR IGNORE INTO seat_amenity_links (seat_id,amenity_id) SELECT ?,? WHERE EXISTS (SELECT 1 FROM seats WHERE id=?)").bind(id, "amen-power", id),
    );
  }
  await db.batch(statements);
}

let initialisationPromise: Promise<D1Database> | null = null;

export async function database() {
  if (!initialisationPromise) {
    initialisationPromise = (async () => {
      const db = getD1();
      await db.batch(SCHEMA_STATEMENTS.map((statement) => db.prepare(statement)));
      await migrateLegacyDemoData(db);
      const row = await db.prepare("SELECT COUNT(*) AS count FROM organisations").first<{ count: number }>();
      if (!row?.count) await seedDatabase(db);
      await migrateUwaWorkspaceData(db);
      return db;
    })().catch((error) => {
      initialisationPromise = null;
      throw error;
    });
  }
  return initialisationPromise;
}

export async function getViewer(userId: string | null): Promise<Viewer | null> {
  if (!userId) return null;
  const db = await database();
  return db.prepare(`SELECT u.id,u.name,u.email,u.role,u.job_title AS jobTitle,u.department_id AS departmentId,u.avatar_colour AS avatarColour,u.disabled_at AS disabledAt,d.name AS department,t.name AS team FROM users u LEFT JOIN departments d ON d.id=u.department_id LEFT JOIN teams t ON t.id=u.team_id WHERE u.id=? AND u.archived_at IS NULL`).bind(userId).first<Viewer>();
}

export async function devUsers() {
  const db = await database();
  return db.prepare(`SELECT u.id,u.name,u.email,u.role,u.job_title AS jobTitle,u.avatar_colour AS avatarColour,d.name AS department FROM users u LEFT JOIN departments d ON d.id=u.department_id WHERE u.id=?`).bind(ADMIN_ID).all();
}

export function todayInPerth() {
  return localDate(0);
}

export function makeId(prefix: string) {
  return `${prefix}-${crypto.randomUUID()}`;
}
