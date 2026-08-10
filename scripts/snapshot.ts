import Database from "better-sqlite3";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";

/* ════════════════════════════════════════════════════════════════
   SNAPSHOT THE SEEDED DATABASE

   Turns the local `.data/challenges.db` into the single clean file
   the deployment ships with. Run it after `npm run seed`.

   Three things this does that a plain file copy does not:

     1. CHECKPOINTS THE WRITE-AHEAD LOG. SQLite keeps recent writes in
        a `-wal` sidecar. Copying just the `.db` would ship a database
        missing everything written since the last checkpoint, and
        copying all three would ship a WAL that refuses to open on a
        machine with a different page cache state.

     2. VACUUMS. Rewrites the file without the free pages left behind
        by the seeder's deletes — worth a couple of megabytes in a
        file that has to live in git.

     3. SWITCHES OFF WAL MODE in the snapshot itself, so the committed
        artefact is one self-contained file with no sidecars. The app
        turns WAL back on when it opens its own working copy.
   ════════════════════════════════════════════════════════════════ */

const SOURCE = path.join(process.cwd(), ".data", "challenges.db");
const OUT_DIR = path.join(process.cwd(), "seed");
const OUT = path.join(OUT_DIR, "challenges.seed.db");

if (!existsSync(SOURCE)) {
  console.error(`No database at ${SOURCE}. Run \`npm run seed\` first.`);
  process.exit(1);
}

if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });

const src = new Database(SOURCE);
src.pragma("wal_checkpoint(TRUNCATE)");
// VACUUM INTO writes a fresh, compacted copy and refuses to overwrite,
// so the old snapshot goes first.
if (existsSync(OUT)) rmSync(OUT);
src.exec(`VACUUM INTO '${OUT.replace(/'/g, "''")}'`);
src.close();

const out = new Database(OUT);
out.pragma("journal_mode = DELETE");

const count = (table: string) =>
  (out.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

console.log(`snapshot written: ${OUT}`);
console.log(`  challenges   ${count("challenges").toLocaleString()}`);
console.log(`  users        ${count("users").toLocaleString()}`);
console.log(`  joins        ${count("joins").toLocaleString()}`);
console.log(`  activity     ${count("activity_log").toLocaleString()}`);
out.close();
