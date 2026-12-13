import { describe, expect, it } from "@jest/globals";
import {
  AGENDA_LIMIT,
  CommandError,
  HISTORY_LIMIT,
  PRESETS,
  applyCommand,
  commandSchema,
  createRoomState,
  elapsedMs,
  lightFor,
  qualifies,
  thresholdsSchema,
} from "./timer";

const T = { greenSec: 300, amberSec: 360, redSec: 420 };
const sec = (s: number) => s * 1000;

describe("lightFor", () => {
  it.each([
    [0, "off"],
    [299.9, "off"],
    [300, "green"],
    [359, "green"],
    [360, "amber"],
    [419, "amber"],
    [420, "red"],
    [900, "red"],
  ])("at %ss shows %s", (s, light) => {
    expect(lightFor(T, sec(s))).toBe(light);
  });
});

describe("qualifies", () => {
  it.each([
    [269, false],
    [270, true],
    [450, true],
    [451, false],
  ])("a %ss speech qualifies: %s", (s, ok) => {
    expect(qualifies(T, sec(s))).toBe(ok);
  });
});

describe("thresholdsSchema", () => {
  it("rejects thresholds out of order", () => {
    expect(thresholdsSchema.safeParse({ greenSec: 60, amberSec: 30, redSec: 90 }).success).toBe(false);
  });
  it("accepts equal thresholds", () => {
    expect(thresholdsSchema.safeParse({ greenSec: 60, amberSec: 60, redSec: 60 }).success).toBe(true);
  });
});

describe("presets", () => {
  it("are all valid and uniquely named", () => {
    for (const p of PRESETS) expect(thresholdsSchema.safeParse(p.thresholds).success).toBe(true);
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
  });
});

describe("applyCommand", () => {
  const fresh = () => createRoomState("ABCDE", 0);

  it("creates rooms from a preset and rejects unknown ones", () => {
    expect(createRoomState("X", 0, "table-topics").thresholds.redSec).toBe(120);
    expect(() => createRoomState("X", 0, "nope")).toThrow(CommandError);
  });

  it("accumulates time across pause and resume", () => {
    let s = applyCommand(fresh(), { type: "start" }, 1_000);
    expect(s.status).toBe("running");
    expect(elapsedMs(s, 4_000)).toBe(3_000);
    s = applyCommand(s, { type: "pause" }, 4_000);
    expect(s.status).toBe("paused");
    expect(elapsedMs(s, 99_000)).toBe(3_000);
    s = applyCommand(s, { type: "start" }, 10_000);
    expect(elapsedMs(s, 12_000)).toBe(5_000);
  });

  it("ignores start while running and pause while not running", () => {
    const running = applyCommand(fresh(), { type: "start" }, 1_000);
    expect(applyCommand(running, { type: "start" }, 2_000)).toBe(running);
    const idle = fresh();
    expect(applyCommand(idle, { type: "pause" }, 2_000)).toBe(idle);
  });

  it("records the speech in history on reset and clears the timer", () => {
    let s = applyCommand(fresh(), { type: "set-speaker", speaker: "Ted" }, 0);
    s = applyCommand(s, { type: "set-light", light: "red" }, 0);
    s = applyCommand(s, { type: "start" }, 0);
    s = applyCommand(s, { type: "reset" }, sec(330));
    expect(s).toMatchObject({ status: "idle", accumulatedMs: 0, manualLight: null, speaker: "" });
    expect(s.history[0]).toMatchObject({
      speaker: "Ted",
      durationMs: sec(330),
      qualified: true,
      thresholds: { greenSec: 300, amberSec: 360, redSec: 420 },
    });
  });

  it("doesn't record a reset of an unstarted timer", () => {
    expect(applyCommand(fresh(), { type: "reset" }, 5_000).history).toHaveLength(0);
  });

  it("caps history", () => {
    let s = fresh();
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
      s = applyCommand(s, { type: "start" }, i * 10);
      s = applyCommand(s, { type: "reset" }, i * 10 + 5);
    }
    expect(s.history).toHaveLength(HISTORY_LIMIT);
  });

  it("switches presets and custom thresholds", () => {
    let s = applyCommand(fresh(), { type: "set-preset", presetId: "evaluation" }, 0);
    expect(s).toMatchObject({ presetId: "evaluation", thresholds: { redSec: 180 } });
    s = applyCommand(s, { type: "set-thresholds", label: "Custom", thresholds: { greenSec: 1, amberSec: 2, redSec: 3 } }, 0);
    expect(s).toMatchObject({ presetId: null, label: "Custom", thresholds: { redSec: 3 } });
    expect(() => applyCommand(s, { type: "set-preset", presetId: "nope" }, 0)).toThrow(CommandError);
  });

  it("does not mutate the previous state", () => {
    const s = fresh();
    applyCommand(s, { type: "set-speaker", speaker: "Ann" }, 5);
    expect(s.speaker).toBe("");
  });
});

describe("commandSchema", () => {
  it("rejects unknown commands and lights", () => {
    expect(commandSchema.safeParse({ type: "explode" }).success).toBe(false);
    expect(commandSchema.safeParse({ type: "set-light", light: "blue" }).success).toBe(false);
    expect(commandSchema.safeParse({ type: "set-light", light: null }).success).toBe(true);
  });
});

describe("agenda", () => {
  const agenda = (s: ReturnType<typeof createRoomState>) =>
    applyCommand(
      s,
      {
        type: "set-agenda",
        items: [
          { speaker: "Ann", timing: { presetId: "table-topics" } },
          { speaker: "Ben", timing: { label: "Toast", thresholds: { greenSec: 60, amberSec: 75, redSec: 90 } } },
        ],
      },
      0,
    );

  it("stores the queue with each item's timing resolved", () => {
    const s = agenda(createRoomState("ABCDE", 0));
    expect(s.agenda).toEqual([
      { speaker: "Ann", presetId: "table-topics", label: "Table Topics (1–2 min)", thresholds: { greenSec: 60, amberSec: 90, redSec: 120 } },
      { speaker: "Ben", presetId: null, label: "Toast", thresholds: { greenSec: 60, amberSec: 75, redSec: 90 } },
    ]);
    expect(() =>
      applyCommand(s, { type: "set-agenda", items: [{ speaker: "X", timing: { presetId: "nope" } }] }, 0),
    ).toThrow(CommandError);
  });

  it("loads the next speaker and timing on each Stop & reset", () => {
    let s = agenda(createRoomState("ABCDE", 0));
    s = applyCommand(s, { type: "start" }, 0);
    s = applyCommand(s, { type: "reset" }, sec(10));
    expect(s).toMatchObject({ speaker: "Ann", presetId: "table-topics", status: "idle" });
    expect(s.agenda.map((a) => a.speaker)).toEqual(["Ben"]);

    s = applyCommand(s, { type: "start" }, sec(20));
    s = applyCommand(s, { type: "reset" }, sec(100));
    expect(s.history[0]).toMatchObject({ speaker: "Ann", label: "Table Topics (1–2 min)", qualified: true });
    expect(s).toMatchObject({ speaker: "Ben", presetId: null, label: "Toast", thresholds: { redSec: 90 } });
    expect(s.agenda).toEqual([]);

    // With the agenda empty, reset clears the speaker and keeps the timing, as before.
    s = applyCommand(s, { type: "start" }, sec(200));
    s = applyCommand(s, { type: "reset" }, sec(260));
    expect(s).toMatchObject({ speaker: "", label: "Toast" });
  });

  it("loads any agenda slot, but only between speeches", () => {
    let s = agenda(createRoomState("ABCDE", 0));
    s = applyCommand(s, { type: "load-slot", index: 1 }, 0);
    expect(s).toMatchObject({ speaker: "Ben", label: "Toast" });
    expect(s.agenda.map((a) => a.speaker)).toEqual(["Ann"]);
    expect(() => applyCommand(s, { type: "load-slot", index: 5 }, 0)).toThrow(CommandError);

    const running = applyCommand(s, { type: "start" }, 0);
    expect(() => applyCommand(running, { type: "load-slot", index: 0 }, 0)).toThrow(/Stop the current speech/);
  });

  it("limits the agenda's length", () => {
    const items = Array.from({ length: AGENDA_LIMIT + 1 }, () => ({ speaker: "A", timing: { presetId: "speech" } }));
    expect(commandSchema.safeParse({ type: "set-agenda", items }).success).toBe(false);
  });
});

describe("editing the speech log", () => {
  const logged = () => {
    let s = applyCommand(createRoomState("ABCDE", 0), { type: "set-speaker", speaker: "Tde" }, 0);
    s = applyCommand(s, { type: "start" }, 0);
    return applyCommand(s, { type: "reset" }, sec(150)); // 2:30 against 5–7 minutes: doesn't qualify
  };

  it("corrects the speaker's name", () => {
    const s = logged();
    const edited = applyCommand(s, { type: "edit-history", finishedAt: sec(150), speaker: "Ted" }, sec(200));
    expect(edited.history[0]).toMatchObject({ speaker: "Ted", label: "Prepared speech (5–7 min)", qualified: false });
  });

  it("re-judges the speech when its timing is corrected", () => {
    const s = logged();
    const edited = applyCommand(
      s,
      { type: "edit-history", finishedAt: sec(150), speaker: "Ted", timing: { presetId: "evaluation" } },
      sec(200),
    );
    expect(edited.history[0]).toMatchObject({
      label: "Evaluation (2–3 min)",
      thresholds: { greenSec: 120, amberSec: 150, redSec: 180 },
      qualified: true,
      durationMs: sec(150),
    });
  });

  it("deletes an entry, and refuses entries that aren't there", () => {
    const s = logged();
    expect(applyCommand(s, { type: "delete-history", finishedAt: sec(150) }, sec(200)).history).toEqual([]);
    expect(() => applyCommand(s, { type: "delete-history", finishedAt: 1 }, 0)).toThrow(CommandError);
    expect(() => applyCommand(s, { type: "edit-history", finishedAt: 1, speaker: "X" }, 0)).toThrow(CommandError);
  });
});

describe("second timer", () => {
  const fresh = () => createRoomState("ABCDE", 0);

  it("runs its own stopwatch without touching the light's clock", () => {
    let s = applyCommand(fresh(), { type: "second-start" }, sec(1));
    expect(s.status).toBe("idle");
    expect(applyCommand(s, { type: "second-start" }, sec(2))).toBe(s);
    s = applyCommand(s, { type: "second-stop" }, sec(11));
    expect(s.secondTimer).toEqual({ status: "paused", startedAt: null, accumulatedMs: sec(10) });
    expect(applyCommand(s, { type: "second-stop" }, sec(12))).toBe(s);
    s = applyCommand(s, { type: "second-clear" }, sec(12));
    expect(s.secondTimer.status).toBe("idle");
    expect(applyCommand(s, { type: "second-clear" }, sec(13))).toBe(s);
  });

  it("records the second timer's time with the speech and clears it", () => {
    let s = applyCommand(fresh(), { type: "start" }, 0);
    s = applyCommand(s, { type: "second-start" }, sec(1));
    s = applyCommand(s, { type: "second-stop" }, sec(330));
    s = applyCommand(s, { type: "reset" }, sec(331));
    expect(s.history[0]).toMatchObject({ durationMs: sec(331), secondTimerMs: sec(329) });
    expect(s.secondTimer.status).toBe("idle");

    // Still running when the timekeeper stops: its time at that moment.
    s = applyCommand(s, { type: "start" }, sec(400));
    s = applyCommand(s, { type: "second-start" }, sec(400));
    s = applyCommand(s, { type: "reset" }, sec(460));
    expect(s.history[0].secondTimerMs).toBe(sec(60));

    // No second timer: null.
    s = applyCommand(s, { type: "start" }, sec(500));
    s = applyCommand(s, { type: "reset" }, sec(510));
    expect(s.history[0].secondTimerMs).toBeNull();
  });
});

describe("contest timings", () => {
  const fresh = () => createRoomState("ABCDE", 0);

  it("offers each contest with the rules' timings", () => {
    const contests = PRESETS.filter((p) => p.contest).map((p) => [p.id, p.thresholds.greenSec, p.thresholds.redSec]);
    expect(contests).toEqual([
      ["contest-international", 300, 420],
      ["contest-humorous", 300, 420],
      ["contest-evaluation", 120, 180],
      ["contest-table-topics", 60, 120],
    ]);
  });

  it("marks speeches timed with a contest preset, including after a timing correction", () => {
    let s = applyCommand(fresh(), { type: "set-preset", presetId: "contest-international" }, 0);
    s = applyCommand(s, { type: "start" }, 0);
    s = applyCommand(s, { type: "reset" }, sec(455)); // 7:35: past 7:30, disqualified
    expect(s.history[0]).toMatchObject({ contest: true, qualified: false });

    s = applyCommand(s, { type: "edit-history", finishedAt: sec(455), speaker: "", timing: { presetId: "long-speech" } }, sec(500));
    // 7:35 against 8–10 minutes is within the grace (from 7:30), so it now qualifies.
    expect(s.history[0]).toMatchObject({ contest: false, qualified: true });
  });
});
