#!/usr/bin/env node
// Publishes one of this repository's skills (a folder under skills/) to Slice OS, through the
// connection scripts/slice.mjs keeps. A skill is text an AI reads; nothing in it runs.
//
//   node scripts/publish-skill.mjs <skill-id> [--create] [--preview]
//
// --create reserves the ID first (once). --preview stores the version for the skill's owners
// and editors only; a person makes it live on the skill's page.
import { execFileSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TEXT = /\.(md|txt|csv|json)$/;

/** Every text file of a skill, as Slice OS takes them: a path inside the skill and its words. */
export async function skillFiles(id) {
  const folder = join(ROOT, "skills", id);
  const files = [];
  async function walk(at) {
    for (const entry of await readdir(at, { withFileTypes: true })) {
      const path = join(at, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (TEXT.test(entry.name)) files.push({ path: relative(folder, path), text: await readFile(path, "utf8") });
      else throw new Error(`${relative(ROOT, path)} is not a text file. Add pictures and documents on the skill's page.`);
    }
  }
  await walk(folder);
  return files.sort((a, b) => (a.path === "SKILL.md" ? -1 : b.path === "SKILL.md" ? 1 : a.path.localeCompare(b.path)));
}

/** The name and one-line description at the top of SKILL.md, and the instructions under them. */
export function frontMatter(text) {
  const match = /^---\nname: (.+)\ndescription: (.+)\n---\n([\s\S]*)$/.exec(text);
  if (!match) throw new Error("SKILL.md must start with ---, name:, description:, ---");
  return { name: match[1].trim(), description: match[2].trim(), instructions: match[3] };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [id, ...flags] = process.argv.slice(2);
  if (!id || id.startsWith("--")) {
    console.error("Usage: node scripts/publish-skill.mjs <skill-id> [--create] [--preview]");
    process.exit(1);
  }
  const call = (tool, args) =>
    execFileSync(process.execPath, [join(ROOT, "scripts", "slice.mjs"), "call", tool, JSON.stringify(args)], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  try {
    const files = await skillFiles(id);
    const { name, description } = frontMatter(files[0].text);
    if (flags.includes("--create")) process.stdout.write(call("slice_skill_create", { id, name, description }));
    process.stdout.write(call("slice_skill_publish", { id, files, ...(flags.includes("--preview") ? { preview: true } : {}) }));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
