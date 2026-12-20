import { expect, test } from "bun:test";
import { fieldsAnswer, readFields } from "./answer-fields.ts";

const ledger = { label: "Post the sale", type: "table", columns: ["Account", "Debit", "Credit"], rows: [["Cash", "", ""], ["Sales revenue", "", ""]] } as const;

test("a table field: rows must match its columns, and the grader reads the whole grid", () => {
  expect(readFields({ fields: [ledger] })).toHaveLength(1);
  expect(readFields({ fields: [{ ...ledger, rows: [["Cash", ""]] }] })).toEqual([]);   // a row too short
  expect(readFields({ fields: [{ ...ledger, columns: undefined }] })).toEqual([]);    // no columns
  // Values are one entry per cell, row by row; given cells stay empty there; a blank stays blank (the unused side).
  const v = [["", "500", "", "", "", "500"]];
  expect(fieldsAnswer([ledger as any], v)).toBe("1. Post the sale: \n\n| Account | Debit | Credit |\n| --- | --- | --- |\n| Cash | 500 |  |\n| Sales revenue |  | 500 |");
  // A lone $ is money and stays; $…$ around maths goes.
  expect(fieldsAnswer([{ ...ledger, label: "Find $x^2$", columns: ["Account", "Debit ($)", "Credit ($)"] } as any], v)).toContain("1. Find x^2: \n\n| Account | Debit ($) | Credit ($) |");
  expect(fieldsAnswer([ledger as any], [[]])).toBe("");
});

test("a form-style table: dropdown columns are listed per column and never outnumber the columns", () => {
  const form = { ...ledger, columnOptions: [["Cash", "Sales revenue", "Inventory"], [], []] };
  expect(readFields({ fields: [form] })).toHaveLength(1);
  expect(readFields({ fields: [{ ...form, columnOptions: [[], [], [], ["x"]] }] })).toEqual([]);
  // A picked option reaches the grader like a typed cell.
  expect(fieldsAnswer([{ ...form, rows: [["", "500", ""]] } as any], [["Cash"]])).toContain("| Cash | 500 |  |");
});
