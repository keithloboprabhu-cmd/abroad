"use client";

/**
 * "Something wrong or out of date?" at the foot of each guide topic. Asks
 * what is wrong and which part, with an optional note, and keeps it for the
 * Abroad! team to review. Nothing a student writes here is shown to anyone else.
 * The guide renders it only after saved data has loaded, and keys it by topic
 * so each topic starts a fresh report.
 */
import { useId, useState } from "react";
import { NOTE_MAX, REPORT_KINDS, REPORT_PARTS, useKbReports, type ReportKind } from "@/kb/reports";

export function ReportIssue({ cityId, cityName, topic }: { cityId: string; cityName: string; topic: string }) {
  const parts = REPORT_PARTS[topic] ?? REPORT_PARTS.about;
  const add = useKbReports((s) => s.add);
  const mine = useKbReports((s) => s.reports.filter((r) => r.cityId === cityId).length);
  const [kind, setKind] = useState<ReportKind | null>(null);
  const [part, setPart] = useState(parts[0].path);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"form" | "saved" | "limit">("form");
  const id = useId();

  const send = () => {
    if (!kind) return;
    setState(add({ cityId, fieldPath: part, kind, note }) ? "saved" : "limit");
    setKind(null);
    setNote("");
  };

  return (
    <details className="gx-more gx-report">
      <summary>Something wrong or out of date?</summary>
      <div className="gx-more-body">
        {state === "saved" ? (
          <div className="gx-report-done" role="status">
            <p>
              <strong>Thanks, that helps.</strong> The Abroad! team checks every report before anything in the guide changes, and your note is never shown to other students.
            </p>
            <p className="panel-note">Reports wait on this device until accounts are switched on, then go to the team.</p>
            <button type="button" className="btn btn-quiet btn-small" onClick={() => setState("form")}>
              Report something else
            </button>
          </div>
        ) : (
          <form
            className="gx-report-form"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <fieldset className="field">
              <legend className="field-label">What&rsquo;s wrong?</legend>
              <div className="chips" role="radiogroup" aria-label="What's wrong">
                {REPORT_KINDS.map((k) => (
                  <button key={k.id} type="button" role="radio" className="chip" aria-checked={kind === k.id} onClick={() => setKind(k.id)}>
                    {k.label}
                  </button>
                ))}
              </div>
            </fieldset>
            {parts.length > 1 && (
              <label className="field">
                <span>Which part</span>
                <select value={part} onChange={(e) => setPart(e.target.value)}>
                  {parts.map((p) => (
                    <option key={p.path} value={p.path}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="field" htmlFor={`${id}-note`}>
              <span>What should it say? (optional)</span>
              <textarea
                id={`${id}-note`}
                value={note}
                maxLength={NOTE_MAX}
                rows={3}
                onChange={(e) => setNote(e.target.value)}
                placeholder={`For example: the airport train in ${cityName} costs €15 now`}
              />
            </label>
            {state === "limit" && (
              <p className="field-error" role="alert">
                That&rsquo;s ten reports today, the daily limit. Try again tomorrow.
              </p>
            )}
            <div className="gx-report-actions">
              <button type="submit" className="btn btn-primary btn-small" disabled={!kind}>
                Send report
              </button>
              {mine > 0 && (
                <span className="panel-note">
                  You&rsquo;ve reported {mine} {mine === 1 ? "thing" : "things"} in this guide.
                </span>
              )}
            </div>
          </form>
        )}
      </div>
    </details>
  );
}
