/**
 * Exports all solver-verified 30-day builds from data/meta/verified_builds.json
 * into QLoRA chat-completion JSONL files:
 *   - data/training/deepwoken_meta_train.jsonl
 *   - data/training/deepwoken_meta_val.jsonl
 */
import fs from "node:fs";
import path from "node:path";
import { getGameDb } from "../apps/web/src/lib/deepwoken/db";
import { getVerifiedBuilds } from "../apps/web/src/lib/meta/store";
import { buildTrainingJsonlDataset } from "../apps/web/src/lib/meta/trainingExport";

const OUT_DIR = path.resolve(process.cwd(), "data/training");

async function main() {
  const includeStale = process.argv.includes("--include-stale");
  const builds = getVerifiedBuilds();
  const db = getGameDb();
  const dataset = buildTrainingJsonlDataset(builds, db, { includeStale, valRatio: 0.2 });

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const trainPath = path.join(OUT_DIR, "deepwoken_meta_train.jsonl");
  const valPath = path.join(OUT_DIR, "deepwoken_meta_val.jsonl");

  fs.writeFileSync(trainPath, dataset.trainJsonl + (dataset.trainJsonl ? "\n" : ""), "utf8");
  fs.writeFileSync(valPath, dataset.valJsonl + (dataset.valJsonl ? "\n" : ""), "utf8");

  console.log("=== Deepwoken QLoRA Training Dataset Export ===");
  console.log(`  Train pairs: ${dataset.trainRecords.length} -> ${trainPath}`);
  console.log(`  Val pairs:   ${dataset.valRecords.length} -> ${valPath}`);
  console.log(`  Skipped:     ${dataset.skippedCount}`);
}

void main();
