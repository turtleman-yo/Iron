import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const root = new URL("../", import.meta.url);
export const BRAND_FILES = [
  "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png",
  "favicon.svg", "favicon.ico", "logo-horizontal.svg",
  "maskable-192.png", "maskable-512.png",
];

// Published copies keep the application's existing icon paths.
// The approved design-system originals are the only editable sources.
export async function syncBrandAssets(check = false) {
  const source = new URL("design-system/assets/brand/", root);
  const registry = JSON.parse(await readFile(new URL("assets.json", source), "utf8"));
  for (const name of BRAND_FILES) {
    const bytes = await readFile(new URL(name, source));
    const expected = registry.files.find((entry) => entry.file === name);
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (!expected || digest !== expected.sha256) throw new Error(`Unapproved brand source: ${name}`);
    const target = new URL(`assets/icons/${name}`, root);
    if (check) {
      if (!bytes.equals(await readFile(target))) throw new Error(`Brand export differs: ${name}`);
    } else await writeFile(target, bytes);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await syncBrandAssets(process.argv.includes("--check"));
  console.log("Brand assets match the approved design-system sources.");
}
