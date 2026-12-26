import { describe, it, expect } from "vitest";
import { applyEdit, draftFromRow, draftProblem } from "./questionEdit";

const row = { question: "প্রশ্ন", correct_option: "বিদুর", wrong_option_1: "ভীষ্ম", wrong_option_2: "কর্ণ", wrong_option_3: "গান্ধারী", explanation: null };

describe("quiz edit box", () => {
  it("fills every option from the database row", () => {
    expect(draftFromRow(row)).toMatchObject({ correct_option: "বিদুর", wrong_option_3: "গান্ধারী", explanation: "" });
  });
  it("refuses empty and repeated options, and an empty question", () => {
    const d = draftFromRow(row);
    expect(draftProblem(d)).toBe("");
    expect(draftProblem({ ...d, wrong_option_2: "  " })).toMatch(/four options/);
    expect(draftProblem({ ...d, wrong_option_2: "বিদুর " })).toMatch(/same/);
    expect(draftProblem({ ...d, question: "" })).toMatch(/question is empty/);
  });
  it("shows the saved text and keeps the option order", () => {
    const q = { ...row, _options: ["কর্ণ", "বিদুর", "ভীষ্ম", "গান্ধারী"].map(label => ({ label })) };
    const name = applyEdit(q, row, { ...draftFromRow(row), question: "নতুন", correct_option: "মহাত্মা বিদুর" });
    expect(q.question).toBe("নতুন");
    expect(q._options.map(o => o.label)).toEqual(["কর্ণ", "মহাত্মা বিদুর", "ভীষ্ম", "গান্ধারী"]);
    expect(q.correct_option).toBe("মহাত্মা বিদুর");
    expect(name("বিদুর")).toBe("মহাত্মা বিদুর");
    expect(name(null)).toBe(null);
  });
  it("takes all four options from the box when the screen was out of date (e.g. emptied options just repaired)", () => {
    const q = { question: "প্রশ্ন", _options: ["", "বিদুর", "", ""].map(label => ({ label })) };
    applyEdit(q, row, draftFromRow(row));
    expect(q._options.map(o => o.label).sort()).toEqual(["বিদুর", "ভীষ্ম", "কর্ণ", "গান্ধারী"].sort());
  });
  it("does not reveal the answer of a question not answered yet", () => {
    const q = { question: "প্রশ্ন", _options: [{ label: "বিদুর" }] };
    applyEdit(q, row, draftFromRow(row));
    expect(q.correct_option).toBeUndefined();
  });
});
