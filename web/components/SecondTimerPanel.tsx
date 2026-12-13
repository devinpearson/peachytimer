"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useDelayedFlag, useRoom, useTick, useWakeLock } from "@/hooks/useRoom";
import { type Command, getPresets, sendCommand } from "@/lib/api";
import { recallSecondTimerToken, rememberSecondTimerToken, tokenFromHash } from "@/lib/controlTokens";
import { disqualificationLimits, elapsedMs, formatDuration, type Preset } from "@/lib/timer";

/**
 * A contest's second timer: their own stopwatch on their own device. It never drives the light,
 * and the timekeeper's clock isn't shown, so the two times are independent. Each Stop & reset
 * by the timekeeper records this stopwatch's time with the speech and clears it.
 */
export default function SecondTimerPanel({ code }: { code: string }) {
  const { room, status, serverNow, applySnapshot } = useRoom(code);
  const [token, setToken] = useState<string | null>(null);
  const [tokenChecked, setTokenChecked] = useState(false);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [error, setError] = useState<string | null>(null);
  useTick(room?.secondTimer.status === "running");
  useWakeLock(status === "live");
  const connectionLost = useDelayedFlag(status === "reconnecting", 2000);

  useEffect(() => {
    const fromHash = tokenFromHash(window.location.hash);
    if (fromHash) {
      rememberSecondTimerToken(code, fromHash);
      window.history.replaceState(null, "", window.location.pathname);
    }
    setToken(fromHash ?? recallSecondTimerToken(code));
    setTokenChecked(true);
    getPresets()
      .then((r) => setPresets(r.presets))
      .catch(() => setPresets([]));
  }, [code]);

  const run = async (command: Command) => {
    if (!token) return;
    setError(null);
    try {
      applySnapshot(await sendCommand(code, token, command));
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work. Try again.");
    }
  };

  if (status === "not-found") {
    return (
      <Centered>
        <h1 className="text-2xl font-semibold">Room {code} isn&apos;t running</h1>
        <Link href="/" className="text-brand-primary underline dark:text-sky-300">
          Back to Peachy Timer
        </Link>
      </Centered>
    );
  }
  if (tokenChecked && !token) {
    return (
      <Centered>
        <h1 className="text-2xl font-semibold">This device isn&apos;t room {code}&apos;s second timer</h1>
        <p className="text-gray-600 dark:text-gray-400">Ask the timekeeper for the second timer&apos;s link.</p>
      </Centered>
    );
  }
  if (!room) return <Centered>Connecting to room {code}…</Centered>;

  const watch = room.secondTimer;
  const elapsed = elapsedMs(watch, serverNow());
  const contest = presets.find((p) => p.id === room.presetId)?.contest === true;

  return (
    <main className="mx-auto max-w-xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-xl font-semibold">
          Second timer · Room <span className="font-mono tracking-widest">{code}</span>
        </h1>
        <span className="text-sm text-gray-500">{status === "live" ? "Live" : "Reconnecting…"}</span>
      </header>

      {connectionLost && (
        <p
          role="alert"
          className="rounded-xl border-2 border-amber-500 bg-amber-50 p-3 font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200"
        >
          Connection lost. Reconnecting… Your taps may not be recorded until it&apos;s back.
        </p>
      )}

      <section className="space-y-1 text-center">
        <p className="text-lg font-medium">{room.speaker || "No speaker named"}</p>
        <p className="text-sm text-gray-600 dark:text-gray-400">{room.label}</p>
        {contest && (
          <p className="text-sm font-semibold">Contest: disqualified {disqualificationLimits(room.thresholds)}</p>
        )}
      </section>

      <p data-testid="second-clock" className="text-center font-mono text-7xl font-bold tabular-nums sm:text-8xl">
        {formatDuration(elapsed)}
      </p>

      <div className="grid grid-cols-2 gap-3">
        {watch.status === "running" ? (
          <button
            type="button"
            onClick={() => run({ type: "second-stop" })}
            className="col-span-2 rounded-xl bg-brand-secondary py-5 text-2xl font-semibold text-white"
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={() => run({ type: "second-start" })}
            className={`rounded-xl bg-brand-primary py-5 text-2xl font-semibold text-white ${
              watch.status === "idle" ? "col-span-2" : ""
            }`}
          >
            {watch.status === "idle" ? "Start" : "Resume"}
          </button>
        )}
        {watch.status === "paused" && (
          <button
            type="button"
            onClick={() => run({ type: "second-clear" })}
            className="rounded-xl border-2 border-gray-400 py-5 text-2xl font-semibold"
          >
            Clear
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      <p className="text-sm text-gray-600 dark:text-gray-400">
        Start when the speaker starts and stop when they finish. When the timekeeper stops the speech, your time is
        recorded next to theirs and your stopwatch clears for the next speaker. This page can&apos;t change the light.
      </p>
    </main>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      {children}
    </main>
  );
}
