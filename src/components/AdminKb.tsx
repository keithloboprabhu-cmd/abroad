"use client";

/**
 * The KB review queue, read-only until the live KB is connected.
 *
 * Shows every guide in the order an admin should look at it (src/kb/upkeep.ts
 * `queueOrder`, the same order as the `kb_review_queue` view): what stops it
 * being verified, what to check before launch, which facts are getting old,
 * and reports filed on this device. Promoting, editing and rolling back run
 * against Supabase (`kb_promote`, `kb_rollback`); until then a guide is fixed
 * by editing its file in data/cities.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { REPORT_KINDS, REPORT_PARTS, useKbReports } from "@/kb/reports";
import { queueOrder, type QueueRow } from "@/kb/upkeep";
import { navFrom } from "./nav";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import "./app.css";
import "./ui.css";
import "./schedule.css";
import "./guide.css";
import "./admin.css";

interface ReviewEntry {
  id: string;
  name: string;
  status: QueueRow["status"];
  quality: number;
  last_researched: string;
  blockers: string[];
  verify_before_launch: string[];
  stale: string[];
  oldest_fact: string;
}

const LINKS = navFrom("/admin/kb");
const STATUS_LABEL: Record<QueueRow["status"], string> = { verified: "Verified", auto_researched: "Auto-researched", needs_review: "Being checked", stub: "Stub" };
const KIND_LABEL = Object.fromEntries(REPORT_KINDS.map((k) => [k.id, k.label]));
const PART_LABEL = Object.fromEntries(Object.values(REPORT_PARTS).flatMap((list) => list.map((p) => [p.path, p.label])));
const FILTERS = [
  { id: "all", label: "All" },
  { id: "unverified", label: "Not verified" },
  { id: "reports", label: "Reported" },
  { id: "stale", label: "Getting old" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

export function AdminKb() {
  const ready = useAppReady();
  const [entries, setEntries] = useState<ReviewEntry[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const reports = useKbReports((s) => s.reports);
  const resolve = useKbReports((s) => s.remove);

  useEffect(() => {
    fetch("/kb/review.json")
      .then((res) => (res.ok ? res.json() : []))
      .catch(() => [])
      .then(setEntries);
  }, []);

  const rows = useMemo(() => {
    if (!entries) return [];
    const byCity = new Map<string, typeof reports>();
    for (const r of reports) byCity.set(r.cityId, [...(byCity.get(r.cityId) ?? []), r]);
    const withCounts = entries.map((e) => {
      const mine = byCity.get(e.id) ?? [];
      return { ...e, requests: 0, reports: mine, openReports: mine.length, unsafeReports: mine.filter((r) => r.kind === "unsafe").length };
    });
    return queueOrder(withCounts).filter(
      (r) => filter === "all" || (filter === "unverified" ? r.status !== "verified" : filter === "reports" ? r.openReports > 0 : r.stale.length > 0),
    );
  }, [entries, reports, filter]);

  const counts = entries && {
    verified: entries.filter((e) => e.status === "verified").length,
    stale: entries.filter((e) => e.stale.length).length,
  };

  return (
    <main className="page">
      <TopBar links={LINKS} />
      <div className="page-body admin">
        <header className="page-head">
          <h1 className="sheet-title">Guide review queue</h1>
          <p>
            {counts
              ? `${entries!.length} guides: ${counts.verified} verified, ${entries!.length - counts.verified} still to verify, ${counts.stale} with facts past six months.`
              : "Loading the guides…"}
          </p>
          <p className="panel-note">
            Read-only for now. Promote, edit and roll back work once the live KB is connected (Supabase, migration <code>kb_upkeep</code>). Until then, fix a guide in{" "}
            <code>data/cities/&lt;id&gt;.json</code>, then run <code>npm run kb:validate</code>. Reports below are the ones filed on this device.
          </p>
        </header>

        <div className="chips" role="radiogroup" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" role="radio" className="chip" aria-checked={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>

        {ready && entries && rows.length === 0 && <p className="empty">Nothing here.</p>}
        <ol className="admin-queue" aria-label="Guides to review, most urgent first">
          {rows.map((r) => (
            <li key={r.id}>
              <details className="gx-more admin-row">
                <summary>
                  <span className="admin-name">{r.name}</span>
                  <span className="guide-status" data-status={r.status}>
                    <i aria-hidden="true" />
                    {STATUS_LABEL[r.status]}
                  </span>
                  <span className="admin-meta">
                    Quality {r.quality}
                    {r.blockers.length > 0 && `, ${r.blockers.length} to verify`}
                    {r.openReports > 0 && `, ${r.openReports} ${r.openReports === 1 ? "report" : "reports"}`}
                    {r.stale.length > 0 && `, ${r.stale.length} getting old`}
                  </span>
                </summary>
                <div className="gx-more-body admin-detail">
                  <p className="panel-note">
                    Researched {r.last_researched}. Oldest fact read {r.oldest_fact}. File: <code>data/cities/{r.id}.json</code>.{" "}
                    <Link className="text-link" href={`/city?id=${r.id}`}>
                      Open the guide
                    </Link>
                  </p>
                  {r.reports.length > 0 && (
                    <section>
                      <h3>Reports from this device</h3>
                      <ul className="admin-reports">
                        {r.reports.map((rep) => (
                          <li key={rep.id} data-kind={rep.kind}>
                            <strong>{KIND_LABEL[rep.kind]}</strong>, {PART_LABEL[rep.fieldPath] ?? rep.fieldPath} <span className="panel-note">({rep.createdAt.slice(0, 10)})</span>
                            {rep.note && <q>{rep.note}</q>}
                            <button type="button" className="btn btn-quiet btn-small" onClick={() => resolve(rep.id)}>
                              Mark resolved
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                  <section>
                    <h3>Before it can be verified</h3>
                    {r.blockers.length ? (
                      <ul className="guide-list">
                        {r.blockers.map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    ) : (
                      <p>Nothing: every volatile fact is verified or an explicit estimate.</p>
                    )}
                  </section>
                  {r.verify_before_launch.length > 0 && (
                    <section>
                      <h3>Check before launch</h3>
                      <ul className="guide-list">
                        {r.verify_before_launch.map((v) => (
                          <li key={v}>{v}</li>
                        ))}
                      </ul>
                    </section>
                  )}
                  {r.stale.length > 0 && (
                    <section>
                      <h3>Facts past six months</h3>
                      <p>{r.stale.join(", ")}</p>
                    </section>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ol>
      </div>
    </main>
  );
}
