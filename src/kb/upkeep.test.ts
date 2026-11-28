import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CityRecord, KB_YEAR, RULES_KEY } from "@kb/schema";
import { canPromote, changeNotes, fieldAges, fieldsUnderReview, queueOrder, recordYear, refreshPlan, rolloverRecord, type QueueRow, type ReportLike } from "./upkeep";

const raw = (id: string) => JSON.parse(readFileSync(`data/cities/${id}.json`, "utf8")) as Record<string, unknown>;
const city = (id: string) => CityRecord.parse(raw(id));
const rome = city("rome");

describe("freshness", () => {
  it("dates each fact by its own source, or the guide's research date", () => {
    const ages = fieldAges(rome, rome.meta.last_researched);
    const leonardo = ages.find((f) => f.path === "airport_to_center[0]")!;
    const listed = rome.sources.find((s) => s.url === rome.airport_to_center[0].source);
    expect(leonardo.accessed).toBe(listed?.accessed ?? rome.meta.last_researched);
    expect(ages.every((f) => f.months <= 0.5)).toBe(true);
  });

  it("re-checks facts after six months and redoes a guide after twelve", () => {
    const fresh = refreshPlan([{ id: "rome", record: rome }], rome.meta.last_researched);
    expect(fresh).toEqual([]);
    const later = refreshPlan([{ id: "rome", record: rome }], "2027-06-30");
    expect(later).toHaveLength(1);
    expect(later[0].kind).toBe("field_refresh");
    expect(later[0].fields).toContain("airport_to_center[0]");
    // Facts that hand off to the country record are the country's job.
    expect(later[0].fields).not.toContain("cannabis");
    const old = refreshPlan([{ id: "rome", record: rome }], "2027-12-01");
    expect(old[0]).toMatchObject({ kind: "refresh", fields: [] });
  });

  it("puts the most wanted cities first", () => {
    const paris = city("paris");
    const plan = refreshPlan(
      [
        { id: "rome", record: rome },
        { id: "paris", record: paris },
      ],
      "2027-12-01",
      new Map([["paris", 40]]),
    );
    expect(plan.map((j) => j.cityId)).toEqual(["paris", "rome"]);
  });
});

describe("reports and review", () => {
  const report = (fieldPath: string, kind: ReportLike["kind"] = "outdated", status: ReportLike["status"] = "open"): ReportLike => ({ fieldPath, kind, status });

  it("puts a field under review at three open reports", () => {
    const two = [report("costs.tourist_tax"), report("costs.tourist_tax"), report("costs.tourist_tax", "wrong", "rejected")];
    expect(fieldsUnderReview(two)).toEqual([]);
    expect(fieldsUnderReview([...two, report("costs.tourist_tax", "wrong")])).toEqual(["costs.tourist_tax"]);
  });

  it("promotes only when every fact is verified or an estimate and nothing unsafe is open", () => {
    const check = canPromote(rome);
    const unchecked = check.blockers.length;
    expect(check.ok).toBe(unchecked === 0);
    const unsafe = canPromote(rome, [report("safety", "unsafe")]);
    expect(unsafe.ok).toBe(false);
    expect(unsafe.blockers.at(-1)).toBe('1 open "unsafe" report');
    expect(canPromote(rome, [report("safety", "unsafe", "rejected")]).blockers).toHaveLength(unchecked);
  });

  it("orders the queue: unsafe, popular auto-researched, under review, then reports and quality", () => {
    const row = (id: string, over: Partial<QueueRow>): QueueRow => ({ id, status: "verified", quality: 80, requests: 0, openReports: 0, unsafeReports: 0, ...over });
    const order = queueOrder([
      row("done", {}),
      row("weak", { status: "auto_researched", quality: 40 }),
      row("popular", { status: "auto_researched", requests: 12 }),
      row("flagged", { status: "needs_review" }),
      row("danger", { unsafeReports: 1 }),
      row("weaker", { status: "auto_researched", quality: 30 }),
    ]).map((r) => r.id);
    expect(order).toEqual(["danger", "popular", "flagged", "weaker", "weak", "done"]);
  });
});

describe("change notes", () => {
  it("names price, tax and rule changes in plain words", () => {
    const next = structuredClone(rome);
    next.airport_to_center[0] = { ...next.airport_to_center[0], price: 15 };
    next.costs.tourist_tax = { ...next.costs.tourist_tax, summary: "A new tax." };
    next[RULES_KEY] = [...next[RULES_KEY], "A new fine."];
    const notes = changeNotes(rome, next);
    expect(notes).toContain(`${rome.airport_to_center[0].route}: €14 → €15`);
    expect(notes).toContain("Tourist tax updated");
    expect(notes).toContain("1 new rule or fine");
    expect(changeNotes(rome, rome)).toEqual([]);
  });

  it("caps a long list", () => {
    const next = structuredClone(rome);
    next.top_attractions = next.top_attractions.map((a) => ({ ...a, name: `${a.name} (new)` }));
    const notes = changeNotes(rome, next, 4);
    expect(notes).toHaveLength(4);
    expect(notes[3]).toMatch(/^and \d+ more changes$/);
  });
});

describe("new-year rollover", () => {
  it("moves a guide to the next year and keeps last year as history", () => {
    const before = raw("rome");
    expect(recordYear(before)).toBe(KB_YEAR);
    const after = rolloverRecord(before, KB_YEAR + 1);
    expect(recordYear(after)).toBe(KB_YEAR + 1);
    expect(after[`rules_and_fines_${KB_YEAR + 1}`]).toEqual(before[`rules_and_fines_${KB_YEAR}`]);
    expect(after[`whats_new_${KB_YEAR + 1}`]).toEqual([]);
    expect(after[`rules_and_fines_${KB_YEAR}`]).toBeUndefined();
    expect((after.history as Record<string, unknown>)[String(KB_YEAR)]).toEqual({
      rules_and_fines: before[`rules_and_fines_${KB_YEAR}`],
      whats_new: before[`whats_new_${KB_YEAR}`],
    });
    expect((after.meta as { verify_before_launch: string[] }).verify_before_launch).toContain(`Rules and fines for ${KB_YEAR + 1}`);
    // Keys stay where they were, so the file diff is small.
    const keys = Object.keys(after);
    expect(keys.indexOf(`rules_and_fines_${KB_YEAR + 1}`)).toBe(Object.keys(before).indexOf(`rules_and_fines_${KB_YEAR}`));
  });

  it("does nothing when the guide is already on that year", () => {
    const before = raw("rome");
    expect(rolloverRecord(before, KB_YEAR)).toBe(before);
    const twice = rolloverRecord(rolloverRecord(before, KB_YEAR + 1), KB_YEAR + 2);
    expect(Object.keys(twice.history as object)).toEqual([String(KB_YEAR), String(KB_YEAR + 1)]);
  });
});
