"use client";

import Link from "next/link";
import { useState } from "react";
import { useDelayedFlag, useIdle, useRoom, useTick, useWakeLock } from "@/hooks/useRoom";
import {
  currentLight,
  elapsedMs,
  formatDuration,
  isOvertime,
  LIGHT_COLOURS,
  LIGHT_LABELS,
  LIGHT_TEXT_COLOURS,
} from "@/lib/timer";

/**
 * The speaker's view: the whole screen is the light. The clean view (`?view=clean`), for sharing
 * into Zoom or a second screen, shows the clock and no buttons at all.
 */
export default function RoomDisplay({ code, clean = false }: { code: string; clean?: boolean }) {
  const { room, status, serverNow } = useRoom(code);
  const [showClock, setShowClock] = useState(clean);
  // While a speech runs, the buttons fade out when nobody's touched the screen for a few seconds, so they
  // don't sit on a projected light. Between speeches they stay, so people can read the room code.
  const idle = useIdle(4000);
  const controlsHidden = idle && status === "live" && room?.status === "running";
  useTick(room?.status === "running");
  useWakeLock(status === "live");
  const connectionLost = useDelayedFlag(status === "reconnecting", 3000);

  if (status === "not-found") {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-950 p-6 text-center text-white">
        <h1 className="text-2xl font-semibold">Room {code} isn&apos;t running</h1>
        <p className="text-gray-400">It may have expired. Ask the timekeeper for a new code.</p>
        <Link href="/" className="underline">
          Back to Peachy Timer
        </Link>
      </main>
    );
  }

  const now = serverNow();
  const light = room ? currentLight(room, now) : "off";
  const elapsed = room ? elapsedMs(room, now) : 0;
  // A light the timekeeper set by hand is shown as set; only the automatic red flashes when over time.
  const overtime = room !== null && room.manualLight === null && isOvertime(room.thresholds, elapsed);
  const label = overtime ? "Over time" : LIGHT_LABELS[light];
  // Flash only while the clock runs: once the timekeeper pauses, the speaker has stopped.
  const flashing = overtime && room?.status === "running";

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  };

  return (
    <main
      data-testid="light"
      data-light={light}
      data-overtime={overtime}
      aria-label={`Timing light: ${label}`}
      className={`relative flex min-h-screen select-none flex-col items-center justify-center transition-colors duration-300 ${
        flashing ? "overtime-flash" : ""
      } ${controlsHidden || clean ? "cursor-none" : ""}`}
      style={{ backgroundColor: LIGHT_COLOURS[light], color: LIGHT_TEXT_COLOURS[light] }}
    >
      {!clean && (
        <div
          data-testid="display-controls"
          data-hidden={controlsHidden}
          className={`transition-opacity duration-500 ${controlsHidden ? "pointer-events-none opacity-0" : "opacity-100"}`}
        >
          <div className="absolute left-4 top-4 flex items-center gap-3 rounded-full bg-black/30 px-3 py-1 text-sm text-white/90">
            <span className="font-mono tracking-widest">{code}</span>
            {status !== "live" && <span>{status === "connecting" ? "Connecting…" : "Reconnecting…"}</span>}
          </div>
          <div className="absolute right-4 top-4 flex gap-2">
            <button
              type="button"
              onClick={() => setShowClock((s) => !s)}
              className="rounded-full bg-black/30 px-3 py-1 text-sm text-white/90 hover:bg-black/50"
            >
              {showClock ? "Hide clock" : "Show clock"}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="rounded-full bg-black/30 px-3 py-1 text-sm text-white/90 hover:bg-black/50"
            >
              Full screen
            </button>
          </div>
        </div>
      )}

      {room && (
        <div className="text-center">
          {/* The colour's name, so the light doesn't depend on telling colours apart. */}
          {light !== "off" && (
            <p data-testid="light-name" className="text-[12vw] font-black uppercase leading-none tracking-wide opacity-90">
              {label}
            </p>
          )}
          {showClock && (
            <p data-testid="display-clock" className="mt-4 font-mono text-[14vw] font-bold leading-none tabular-nums opacity-90">
              {formatDuration(elapsed)}
            </p>
          )}
          {room.speaker && <p className="mt-4 text-3xl font-medium opacity-90">{room.speaker}</p>}
          {room.status === "idle" && !showClock && light === "off" && (
            <p className="text-xl opacity-60">Waiting for the timekeeper · {room.label}</p>
          )}
        </div>
      )}

      {connectionLost && (
        <div role="alert" className="absolute inset-x-0 bottom-0 bg-black/80 px-4 py-3 text-center text-lg font-semibold text-white">
          Connection lost: this light may be out of date. Reconnecting…
        </div>
      )}
    </main>
  );
}
