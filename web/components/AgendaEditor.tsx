"use client";

import { type FormEvent, useState } from "react";
import type { Command } from "@/lib/api";
import { type Preset, type RoomState, type TimingInput, timingOf } from "@/lib/timer";
import TimingSelect, { OTHER_TIMING, timingFromValue } from "./TimingSelect";

interface Props {
  room: RoomState;
  presets: Preset[];
  run: (command: Command) => void;
}

/**
 * The speakers still to come. Each Stop & reset loads the first one's name and timing, so
 * the timekeeper sets the meeting up once instead of retyping between speakers.
 */
export default function AgendaEditor({ room, presets, run }: Props) {
  const [speaker, setSpeaker] = useState("");
  // The room's custom times, when it has them, can be picked for agenda items too.
  const custom = room.presetId === null ? { label: room.label, thresholds: room.thresholds } : null;
  const [timing, setTiming] = useState(room.presetId ?? OTHER_TIMING);
  // If the room's custom times were picked and it has since switched to a preset, fall back to the first preset.
  const selected = timing === OTHER_TIMING && !custom ? (presets[0]?.id ?? "") : timing;
  const idle = room.status === "idle";

  const items = room.agenda.map((a) => ({ speaker: a.speaker, timing: timingOf(a) }));
  const save = (next: { speaker: string; timing: TimingInput }[]) => run({ type: "set-agenda", items: next });

  const add = (event: FormEvent) => {
    event.preventDefault();
    const name = speaker.trim();
    const chosen = selected ? timingFromValue(selected, custom) : null;
    if (!name || !chosen) return;
    save([...items, { speaker: name, timing: chosen }]);
    setSpeaker("");
  };

  const moveUp = (index: number) => {
    const next = [...items];
    [next[index - 1], next[index]] = [next[index], next[index - 1]];
    save(next);
  };

  return (
    <section className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
      <div>
        <h2 className="font-semibold">Up next</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Add the speakers in order. After each Stop &amp; reset, the next one&apos;s name and timing load
          automatically.
        </p>
      </div>

      {room.agenda.length > 0 && (
        <ol data-testid="agenda" className="divide-y divide-gray-200 dark:divide-gray-800">
          {room.agenda.map((item, i) => (
            <li key={`${i}-${item.speaker}`} className="flex flex-wrap items-center gap-2 py-2">
              <span className="w-6 text-sm text-gray-500">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{item.speaker}</span>
                <span className="text-sm text-gray-500"> · {item.label}</span>
              </span>
              <button
                type="button"
                onClick={() => run({ type: "load-slot", index: i })}
                disabled={!idle}
                title={idle ? undefined : "Stop the current speech first"}
                aria-label={`Load ${item.speaker} now`}
                className="rounded border border-gray-300 px-2 py-1 text-sm disabled:opacity-40 dark:border-gray-700"
              >
                Load now
              </button>
              <button
                type="button"
                onClick={() => moveUp(i)}
                disabled={i === 0}
                aria-label={`Move ${item.speaker} up`}
                className="rounded border border-gray-300 px-2 py-1 text-sm disabled:opacity-40 dark:border-gray-700"
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => save(items.filter((_, j) => j !== i))}
                aria-label={`Remove ${item.speaker}`}
                className="rounded border border-gray-300 px-2 py-1 text-sm dark:border-gray-700"
              >
                Remove
              </button>
            </li>
          ))}
        </ol>
      )}

      <form onSubmit={add} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input
          aria-label="Next speaker's name"
          value={speaker}
          maxLength={80}
          placeholder="Speaker's name"
          onChange={(e) => setSpeaker(e.target.value)}
          className="rounded-lg border border-gray-300 bg-transparent px-3 py-2 dark:border-gray-700"
        />
        <TimingSelect
          id="agenda-timing"
          aria-label="Next speaker's timing"
          presets={presets}
          other={custom}
          value={selected}
          onChange={setTiming}
        />
        <button
          type="submit"
          disabled={!speaker.trim()}
          className="rounded-lg border border-brand-primary px-4 py-2 font-semibold text-brand-primary disabled:opacity-50 dark:border-sky-300 dark:text-sky-300"
        >
          Add
        </button>
      </form>
    </section>
  );
}
