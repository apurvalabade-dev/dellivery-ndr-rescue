import "../env.js";
import { pool } from "../db/index.js";

const url = new URL(process.env.DATABASE_URL!);
console.log("database:", url.hostname, url.pathname); // no password printed
const local = ["localhost", "127.0.0.1"].includes(url.hostname);
if (!local && !process.argv.includes("--force")) {
  console.log("Not a local database. Pass --force if you really want to wipe it.");
  process.exit(1);
}
await pool.query("TRUNCATE messages, events, writes, conversations, opt_outs RESTART IDENTITY");
console.log("cleared");
process.exit(0);