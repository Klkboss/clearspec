import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseResults, plainMiss, summaryText } from "../eval/report";

describe("eval report (the /evaluation page data)", () => {
  it("eval/results/summary.json is up to date with the results files (run npm run eval:report)", () => {
    expect(readFileSync("eval/results/summary.json", "utf8")).toBe(summaryText());
  });

  it("parses the run line, metrics and only the cases that missed something", () => {
    const r = parseResults(`# ClearSpec evaluation

Run: 2026-12-17T08:35:29.467Z · set: requests (30 requests) · mode: AI + rules (m), full AI runs 30/30

| Metric | Result | Target |
| --- | --- | --- |
| Unsupported Confirmed points | 0 | 0 |

| # | Case | Mode | Misses |
| --- | --- | --- | --- |
| 1 | A | full | all passed |
| 2 | B | full | “Excel files, refreshed weekly” supported→assumed, missing-fp:d7 |
`);
    expect(r).toMatchObject({ run: "2026-12-17T08:35:29.467Z", size: "30 requests", mode: "AI + rules (m), full AI runs 30/30", total: 2 });
    expect(r.metrics).toEqual([{ name: "Unsupported Confirmed points", result: "0", target: "0" }]);
    expect(r.cases).toEqual([{ id: "2", name: "B", misses: ["“Excel files, refreshed weekly” expected supported, got assumed", "Budget: flagged as Missing, though the client covered it"] }]);
  });

  it("writes miss codes in plain words", () => {
    expect(plainMiss("confirm:timetable")).toBe("not found as Confirmed: “timetable”");
    expect(plainMiss("missing:d2")).toBe("Deliverables (pages / screens / assets): not flagged as Missing");
    expect(plainMiss("log “Removed: Android” got “none”")).toBe("change log: expected “Removed: Android”, got “none”");
  });
});
