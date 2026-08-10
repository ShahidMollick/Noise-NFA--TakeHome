import Database from "better-sqlite3";
import { accessSync, constants, copyFileSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/* SQLite on disk. Everything the operator screen shows is derived
   from the append-only activity_log at read time — no aggregates
   are stored. That is deliberate: the definition of "activated" or
   "healthy" is a product judgment that will change, and changing it
   should be a code edit, not a data migration. */

/* ════════════════════════════════════════════════════════════════
   WHERE THE DATABASE FILE LIVES

   Locally: `.data/challenges.db`, created on demand and filled by
   `npm run seed`.

   On a serverless host (Vercel and friends) that path does not work,
   for two separate reasons that both had to be fixed:

   1. The deployment bundle is READ-ONLY. Creating `.data/` throws
      EROFS, and SQLite in WAL mode needs to write two sidecar files
      next to the database even to be opened for reading. Every route
      here touches the database — the very first screen calls
      dataProvenance() — so this took down the whole app rather than
      one page.

   2. There would be nothing in it anyway. The seeded database is
      ignored by git (it's 8MB of simulated data), so a deployment
      would boot with empty tables: no challenges to browse and an
      operator console with nothing to judge.

   So: a pre-seeded copy is committed at `seed/challenges.seed.db`,
   and on a host where the working directory isn't writable we copy
   it into the system temp directory and work there.

   The honest limitation: /tmp belongs to one serverless instance.
   A join made on the deployed demo lives as long as that instance
   does, and a new instance starts again from the seeded copy. For a
   prototype whose point is the framework, that's the right trade —
   the alternative is a hosted database and an account to sign up for,
   which is a lot of machinery to demonstrate a decision rule. Running
   it locally gives you real persistence.
   ════════════════════════════════════════════════════════════════ */

const SEED_PATH = path.join(process.cwd(), "seed", "challenges.seed.db");

function resolveDbPath(): string {
  const localDir = path.join(process.cwd(), ".data");
  try {
    if (!existsSync(localDir)) mkdirSync(localDir, { recursive: true });
    // Probing for write access rather than sniffing for a hosting
    // provider's environment variable — the thing that actually
    // matters is whether we can write, and that check is true
    // wherever it's true.
    accessSync(localDir, constants.W_OK);
    return path.join(localDir, "challenges.db");
  } catch {
    const tmp = path.join(tmpdir(), "nfa-challenges");
    if (!existsSync(tmp)) mkdirSync(tmp, { recursive: true });
    return path.join(tmp, "challenges.db");
  }
}

let _db: Database.Database | null = null;

export function db(): Database.Database {
  if (_db) return _db;

  const dbPath = resolveDbPath();

  /* First boot on a fresh instance: lay down the seeded copy so the
     app opens with a populated funnel instead of empty tables. */
  if (!existsSync(dbPath) && existsSync(SEED_PATH)) {
    copyFileSync(SEED_PATH, dbPath);
  }

  const d = new Database(dbPath);
  d.pragma("journal_mode = WAL");
  migrate(d);
  _db = d;
  return d;
}

function migrate(d: Database.Database) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS challenges (
      id            TEXT PRIMARY KEY,
      name          TEXT NOT NULL,
      pitch         TEXT NOT NULL,
      mechanic      TEXT NOT NULL,
      metric        TEXT NOT NULL,
      difficulty    TEXT NOT NULL,
      duration_days INTEGER NOT NULL,
      archetype_key TEXT NOT NULL,
      context_key   TEXT NOT NULL,
      city_id       TEXT NOT NULL,
      tier          TEXT NOT NULL,
      week_seed     INTEGER NOT NULL,
      origin        TEXT NOT NULL,
      composed_by   TEXT NOT NULL,
      reshape_notice TEXT,
      payload       TEXT NOT NULL,   -- full Challenge JSON
      start_day     INTEGER NOT NULL,
      created_at    TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id                 TEXT PRIMARY KEY,
      city_id            TEXT NOT NULL,
      tier               TEXT NOT NULL,
      self_reported_tier TEXT,
      constraints        TEXT NOT NULL DEFAULT '[]',
      -- Simulation-only behavioural archetype. Never read by the
      -- health engine; it exists so seeded data has realistic shape.
      sim_archetype      TEXT NOT NULL DEFAULT 'casual',
      sim_ambient        REAL NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS joins (
      user_id      TEXT NOT NULL,
      challenge_id TEXT NOT NULL,
      joined_day   INTEGER NOT NULL,
      PRIMARY KEY (user_id, challenge_id)
    );

    CREATE TABLE IF NOT EXISTS activity_log (
      user_id         TEXT NOT NULL,
      challenge_id    TEXT NOT NULL,
      day_index       INTEGER NOT NULL,
      metric          TEXT NOT NULL,
      value           REAL NOT NULL,
      target_that_day REAL NOT NULL,
      pct_of_target   REAL NOT NULL,
      is_qualifying   INTEGER NOT NULL,
      PRIMARY KEY (user_id, challenge_id, day_index)
    );

    CREATE TABLE IF NOT EXISTS clock (
      id  INTEGER PRIMARY KEY CHECK (id = 1),
      day INTEGER NOT NULL
    );
    INSERT OR IGNORE INTO clock (id, day) VALUES (1, 0);

    CREATE TABLE IF NOT EXISTS slate_history (
      context_key   TEXT NOT NULL,
      week_seed     INTEGER NOT NULL,
      archetype_key TEXT NOT NULL,
      PRIMARY KEY (context_key, week_seed, archetype_key)
    );

    /* LLM response cache. Naming a given slate is a pure function of
       (model, prompt) — the slate itself is already deterministic per
       (context, week). Without this, every page render re-spends
       quota on an answer we already have, which is what actually
       exhausts a free tier. */
    CREATE TABLE IF NOT EXISTS llm_cache (
      cache_key  TEXT PRIMARY KEY,
      response   TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    /* Generic HTTP cache for the live topical feeds (weather, air
       quality, festival calendar). Weather changes slowly and the
       festival list changes yearly, so re-fetching on every render
       would be pure waste — and would make the app fail whenever the
       upstream is briefly unavailable. */
    CREATE TABLE IF NOT EXISTS http_cache (
      cache_key  TEXT PRIMARY KEY,
      response   TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    /* OPERATOR DECISIONS.

       generatorWeights() already retires archetypes automatically from
       outcome data. This table is the human override on top of it, and
       it is separate from the challenges table on purpose: an operator
       decision is evidence about a JUDGMENT, not about a challenge, and
       it has to survive every future instance of that archetype.

       Append-only in spirit — the latest row per archetype wins, and
       the note explains a call the data alone doesn't justify. */
    CREATE TABLE IF NOT EXISTS archetype_overrides (
      archetype_key TEXT PRIMARY KEY,
      decision      TEXT NOT NULL,
      note          TEXT,
      decided_day   INTEGER NOT NULL,
      decided_at    TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_activity_challenge
      ON activity_log (challenge_id);
    CREATE INDEX IF NOT EXISTS idx_joins_challenge
      ON joins (challenge_id);
    CREATE INDEX IF NOT EXISTS idx_joins_user
      ON joins (user_id);
  `);

  /* Real participants arrived after the simulator did. Kept as a column
     rather than inferred from sim_archetype so the operator screen can
     say honestly how much of the data is real. */
  addColumn(d, "users", "is_real", "INTEGER NOT NULL DEFAULT 0");
  addColumn(d, "users", "created_day", "INTEGER NOT NULL DEFAULT 0");

  /* Self-reported activity level, from the one onboarding question.
     Nullable on purpose: the simulated cohort declares nothing, so it
     keeps behaving exactly as it did before this column existed, and
     the operator's funnel is not quietly rebased by a UI change. */
  addColumn(d, "users", "activity_level", "TEXT");
}

/** SQLite has no ADD COLUMN IF NOT EXISTS. Checking pragma output is
 *  the portable way, and this runs once per process. */
function addColumn(
  d: Database.Database,
  table: string,
  column: string,
  spec: string,
) {
  const cols = d.prepare(`PRAGMA table_info(${table})`).all() as {
    name: string;
  }[];
  if (cols.some((c) => c.name === column)) return;
  d.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${spec}`);
}

export function currentDay(): number {
  return (db().prepare("SELECT day FROM clock WHERE id = 1").get() as {
    day: number;
  }).day;
}

export function setDay(day: number) {
  db().prepare("UPDATE clock SET day = ? WHERE id = 1").run(day);
}

/** The world clock is simulated, so a demo can watch a 14-day
 *  challenge play out without waiting 14 days. Moving it is an
 *  operator action, not a participant one — see /ops. */
export function advanceDay(by = 1): number {
  const next = Math.max(0, currentDay() + by);
  setDay(next);
  return next;
}

export function resetAll() {
  const d = db();
  d.exec(`
    DELETE FROM activity_log;
    DELETE FROM joins;
    DELETE FROM challenges;
    DELETE FROM users;
    DELETE FROM slate_history;
    DELETE FROM archetype_overrides;
    UPDATE clock SET day = 0 WHERE id = 1;
  `);
}
