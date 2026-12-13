import { z } from "zod";

const LIGHTS = ["off", "green", "amber", "red"] as const;
type Light = (typeof LIGHTS)[number];

/** Seconds into the speech at which each card is shown. */
export const thresholdsSchema = z
  .object({
    greenSec: z.number().int().min(0).max(3600),
    amberSec: z.number().int().min(0).max(3600),
    redSec: z.number().int().min(1).max(3600),
  })
  .refine((t) => t.greenSec <= t.amberSec && t.amberSec <= t.redSec, {
    message: "Thresholds must be in order: green <= amber <= red",
  });
type Thresholds = z.infer<typeof thresholdsSchema>;

interface Preset {
  id: string;
  label: string;
  thresholds: Thresholds;
  /** A speech contest timing: finishing outside the 30-second grace disqualifies. */
  contest?: true;
}

/**
 * Common Toastmasters timings. Green is the minimum time, red the maximum,
 * and amber sits halfway between. Contest timings follow the speech contest rules.
 */
export const PRESETS: readonly Preset[] = [
  { id: "table-topics", label: "Table Topics (1–2 min)", thresholds: { greenSec: 60, amberSec: 90, redSec: 120 } },
  { id: "evaluation", label: "Evaluation (2–3 min)", thresholds: { greenSec: 120, amberSec: 150, redSec: 180 } },
  { id: "ice-breaker", label: "Ice Breaker (4–6 min)", thresholds: { greenSec: 240, amberSec: 300, redSec: 360 } },
  { id: "speech", label: "Prepared speech (5–7 min)", thresholds: { greenSec: 300, amberSec: 360, redSec: 420 } },
  { id: "long-speech", label: "Long speech (8–10 min)", thresholds: { greenSec: 480, amberSec: 540, redSec: 600 } },
  { id: "general-evaluation", label: "General Evaluation (5–7 min)", thresholds: { greenSec: 300, amberSec: 360, redSec: 420 } },
  { id: "contest-international", label: "International Speech Contest (5–7 min)", thresholds: { greenSec: 300, amberSec: 360, redSec: 420 }, contest: true },
  { id: "contest-humorous", label: "Humorous Speech Contest (5–7 min)", thresholds: { greenSec: 300, amberSec: 360, redSec: 420 }, contest: true },
  { id: "contest-evaluation", label: "Evaluation Contest (2–3 min)", thresholds: { greenSec: 120, amberSec: 150, redSec: 180 }, contest: true },
  { id: "contest-table-topics", label: "Table Topics Contest (1–2 min)", thresholds: { greenSec: 60, amberSec: 90, redSec: 120 }, contest: true },
];

const DEFAULT_PRESET_ID = "speech";

/** A speaker may finish up to this long under the minimum or over the maximum and still qualify. */
const GRACE_SEC = 30;

function findPreset(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}

function isContest(presetId: string | null): boolean {
  return presetId !== null && findPreset(presetId)?.contest === true;
}

type TimerStatus = "idle" | "running" | "paused";

interface HistoryEntry {
  speaker: string;
  label: string;
  /** The timing the speech was measured against, so a report can say how far under or over it was. */
  thresholds: Thresholds;
  durationMs: number;
  finishedAt: number;
  qualified: boolean;
  /** Timed with a contest preset, where not qualifying means disqualified. */
  contest: boolean;
  /** The second timer's independent time for the same speech, if a second timer ran. */
  secondTimerMs: number | null;
}

/** The second timer's stopwatch: started and stopped by its own taps, never driving the light. */
interface Stopwatch {
  status: TimerStatus;
  startedAt: number | null;
  accumulatedMs: number;
}

/** A speaker waiting their turn, with the timing to load when they're up. */
interface AgendaItem {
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
  /** Epoch ms when the current running stretch began; null unless running. */
  startedAt: number | null;
  /** Time banked from earlier running stretches (before the last pause). */
  accumulatedMs: number;
  /** A light the timekeeper set by hand; overrides the automatic one while set. */
  manualLight: Light | null;
  speaker: string;
  history: HistoryEntry[];
  /** Upcoming speakers in order; each Stop & reset loads the first. */
  agenda: AgendaItem[];
  secondTimer: Stopwatch;
}

export const HISTORY_LIMIT = 50;
export const AGENDA_LIMIT = 40;

const speakerSchema = z.string().trim().max(80);

/** A timing given as a preset, or as a label with custom thresholds. */
const timingSchema = z.union([
  z.object({ presetId: z.string() }),
  z.object({ label: z.string().trim().min(1).max(60), thresholds: thresholdsSchema }),
]);
type TimingInput = z.infer<typeof timingSchema>;

const agendaItemSchema = z.object({ speaker: speakerSchema, timing: timingSchema });

export const commandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("start") }),
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("reset") }),
  z.object({ type: z.literal("set-preset"), presetId: z.string() }),
  z.object({
    type: z.literal("set-thresholds"),
    label: z.string().trim().min(1).max(60),
    thresholds: thresholdsSchema,
  }),
  z.object({ type: z.literal("set-light"), light: z.enum(LIGHTS).nullable() }),
  z.object({ type: z.literal("set-speaker"), speaker: speakerSchema }),
  z.object({ type: z.literal("set-agenda"), items: z.array(agendaItemSchema).max(AGENDA_LIMIT) }),
  z.object({ type: z.literal("load-slot"), index: z.number().int().min(0) }),
  z.object({
    type: z.literal("edit-history"),
    finishedAt: z.number(),
    speaker: speakerSchema,
    timing: timingSchema.optional(),
  }),
  z.object({ type: z.literal("delete-history"), finishedAt: z.number() }),
  z.object({ type: z.literal("second-start") }),
  z.object({ type: z.literal("second-stop") }),
  z.object({ type: z.literal("second-clear") }),
]);
export type Command = z.infer<typeof commandSchema>;

export class CommandError extends Error {}

/** The only commands a second timer's link may send: its own stopwatch. */
export function isSecondTimerCommand(command: Command): boolean {
  return command.type === "second-start" || command.type === "second-stop" || command.type === "second-clear";
}

const IDLE_STOPWATCH: Stopwatch = { status: "idle", startedAt: null, accumulatedMs: 0 };

function resolveTiming(timing: TimingInput): Pick<AgendaItem, "presetId" | "label" | "thresholds"> {
  if ("presetId" in timing) {
    const preset = findPreset(timing.presetId);
    if (!preset) throw new CommandError(`Unknown preset: ${timing.presetId}`);
    return { presetId: preset.id, label: preset.label, thresholds: { ...preset.thresholds } };
  }
  return { presetId: null, label: timing.label, thresholds: { ...timing.thresholds } };
}

/** Moves an agenda item into the current slot: its speaker and timing. */
function loadItem(item: AgendaItem): Pick<RoomState, "speaker" | "presetId" | "label" | "thresholds"> {
  return { speaker: item.speaker, presetId: item.presetId, label: item.label, thresholds: { ...item.thresholds } };
}

function findHistory(state: RoomState, finishedAt: number): number {
  const index = state.history.findIndex((h) => h.finishedAt === finishedAt);
  if (index === -1) throw new CommandError("That speech is no longer in the log");
  return index;
}

export function elapsedMs(state: Stopwatch, now: number): number {
  if (state.status === "running" && state.startedAt !== null) {
    return state.accumulatedMs + Math.max(0, now - state.startedAt);
  }
  return state.accumulatedMs;
}

export function lightFor(thresholds: Thresholds, elapsed: number): Light {
  const sec = elapsed / 1000;
  if (sec >= thresholds.redSec) return "red";
  if (sec >= thresholds.amberSec) return "amber";
  if (sec >= thresholds.greenSec) return "green";
  return "off";
}

export function qualifies(thresholds: Thresholds, elapsed: number): boolean {
  const sec = elapsed / 1000;
  return sec >= thresholds.greenSec - GRACE_SEC && sec <= thresholds.redSec + GRACE_SEC;
}

export function createRoomState(code: string, now: number, presetId = DEFAULT_PRESET_ID): RoomState {
  const preset = findPreset(presetId);
  if (!preset) throw new CommandError(`Unknown preset: ${presetId}`);
  return {
    code,
    createdAt: now,
    updatedAt: now,
    presetId: preset.id,
    label: preset.label,
    thresholds: { ...preset.thresholds },
    status: "idle",
    startedAt: null,
    accumulatedMs: 0,
    manualLight: null,
    speaker: "",
    history: [],
    agenda: [],
    secondTimer: IDLE_STOPWATCH,
  };
}

/** Applies a timekeeper command and returns the new state. Never mutates `state`. */
export function applyCommand(state: RoomState, command: Command, now: number): RoomState {
  const next: RoomState = { ...state, updatedAt: now };
  switch (command.type) {
    case "start":
      if (state.status === "running") return state;
      return { ...next, status: "running", startedAt: now };
    case "pause":
      if (state.status !== "running") return state;
      return { ...next, status: "paused", startedAt: null, accumulatedMs: elapsedMs(state, now) };
    case "reset": {
      const elapsed = elapsedMs(state, now);
      const history =
        elapsed > 0
          ? [
              {
                speaker: state.speaker,
                label: state.label,
                thresholds: { ...state.thresholds },
                durationMs: elapsed,
                finishedAt: now,
                qualified: qualifies(state.thresholds, elapsed),
                contest: isContest(state.presetId),
                // Whatever the second timer shows when the timekeeper stops, running or not.
                secondTimerMs: state.secondTimer.status === "idle" ? null : elapsedMs(state.secondTimer, now),
              },
              ...state.history,
            ].slice(0, HISTORY_LIMIT)
          : state.history;
      const [upNext, ...agenda] = state.agenda;
      return {
        ...next,
        status: "idle",
        startedAt: null,
        accumulatedMs: 0,
        manualLight: null,
        speaker: "",
        history,
        secondTimer: IDLE_STOPWATCH,
        // The next speaker on the agenda, if any, is loaded ready to start.
        ...(upNext ? { ...loadItem(upNext), agenda } : {}),
      };
    }
    case "set-preset": {
      const preset = findPreset(command.presetId);
      if (!preset) throw new CommandError(`Unknown preset: ${command.presetId}`);
      return { ...next, presetId: preset.id, label: preset.label, thresholds: { ...preset.thresholds } };
    }
    case "set-thresholds":
      return { ...next, presetId: null, label: command.label, thresholds: command.thresholds };
    case "set-light":
      return { ...next, manualLight: command.light };
    case "set-speaker":
      return { ...next, speaker: command.speaker };
    case "set-agenda":
      return {
        ...next,
        agenda: command.items.map((item) => ({ speaker: item.speaker, ...resolveTiming(item.timing) })),
      };
    case "load-slot": {
      // Changing the speaker or timing mid-speech would change the light under them.
      if (state.status !== "idle") throw new CommandError("Stop the current speech before loading another speaker");
      const item = state.agenda[command.index];
      if (!item) throw new CommandError("That speaker is no longer on the agenda");
      return {
        ...next,
        ...loadItem(item),
        agenda: state.agenda.filter((_, i) => i !== command.index),
      };
    }
    case "edit-history": {
      const index = findHistory(state, command.finishedAt);
      const entry = state.history[index];
      const timing = command.timing ? resolveTiming(command.timing) : null;
      const edited: HistoryEntry = {
        ...entry,
        speaker: command.speaker,
        ...(timing
          ? {
              label: timing.label,
              thresholds: timing.thresholds,
              qualified: qualifies(timing.thresholds, entry.durationMs),
              contest: isContest(timing.presetId),
            }
          : {}),
      };
      return { ...next, history: state.history.map((h, i) => (i === index ? edited : h)) };
    }
    case "delete-history": {
      const index = findHistory(state, command.finishedAt);
      return { ...next, history: state.history.filter((_, i) => i !== index) };
    }
    case "second-start":
      if (state.secondTimer.status === "running") return state;
      return { ...next, secondTimer: { ...state.secondTimer, status: "running", startedAt: now } };
    case "second-stop":
      if (state.secondTimer.status !== "running") return state;
      return {
        ...next,
        secondTimer: { status: "paused", startedAt: null, accumulatedMs: elapsedMs(state.secondTimer, now) },
      };
    case "second-clear":
      if (state.secondTimer.status === "idle") return state;
      return { ...next, secondTimer: IDLE_STOPWATCH };
  }
}
