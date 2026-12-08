// The skills in skills/ are text that members' AI assistants read at Slice OS. These checks
// hold them to Slice OS's limits and keep real drive addresses out of a public repository.
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { frontMatter, skillFiles } from "../scripts/publish-skill.mjs";

const SKILLS = join(dirname(fileURLToPath(import.meta.url)), "..", "skills");
const ids = (await readdir(SKILLS, { withFileTypes: true })).filter((one) => one.isDirectory()).map((one) => one.name);

test("there is at least one skill", () => assert.ok(ids.length > 0));

for (const id of ids) {
  test(`${id}: its ID, name, description and instructions fit Slice OS's limits`, async () => {
    assert.match(id, /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
    assert.ok(id.length >= 3 && id.length <= 32);
    const files = await skillFiles(id);
    assert.equal(files[0].path, "SKILL.md");
    const { name, description, instructions } = frontMatter(files[0].text);
    assert.ok(name.length <= 80, "name is over 80 characters");
    assert.ok(description.length <= 200, `description is ${description.length} characters, over 200`);
    assert.ok(instructions.length <= 20_000, "instructions are over 20,000 characters");
    assert.ok(files.length <= 100);
    for (const file of files) assert.ok(Buffer.byteLength(file.text) <= 512 * 1024, `${file.path} is over 512 KB`);
  });

  test(`${id}: SKILL.md names every other file, and names no file that is missing`, async () => {
    const files = await skillFiles(id);
    const paths = files.slice(1).map((file) => file.path);
    const named = [...files[0].text.matchAll(/`((?:references|examples|media)\/[^`]+)`/g)].map((match) => match[1]);
    for (const path of paths) assert.ok(named.includes(path), `SKILL.md does not name ${path}, so an AI will never read it`);
    for (const path of named) assert.ok(paths.includes(path), `SKILL.md names ${path}, which is not in the skill`);
  });

  test(`${id}: holds no real Google Drive address`, async () => {
    for (const file of await skillFiles(id))
      assert.doesNotMatch(file.text, /\/(?:d|folders)\/[A-Za-z0-9_-]{20,}/, `${file.path} holds what looks like a real drive ID`);
  });
}
