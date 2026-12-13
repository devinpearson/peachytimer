import type { Preset, Thresholds, TimingInput } from "@/lib/timer";

/** The select value for a timing that isn't one of the presets. */
export const OTHER_TIMING = "other";

interface Props {
  id: string;
  presets: Preset[];
  /** A non-preset timing to offer as well (the room's custom times, or a log entry's own timing). */
  other?: { label: string; thresholds: Thresholds } | null;
  value: string;
  onChange: (value: string) => void;
  "aria-label"?: string;
}

/** A timing picker: the presets, plus one other timing when there is one. */
export default function TimingSelect({ id, presets, other, value, onChange, ...rest }: Props) {
  return (
    <select
      id={id}
      aria-label={rest["aria-label"]}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2 dark:border-gray-700"
    >
      {other && <option value={OTHER_TIMING}>{other.label}</option>}
      <PresetOptions presets={presets} />
    </select>
  );
}

/** The presets as options, meeting roles and speech contests in separate groups so they aren't mixed up. */
export function PresetOptions({ presets }: { presets: Preset[] }) {
  const meeting = presets.filter((p) => !p.contest);
  const contests = presets.filter((p) => p.contest);
  const options = (list: Preset[]) =>
    list.map((p) => (
      <option key={p.id} value={p.id}>
        {p.label}
      </option>
    ));
  return (
    <>
      <optgroup label="Meeting roles">{options(meeting)}</optgroup>
      {contests.length > 0 && <optgroup label="Speech contests">{options(contests)}</optgroup>}
    </>
  );
}

/** The timing a TimingSelect value stands for. */
export function timingFromValue(value: string, other?: { label: string; thresholds: Thresholds } | null): TimingInput | null {
  if (value === OTHER_TIMING) return other ? { label: other.label, thresholds: other.thresholds } : null;
  return { presetId: value };
}
