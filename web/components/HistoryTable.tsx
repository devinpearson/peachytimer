"use client";

import { type FormEvent, useState } from "react";
import type { Command } from "@/lib/api";
import {
  describeResult,
  formatDuration,
  formatReport,
  type HistoryEntry,
  type Preset,
  qualificationText,
  timersDisagree,
} from "@/lib/timer";
import CopyButton from "./CopyButton";
import TimingSelect, { OTHER_TIMING, timingFromValue } from "./TimingSelect";

interface Props {
  code: string;
  history: HistoryEntry[];
  presets: Preset[];
  run: (command: Command) => void;
}

/** The timer's report: every timed speech, in speaking order, each correctable or removable. */
export default function HistoryTable({ code, history, presets, run }: Props) {
  const [editing, setEditing] = useState<number | null>(null);
  if (history.length === 0) return null;
  // A second timer's column appears once any speech has a second time.
  const withSecond = history.some((h) => h.secondTimerMs !== null);
  const columns = withSecond ? 8 : 7;

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Timed so far</h2>
        <CopyButton text={formatReport(code, history)} label="Copy report" />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-gray-500">
            <tr>
              <th className="py-1 font-medium">#</th>
              <th className="py-1 font-medium">Speaker</th>
              <th className="py-1 font-medium">Timing</th>
              <th className="py-1 text-right font-medium">Time</th>
              {withSecond && <th className="py-1 text-right font-medium">Second timer</th>}
              <th className="py-1 text-right font-medium">Result</th>
              <th className="py-1 text-right font-medium">Qualifies</th>
              <th className="py-1">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody data-testid="history">
            {/* The API keeps the newest first; show them in speaking order, like the agenda. */}
            {[...history].reverse().map((h, i) =>
              editing === h.finishedAt ? (
                <EditRow
                  key={h.finishedAt}
                  entry={h}
                  presets={presets}
                  columns={columns}
                  onCancel={() => setEditing(null)}
                  onSave={(command) => {
                    run(command);
                    setEditing(null);
                  }}
                />
              ) : (
                <tr
                  key={h.finishedAt}
                  className={`border-t border-gray-200 dark:border-gray-800 ${timersDisagree(h) ? "bg-amber-50 dark:bg-amber-950" : ""}`}
                  title={timersDisagree(h) ? "The two timers disagree on whether this qualifies: the chief judge decides" : undefined}
                >
                  <td className="py-1 text-gray-500">{i + 1}</td>
                  <td className="py-1">{h.speaker || "—"}</td>
                  <td className="py-1">{h.label}</td>
                  <td className="py-1 text-right font-mono tabular-nums">{formatDuration(h.durationMs)}</td>
                  {withSecond && (
                    <td className="py-1 text-right font-mono tabular-nums">
                      {h.secondTimerMs === null ? "—" : formatDuration(h.secondTimerMs)}
                    </td>
                  )}
                  <td className="py-1 text-right font-mono tabular-nums">{describeResult(h)}</td>
                  <td className={`py-1 text-right ${!h.qualified && h.contest ? "font-semibold text-red-700 dark:text-red-400" : ""}`}>
                    {qualificationText(h)}
                    {timersDisagree(h) && " ⚠"}
                  </td>
                  <td className="py-1 pl-2 text-right">
                    <button
                      type="button"
                      onClick={() => setEditing(h.finishedAt)}
                      aria-label={`Edit speech ${i + 1}`}
                      className="text-brand-primary underline dark:text-sky-300"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">
        A speech qualifies if it&apos;s no more than 30 seconds under the minimum or over the maximum; in a contest,
        outside that it&apos;s disqualified.
        {withSecond && " ⚠ marks a speech the two timers judge differently, for the chief judge to decide."}
      </p>
    </section>
  );
}

/** Corrects a speech's name or timing (which re-judges it), or removes a speech logged by mistake. */
function EditRow({
  entry,
  presets,
  columns,
  onSave,
  onCancel,
}: {
  entry: HistoryEntry;
  presets: Preset[];
  columns: number;
  onSave: (command: Command) => void;
  onCancel: () => void;
}) {
  const [speaker, setSpeaker] = useState(entry.speaker);
  // The entry's own timing comes first, so leaving the select alone keeps it.
  const [timing, setTiming] = useState(OTHER_TIMING);
  const own = { label: `Keep: ${entry.label}`, thresholds: entry.thresholds };

  const save = (event: FormEvent) => {
    event.preventDefault();
    const changed = timing === OTHER_TIMING ? undefined : (timingFromValue(timing) ?? undefined);
    onSave({ type: "edit-history", finishedAt: entry.finishedAt, speaker: speaker.trim(), timing: changed });
  };

  return (
    <tr className="border-t border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-900">
      <td colSpan={columns} className="py-2">
        <form onSubmit={save} className="flex flex-wrap items-center gap-2">
          <input
            aria-label="Speaker's name"
            value={speaker}
            maxLength={80}
            placeholder="Name (optional)"
            onChange={(e) => setSpeaker(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-transparent px-3 py-1.5 dark:border-gray-700"
          />
          <div className="min-w-48 flex-1">
            <TimingSelect id={`edit-timing-${entry.finishedAt}`} aria-label="Timing" presets={presets} other={own} value={timing} onChange={setTiming} />
          </div>
          <span className="font-mono text-gray-500 tabular-nums">{formatDuration(entry.durationMs)}</span>
          <button type="submit" className="rounded border border-brand-primary px-3 py-1.5 font-semibold text-brand-primary dark:border-sky-300 dark:text-sky-300">
            Save
          </button>
          <button
            type="button"
            onClick={() => onSave({ type: "delete-history", finishedAt: entry.finishedAt })}
            className="rounded border border-red-600 px-3 py-1.5 text-red-700 dark:text-red-400"
          >
            Delete
          </button>
          <button type="button" onClick={onCancel} className="px-2 py-1.5 text-gray-600 underline dark:text-gray-400">
            Cancel
          </button>
        </form>
      </td>
    </tr>
  );
}
