import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { StoredRoom } from "../domain/roomStore";
import type { RoomState } from "../domain/timer";
import { logger } from "../utils/config";

const FILE_VERSION = 1;

/**
 * Enough of a saved room to trust it. Fields added since a file was written get their defaults
 * in `upgrade`, so an older file still loads after a deploy.
 */
const savedRoomSchema = z.object({
  controlToken: z.string().min(1),
  secondTimerToken: z.string().min(1).optional(),
  state: z
    .object({
      code: z.string().min(1),
      updatedAt: z.number(),
      status: z.enum(["idle", "running", "paused"]),
      history: z.array(z.object({ durationMs: z.number(), finishedAt: z.number() }).passthrough()),
    })
    .passthrough(),
});

const savedFileSchema = z.object({ version: z.literal(FILE_VERSION), rooms: z.array(savedRoomSchema) });

type SavedRoom = z.infer<typeof savedRoomSchema>;

function upgrade(saved: SavedRoom): StoredRoom {
  const state = saved.state as unknown as Partial<RoomState> & Pick<RoomState, "code" | "history">;
  return {
    controlToken: saved.controlToken,
    secondTimerToken: saved.secondTimerToken ?? randomBytes(24).toString("base64url"),
    state: {
      ...state,
      agenda: state.agenda ?? [],
      secondTimer: state.secondTimer ?? { status: "idle", startedAt: null, accumulatedMs: 0 },
      history: state.history.map((h) => ({ ...h, contest: h.contest ?? false, secondTimerMs: h.secondTimerMs ?? null })),
    } as RoomState,
  };
}

/**
 * Keeps rooms in a JSON file so a restart or deploy doesn't end every meeting. Saves are
 * coalesced: a burst of commands writes the file once, `delayMs` after the first.
 */
export class RoomFile {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private writing: Promise<void> = Promise.resolve();

  constructor(
    private readonly file: string,
    private readonly delayMs = 500,
  ) {}

  /** The saved rooms, or none if there's no file yet. A file that can't be read is set aside. */
  async load(): Promise<StoredRoom[]> {
    let text: string;
    try {
      text = await readFile(this.file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    const parsed = savedFileSchema.safeParse(safeJson(text));
    if (!parsed.success) {
      const aside = `${this.file}.unreadable-${Date.now()}`;
      await rename(this.file, aside);
      logger.error("Saved rooms couldn't be read; starting without them", { file: aside });
      return [];
    }
    return parsed.data.rooms.map(upgrade);
  }

  /** Saves `rooms()` soon, once for any number of calls before then. */
  schedule(rooms: () => StoredRoom[]): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.write(rooms());
    }, this.delayMs);
    this.timer.unref();
  }

  /** Saves now, cancelling a scheduled save (for shutdown). */
  async flush(rooms: StoredRoom[]): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    await this.write(rooms);
  }

  private write(rooms: StoredRoom[]): Promise<void> {
    // One write at a time, each to a temporary file renamed into place, so a crash mid-write
    // leaves the last good file rather than half of one.
    const body = JSON.stringify({ version: FILE_VERSION, savedAt: Date.now(), rooms });
    this.writing = this.writing.then(async () => {
      try {
        await mkdir(path.dirname(this.file), { recursive: true });
        const tmp = `${this.file}.tmp`;
        // The file holds control tokens: readable by this user only.
        await writeFile(tmp, body, { mode: 0o600 });
        await rename(tmp, this.file);
      } catch (error) {
        logger.error("Couldn't save rooms", { error, file: this.file });
      }
    });
    return this.writing;
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
