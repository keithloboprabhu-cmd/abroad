"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CITIES } from "@/data/cities";
import { WEEKDAYS_SHORT, formatRange, formatWithWeekday } from "@/lib/dates";
import type { Semester } from "@/lib/model";
import { benchText } from "@/lib/optimizer/optimize";
import { currentBench, todayISO } from "@/lib/plan";
import { useSemester } from "@/lib/store";
import { findConflicts, suggestWindows, windowDays } from "@/lib/windows";
import { SemesterCalendar } from "./SemesterCalendar";
import { navFrom } from "./nav";
import { Sheet, TopicSwitch } from "./Sheet";
import { TagBoard, type TagDef } from "./Tags";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import { WindowEditor } from "./WindowEditor";
import { ClassList, DateList } from "./ScheduleEditor";
import "./app.css";
import "./ui.css";
import "./onboarding.css";
import "./schedule.css";

type Topic = "classes" | "exams" | "breaks" | "weekends" | "bench";
const TOPIC_LABEL: Record<Topic, string> = {
  classes: "Classes",
  exams: "Exams",
  breaks: "Breaks",
  weekends: "Long weekends",
  bench: "Cities waiting",
};

function Schedule({ semester }: { semester: Semester }) {
  const classes = useSemester((s) => s.classes);
  const events = useSemester((s) => s.events);
  const windows = useSemester((s) => s.windows);
  const trips = useSemester((s) => s.trips);
  const store = useSemester();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const bench = useMemo(() => currentBench(store), [store]);

  const suggestions = useMemo(() => suggestWindows(semester, classes, events, windows), [semester, classes, events, windows]);
  const conflictIds = useMemo(() => new Set(windows.filter((w) => findConflicts(w, events).length > 0).map((w) => w.id)), [windows, events]);
  const tripNames = useMemo(() => Object.fromEntries(trips.map((t) => [t.windowId, CITIES[t.cityId]?.name ?? ""])), [trips]);
  const selected = windows.find((w) => w.id === selectedId) ?? null;
  const home = CITIES[semester.cityId];
  const [topic, setTopic] = useState<Topic | null>(null);

  // One tag per part of the timetable, each with its answer up front.
  const classDays = [...new Set(classes.flatMap((c) => c.weekdays))].sort((x, y) => x - y);
  const exams = events.filter((e) => e.kind === "exam");
  const breaks = events.filter((e) => e.kind === "break");
  const firstOf = (list: typeof events) => [...list].sort((a, b) => (a.start < b.start ? -1 : 1))[0];
  const nextExam = firstOf(exams.filter((e) => e.end >= todayISO()));
  const tags: TagDef[] = [
    {
      id: "classes",
      label: TOPIC_LABEL.classes,
      icon: "book",
      accent: "sky",
      answer: classes.length === 0 ? "None yet" : `${classes.length} ${classes.length === 1 ? "class" : "classes"}`,
      sub: classes.length === 0 ? "Add them to find long weekends" : `On ${classDays.map((d) => WEEKDAYS_SHORT[d]).join(" ")}`,
    },
    {
      id: "exams",
      label: TOPIC_LABEL.exams,
      icon: "calendar",
      accent: "coral",
      answer: exams.length === 0 ? "None yet" : `${exams.length} ${exams.length === 1 ? "exam" : "exams"}`,
      sub: exams.length === 0 ? "Add them so trips miss them" : nextExam ? `Next: ${nextExam.name}, ${formatRange(nextExam.start, nextExam.end)}` : "All done",
    },
    {
      id: "breaks",
      label: TOPIC_LABEL.breaks,
      icon: "plane",
      accent: "lilac",
      answer: breaks.length === 0 ? "None yet" : `${breaks.length} ${breaks.length === 1 ? "break" : "breaks"}`,
      sub: breaks.length === 0 ? "Add one for a longer trip" : `${firstOf(breaks).name}, ${formatRange(firstOf(breaks).start, firstOf(breaks).end)}`,
    },
    ...(classes.length > 0 || breaks.length > 0
      ? [
          {
            id: "weekends",
            label: TOPIC_LABEL.weekends,
            icon: "when",
            accent: "sunflower",
            answer: suggestions.length === 0 ? "All added" : `${suggestions.length} to add`,
            sub: suggestions[0]
              ? `First: ${suggestions[0].reason === "Weekend" ? "" : `${suggestions[0].reason}, `}${formatWithWeekday(suggestions[0].start)} – ${formatWithWeekday(suggestions[0].end)}`
              : "Every long weekend your timetable allows",
          } satisfies TagDef,
        ]
      : []),
    ...(bench.length > 0
      ? [
          {
            id: "bench",
            label: TOPIC_LABEL.bench,
            icon: "trips",
            accent: "mint",
            answer: `${bench.length} ${bench.length === 1 ? "city" : "cities"}`,
            sub: bench
              .slice(0, 3)
              .map((b) => CITIES[b.cityId].name)
              .join(", "),
          } satisfies TagDef,
        ]
      : []),
  ];

  return (
    <main className="page">
      <TopBar clock={home ? { city: home.name, timeZone: home.tz } : undefined} links={navFrom("/schedule")} />

      <div className="page-body">
        <header className="page-head">
          <h1 className="sheet-title">Your schedule</h1>
          <p className="sheet-lede">Your classes, exams and breaks decide which weekends are free. Tap a weekend on the calendar to add or remove it.</p>
        </header>

        <div className="schedule-grid">
          <div className="schedule-col">
            <TagBoard tags={tags} onOpen={(id) => setTopic(id as Topic)} label="Your timetable" className="schedule-tags" />
          </div>

          <div className="schedule-col">
            <section className="sheet panel" aria-labelledby="windows-title">
              <div className="panel-head">
                <h2 id="windows-title" className="panel-title">
                  Your free weekends
                </h2>
                <span className="mono tools-count">{windows.length} free</span>
              </div>
              {conflictIds.size > 0 && (
                <p className="flag">{conflictIds.size === 1 ? "One weekend clashes" : `${conflictIds.size} weekends clash`} with an exam. Tap a striped weekend to fix it.</p>
              )}
              {selected && (
                <WindowEditor
                  window={selected}
                  semester={semester}
                  windows={windows}
                  events={events}
                  onResize={(edge, delta) => store.resizeWindow(selected.id, edge, delta)}
                  onRemove={() => {
                    store.removeWindow(selected.id);
                    setSelectedId(null);
                  }}
                />
              )}
              <SemesterCalendar
                start={semester.start}
                end={semester.end}
                windows={windows}
                events={events}
                classes={classes}
                selectedId={selectedId}
                conflictIds={conflictIds}
                tripNames={tripNames}
                onDay={(day) => {
                  store.toggleWeekend(day);
                  const added = useSemester.getState().windows.find((w) => w.start <= day && day <= w.end);
                  setSelectedId(added?.id ?? null);
                }}
                onWindow={(id) => setSelectedId((cur) => (cur === id ? null : id))}
              />
              {windows.length > 0 && (
                <button type="button" className="btn btn-quiet btn-small redraft" onClick={store.replan}>
                  Fill free weekends from my wishlist
                </button>
              )}
            </section>
          </div>
        </div>

        <Sheet
          open={topic != null}
          onClose={() => setTopic(null)}
          label={topic ? TOPIC_LABEL[topic] : "Timetable"}
          head={topic && <TopicSwitch value={topic} options={tags.map((t) => ({ id: t.id as Topic, label: TOPIC_LABEL[t.id as Topic] }))} onChange={setTopic} label="Show" />}
        >
          {topic === "classes" && <ClassList />}
          {topic === "exams" && <DateList semester={semester} kind="exam" />}
          {topic === "breaks" && <DateList semester={semester} kind="break" />}
          {topic === "weekends" && (
            <>
              {suggestions.length > 1 && (
                <button type="button" className="btn btn-primary btn-small" onClick={() => suggestions.forEach(store.acceptSuggestion)}>
                  Add all {suggestions.length}
                </button>
              )}
              {suggestions.length === 0 ? (
                <p className="empty">You&rsquo;ve got every long weekend your timetable allows.</p>
              ) : (
                <ul className="rows suggestions">
                  {suggestions.map((s) => (
                    <li className="row" key={s.start}>
                      <div className="row-main">
                        <div className="row-title mono">
                          {formatWithWeekday(s.start)} – {formatWithWeekday(s.end)}
                        </div>
                        <div className="row-sub">
                          {windowDays(s)} days. {s.reason}
                        </div>
                      </div>
                      <button type="button" className="btn btn-quiet btn-small" onClick={() => store.acceptSuggestion(s)}>
                        {s.stretches ? "Stretch" : "Add"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {topic === "bench" && (
            <>
              <ul className="bench-rows">
                {bench.map((b) => (
                  <li key={b.cityId}>
                    <strong>{CITIES[b.cityId].name}</strong> <span>{benchText(b)}</span>
                  </li>
                ))}
              </ul>
              <p className="panel-note">
                <Link className="text-link" href="/city">
                  Change your wishlist
                </Link>{" "}
                to reorder or remove cities.
              </p>
            </>
          )}
        </Sheet>
      </div>
    </main>
  );
}

/** Classes, exams and breaks, and the free windows they leave. */
export function SchedulePage() {
  const ready = useAppReady();
  const router = useRouter();
  const semester = useSemester((s) => s.semester);

  useEffect(() => {
    if (ready && !semester) router.replace("/onboarding");
  }, [ready, semester, router]);

  return ready && semester ? <Schedule semester={semester} /> : <main className="page" aria-busy="true" />;
}
