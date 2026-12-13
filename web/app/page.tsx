"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { Footer } from "@/components/Footer";
import { ApiError, createRoom } from "@/lib/api";
import { normaliseRoomCode, rememberToken } from "@/lib/controlTokens";
import { LIGHT_COLOURS } from "@/lib/timer";

const CARD =
  "space-y-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900";

const STEPS = [
  { title: "Start a room", text: "The timekeeper starts a room and gets a 5-character code. Nothing to install." },
  { title: "Share the code", text: "Open the code or link on the speaker's screen, a projector or in an online meeting." },
  {
    title: "Run the clock",
    text: "Pick the timing and press start. Every screen changes colour together, and the colour's name is written on the light.",
  },
] as const;

const FEATURES = [
  {
    title: "For club meetings",
    items: [
      "Timings for Table Topics, evaluations, the Ice Breaker and 5 to 7 minute speeches, or set your own.",
      "A speaker queue from the agenda, so the next speaker is ready when one finishes.",
      "A timer's log that shows who was under or over, with a report you can copy for the meeting.",
      "A clean full-screen light for the projector. It says Green, Amber or Red in words, for anyone who can't tell the colours apart.",
    ],
  },
  {
    title: "For speech contests",
    items: [
      "Contest timings with the qualifying limits shown to the timer.",
      "A second timer's link, so two timers run their own stopwatches. If they disagree, the log flags it for the chief judge.",
      "An over time warning 30 seconds after red.",
      "A room survives a refresh or a dropped connection, and the clock keeps running.",
    ],
  },
] as const;

export default function Home() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  // Buttons stay disabled until React has hydrated, so an early tap isn't silently lost.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  const onCreate = async () => {
    setCreating(true);
    setCreateError(null);
    try {
      const { room, controlToken } = await createRoom();
      rememberToken(room.code, controlToken);
      router.push(`/room/${room.code}/control`);
    } catch (error) {
      // 429 (this network started too many rooms) and 503 (the server is full) explain themselves.
      const limited = error instanceof ApiError && (error.status === 429 || error.status === 503);
      setCreateError(limited ? error.message : "Couldn't create a room. Check your connection and try again.");
      setCreating(false);
    }
  };

  const onJoin = (event: FormEvent) => {
    event.preventDefault();
    const code = normaliseRoomCode(joinCode);
    if (!code) {
      setJoinError("Room codes are 5 letters and numbers, like K7QXM.");
      return;
    }
    router.push(`/room/${code}`);
  };

  return (
    <div className="flex min-h-screen flex-col">
      <main className="mx-auto w-full max-w-3xl space-y-10 px-6 pb-12 pt-8 sm:pt-14">
        <header className="space-y-3">
          <div className="flex gap-2" aria-hidden>
            {(["green", "amber", "red"] as const).map((light) => (
              <span key={light} className="h-4 w-4 rounded-full" style={{ backgroundColor: LIGHT_COLOURS[light] }} />
            ))}
          </div>
          <h1 className="text-4xl font-bold tracking-tight text-brand-primary dark:text-sky-300">Peachy Timer</h1>
          <p className="text-lg text-gray-700 dark:text-gray-300">
            A live green, amber and red timing light for Toastmasters meetings and contests. The timekeeper runs the
            clock on one device; the speaker and the room watch the light on any other.
          </p>
          <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Free. No sign-up, no install. Works in the room, online or hybrid.
          </p>
        </header>

        <div className="grid gap-4 sm:grid-cols-2">
          <section className={CARD}>
            <h2 className="text-lg font-semibold">I&apos;m the timekeeper</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Start a room, then share its code or link with the speaker&apos;s screen.
            </p>
            <button
              type="button"
              onClick={onCreate}
              disabled={!ready || creating}
              className="w-full rounded-lg bg-brand-primary px-4 py-3 font-semibold text-white hover:bg-[#00324e] disabled:opacity-60"
            >
              {creating ? "Creating…" : "Start a timing room"}
            </button>
            {createError && (
              <p role="alert" className="text-sm text-red-600">
                {createError}
              </p>
            )}
          </section>

          <form onSubmit={onJoin} className={CARD}>
            <h2 className="text-lg font-semibold">Join with a room code</h2>
            <label htmlFor="room-code" className="block text-sm text-gray-600 dark:text-gray-400">
              Room code
            </label>
            <div className="flex gap-2">
              <input
                id="room-code"
                value={joinCode}
                onChange={(e) => {
                  setJoinCode(e.target.value);
                  setJoinError(null);
                }}
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={8}
                placeholder="K7QXM"
                className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-transparent px-3 py-2 font-mono text-lg uppercase tracking-widest dark:border-gray-700"
              />
              <button
                type="submit"
                disabled={!ready}
                className="rounded-lg border border-brand-primary px-4 py-2 font-semibold text-brand-primary dark:border-sky-300 dark:text-sky-300"
              >
                Join
              </button>
            </div>
            {joinError && (
              <p role="alert" className="text-sm text-red-600">
                {joinError}
              </p>
            )}
          </form>
        </div>

        <section aria-labelledby="how-it-works" className="space-y-4">
          <h2 id="how-it-works" className="text-xl font-semibold">
            How it works
          </h2>
          <ol className="grid gap-4 sm:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-3 sm:block sm:space-y-2">
                <span
                  aria-hidden
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-primary text-sm font-bold text-white"
                >
                  {index + 1}
                </span>
                <div>
                  <h3 className="font-semibold">{step.title}</h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <div className="grid gap-8 sm:grid-cols-2">
          {FEATURES.map((group) => (
            <section key={group.title} className="space-y-3">
              <h2 className="text-xl font-semibold">{group.title}</h2>
              <ul className="list-disc space-y-2 pl-5 text-sm text-gray-700 dark:text-gray-300">
                {group.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <p className="text-sm text-gray-600 dark:text-gray-400">
          Running a contest? Try a room before the day. No accounts: a room, with any names typed into it, is removed
          12 hours after it was last used.
        </p>
      </main>
      <Footer />
    </div>
  );
}
