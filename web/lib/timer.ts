/**
 * Types and timing rules mirrored from api/src/domain/timer.ts. The API owns the state;
 * the browser only needs these to draw the light and clock between snapshots.
 */
export type Light = "off" | "green" | "amber" | "red";
export type TimerStatus = "idle" | "running" | "paused";

export interface Thresholds {
  greenSec: number;
  amberSec: number;
  redSec: number;
}

export interface Preset {
  id: string;
  label: string;
  thresholds: Thresholds;
}

export interface HistoryEntry {
  speaker: string;
  label: string;
  thresholds: Thresholds;
  durationMs: number;
  finishedAt: number;
  qualified: boolean;
}

export interface AgendaItem {
  speaker: string;
  presetId: string | null;
  label: string;
  thresholds: Thresholds;
}

export interface RoomState {
  code: string;
  createdAt: number;
  updatedAt: number;
  presetId: string | null;
  label: string;
  thresholds: Thresholds;
  status: TimerStatus;
  startedAt: number | null;
  accumulatedMs: number;
  manualLight: Light | null;
  speaker: string;
  history: HistoryEntry[];
  agenda: AgendaItem[];
}

export const GRACE_SEC = 30;

export function elapsedMs(room: Pick<RoomState, "status" | "startedAt" | "accumulatedMs">, serverNow: number): number {
  if (room.status === "running" && room.startedAt !== null) {
    return room.accumulatedMs + Math.max(0, serverNow - room.startedAt);
  }
  return room.accumulatedMs;
}

export function lightFor(thresholds: Thresholds, elapsed: number): Light {
  const sec = elapsed / 1000;
  if (sec >= thresholds.redSec) return "red";
  if (sec >= thresholds.amberSec) return "amber";
  if (sec >= thresholds.greenSec) return "green";
  return "off";
}

/** The light everyone should see: the timekeeper's manual choice wins over the clock. */
export function currentLight(room: RoomState, serverNow: number): Light {
  return room.manualLight ?? lightFor(room.thresholds, elapsedMs(room, serverNow));
}

/** True once the speaker is past the maximum plus the grace period. */
export function isOvertime(thresholds: Thresholds, elapsed: number): boolean {
  return elapsed / 1000 > thresholds.redSec + GRACE_SEC;
}

/** "m:ss" for a duration in milliseconds (rounded down to the second). */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function formatSeconds(sec: number): string {
  return formatDuration(sec * 1000);
}

/** Parses "m:ss", "m" or a plain number of minutes like "1.5" into whole seconds. */
export function parseDuration(text: string): number | null {
  const value = text.trim();
  const clock = value.match(/^(\d{1,2}):([0-5]\d)$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  if (/^\d{1,2}(\.\d+)?$/.test(value)) return Math.round(Number(value) * 60);
  return null;
}

export const LIGHT_COLOURS: Record<Light, string> = {
  off: "#111827",
  green: "#16a34a",
  amber: "#f59e0b",
  red: "#dc2626",
};

/** Text colour that stays readable on each light (white is too faint on amber). */
export const LIGHT_TEXT_COLOURS: Record<Light, string> = {
  off: "#ffffff",
  green: "#ffffff",
  amber: "#1f2937",
  red: "#ffffff",
};

export const LIGHT_LABELS: Record<Light, string> = {
  off: "Off",
  green: "Green",
  amber: "Amber",
  red: "Red",
};

type TimingResult = { kind: "under" | "on-time" | "over"; marginMs: number };

/** Where a finished speech landed against its timing: under the minimum, within it, or over the maximum. */
export function timingResult(entry: Pick<HistoryEntry, "durationMs" | "thresholds">): TimingResult {
  const minMs = entry.thresholds.greenSec * 1000;
  const maxMs = entry.thresholds.redSec * 1000;
  if (entry.durationMs < minMs) return { kind: "under", marginMs: minMs - entry.durationMs };
  if (entry.durationMs > maxMs) return { kind: "over", marginMs: entry.durationMs - maxMs };
  return { kind: "on-time", marginMs: 0 };
}

/** "On time", "0:12 under" or "0:40 over"; a margin is rounded up so a speech a moment over never reads 0:00. */
export function describeResult(entry: Pick<HistoryEntry, "durationMs" | "thresholds">): string {
  const { kind, marginMs } = timingResult(entry);
  if (kind === "on-time") return "On time";
  return `${formatDuration(Math.ceil(marginMs / 1000) * 1000)} ${kind}`;
}

/** The timer's report as plain text, in speaking order, for pasting into minutes or a chat. */
export function formatReport(code: string, history: HistoryEntry[]): string {
  const lines = [...history].reverse().map((h, i) => {
    const qualifies = h.qualified ? "qualifies" : "doesn't qualify";
    return `${i + 1}. ${h.speaker || "(no name)"} · ${h.label} · ${formatDuration(h.durationMs)} · ${describeResult(h).toLowerCase()} · ${qualifies}`;
  });
  return [`Timer's report · Room ${code}`, ...lines].join("\n");
}

/** A timing as the API takes it: a preset, or a label with custom thresholds. */
export type TimingInput = { presetId: string } | { label: string; thresholds: Thresholds };

/** The timing input that reproduces an agenda item, log entry or the room's current timing. */
export function timingOf(t: { presetId?: string | null; label: string; thresholds: Thresholds }): TimingInput {
  return t.presetId ? { presetId: t.presetId } : { label: t.label, thresholds: t.thresholds };
}
