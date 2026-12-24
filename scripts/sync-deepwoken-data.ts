/**
 * Syncs structured Deepwoken game data from community JSON APIs (e.g. api.deepwoken.co)
 * and merges normalized records into apps/web/src/data/runtime-game-db.json.
 * Falls back gracefully to the built-in seed dataset if upstream endpoints are unreachable.
 */
import fs from "node:fs";
import path from "node:path";
import { GameDatabase, SEED_GAME_DB, Talent, Weapon } from "@deepwoken/shared";

const OUTPUT_FILE = path.resolve(process.cwd(), "apps/web/src/data/runtime-game-db.json");
const TALENTS_URL = process.env.DEEPWOKEN_TALENTS_API || "https://api.deepwoken.co/get?type=talent&name=all";
const WEAPONS_URL = process.env.DEEPWOKEN_WEAPONS_API || "https://api.deepwoken.co/get?type=weapon&name=all";

async function fetchJsonSafe<T>(url: string): Promise<T | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function main() {
  console.log("[sync-deepwoken-data] Loading baseline seed DB...");
  const db: GameDatabase = JSON.parse(JSON.stringify(SEED_GAME_DB));

  console.log(`[sync-deepwoken-data] Querying community endpoints (${TALENTS_URL})...`);
  const [remoteTalents, remoteWeapons] = await Promise.all([
    fetchJsonSafe<Record<string, { name?: string; desc?: string; category?: string; rarity?: string }>>(TALENTS_URL),
    fetchJsonSafe<Record<string, { name?: string; type?: string; damage?: number }>>(WEAPONS_URL),
  ]);

  let mergedTalents = 0;
  if (remoteTalents && typeof remoteTalents === "object") {
    const existingIds = new Set(db.talents.map((t) => t.id));
    for (const [key, item] of Object.entries(remoteTalents)) {
      if (!item?.name) continue;
      const slug = key.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      if (existingIds.has(slug)) continue;
      const normalized: Talent = {
        id: slug,
        name: item.name,
        category: item.category || "General",
        rarity: (["Common", "Rare", "Advanced", "Oath", "Attunement", "Quest"].includes(item.rarity || "")
          ? item.rarity
          : "Common") as Talent["rarity"],
        statReqs: {},
        tags: [item.category || "General"],
        description: item.desc || "Synced from community Deepwoken API.",
        wikiUrl: `https://deepwoken.fandom.com/wiki/${encodeURIComponent(item.name.replace(/ /g, "_"))}`,
      };
      db.talents.push(normalized);
      existingIds.add(slug);
      mergedTalents++;
    }
  }

  let mergedWeapons = 0;
  if (remoteWeapons && typeof remoteWeapons === "object") {
    const existingIds = new Set(db.weapons.map((w) => w.id));
    for (const [key, item] of Object.entries(remoteWeapons)) {
      if (!item?.name) continue;
      const slug = key.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      if (existingIds.has(slug)) continue;
      const wClass: Weapon["weaponClass"] =
        item.type?.toLowerCase().includes("heavy")
          ? "Heavy"
          : item.type?.toLowerCase().includes("light")
          ? "Light"
          : "Medium";
      db.weapons.push({
        id: slug,
        name: item.name,
        weaponClass: wClass,
        statReqs: {},
        baseDamage: Number(item.damage) || 20,
        swingSpeed: 0.9,
        penetration: 0.15,
        postureDamage: 14,
        scaling: {},
        tags: [wClass],
        description: "Synced from community Deepwoken API.",
        wikiUrl: `https://deepwoken.fandom.com/wiki/${encodeURIComponent(item.name.replace(/ /g, "_"))}`,
      });
      existingIds.add(slug);
      mergedWeapons++;
    }
  }

  db.lastUpdated = new Date().toISOString();
  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(db, null, 2), "utf8");
  console.log(
    `[sync-deepwoken-data] Complete -> ${OUTPUT_FILE} (${db.talents.length} talents [+${mergedTalents}], ${db.weapons.length} weapons [+${mergedWeapons}]).`
  );
}

void main();
