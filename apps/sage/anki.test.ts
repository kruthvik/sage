import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { apkg, cardHtml } from "./anki.ts";

test("an .apkg is a zip holding an Anki collection with one note and one new card per flashcard", () => {
  const z = apkg("Biology", [{ front: "What is $x^2$ at 3?", back: "**9**" }, { front: "a < b?", back: "yes" }], 1_700_000_000_000);
  const v = new DataView(z.buffer, z.byteOffset);
  expect(v.getUint32(0, true)).toBe(0x04034b50);
  const nameLen = v.getUint16(26, true), size = v.getUint32(18, true);
  expect(new TextDecoder().decode(z.subarray(30, 30 + nameLen))).toBe("collection.anki2");
  const db = Database.deserialize(z.subarray(30 + nameLen, 30 + nameLen + size));
  const notes = db.query("SELECT flds FROM notes ORDER BY id").all() as { flds: string }[];
  expect(notes.map(n => n.flds)).toEqual(["What is \\(x^2\\) at 3?\x1f<b>9</b>", "a &lt; b?\x1fyes"]);
  expect((db.query("SELECT count(*) n FROM cards WHERE type=0 AND queue=0").get() as { n: number }).n).toBe(2);
  const decks = JSON.parse((db.query("SELECT decks FROM col").get() as { decks: string }).decks);
  expect(Object.values(decks).map((d: any) => d.name)).toContain("Biology");
  expect(v.getUint32(z.length - 22, true)).toBe(0x06054b50);
});

test("card text keeps money as text", () => {
  expect(cardHtml("$$a$$ and $5 or $6")).toBe("\\[a\\] and $5 or $6");
});
