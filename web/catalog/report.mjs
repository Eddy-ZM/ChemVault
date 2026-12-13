import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { migrate } from "./migrate.mjs";
import { buildLibrary } from "../content/library.mjs";

const raw = readFileSync(new URL("../../data/public-record-index.json", import.meta.url));
const input = JSON.parse(raw);
const migrated = migrate(input.records);
const { records, models } = await buildLibrary(migrated.records);
const old = new Map(input.records.map(row => [row.type + ":" + row.id, row.url]));
const report = {
  sourceVersion: input.version,
  sourceSHA256: createHash("sha256").update(raw).digest("hex"),
  migration: migrated.summary,
  additions: records.filter(row => !old.has(row.key)).map(row => row.key),
  entries: records.length,
  structures: models.size
};
if (process.argv.includes("--routes")) {
  report.routes = records.map(({ key, url, disposition, status }) => ({
    key, from: old.get(key) ?? null, to: url, disposition: disposition || "new", status
  }));
}
console.log(JSON.stringify(report, null, 2));
