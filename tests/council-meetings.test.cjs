const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const materialsDir = path.join(root, "_data/podklady_zasedani");
const key = item => `${item.term_id}-${item.number}`;

const meetings = fs.readdirSync(path.join(root, "usneseni"))
  .filter(year => /^\d{4}$/.test(year))
  .flatMap(year => fs.readdirSync(path.join(root, "usneseni", year))
    .filter(slug => /^ZM-\d+$/.test(slug))
    .map(slug => {
      const page = fs.readFileSync(path.join(root, "usneseni", year, slug, "index.html"), "utf8");
      const field = name => page.match(new RegExp(`^${name}: "?([^"\\n]+)"?$`, "m"))?.[1];
      return {slug, organ: field("meeting_organ"), date: field("meeting_date"),
        term_id: field("term_id"), number: Number(field("meeting_number"))};
    }));

test("council meeting pages carry the metadata the council index is built from", () => {
  assert.ok(meetings.length > 0);
  for (const meeting of meetings) {
    assert.equal(meeting.organ, "ZM", meeting.slug);
    assert.equal(meeting.slug, `ZM-${meeting.number}`);
    assert.match(meeting.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(meeting.term_id, meeting.slug);
  }
  assert.equal(new Set(meetings.map(key)).size, meetings.length);
});

test("recording materials belong to an existing meeting and link to existing files", () => {
  const known = new Set(meetings.map(key));
  for (const file of fs.readdirSync(materialsDir)) {
    const materials = JSON.parse(fs.readFileSync(path.join(materialsDir, file), "utf8"));
    assert.equal(file, `${key(materials)}.json`);
    assert.ok(known.has(key(materials)), `${file} has no meeting`);
    if (materials.transcript_url) assert.ok(fs.existsSync(path.join(root, materials.transcript_url)), file);
    if (materials.recording_url) assert.match(materials.recording_url, /^https:\/\/(www\.youtube\.com|youtu\.be)\//);
    if (materials.summary_url) {
      const [, , year, month, day, slug] = materials.summary_url.split("/");
      assert.ok(fs.existsSync(path.join(root, "_posts", `${year}-${month}-${day}-${slug}.md`)), file);
    }
  }
});
