import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { EventEmitter } from "node:events";
import { type Command, type RoomState, applyCommand, createRoomState } from "./timer";

/** No 0/O, 1/I/L, so a code read off a projector is hard to mistype. */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 5;

interface StoredRoom {
  state: RoomState;
  controlToken: string;
}

interface CreatedRoom {
  room: RoomState;
  controlToken: string;
}

type Clock = () => number;

interface RoomStoreOptions {
  /** Most rooms kept at once; creating one more throws RoomLimitError. */
  maxRooms?: number;
  now?: Clock;
}

/** Thrown by create() when the store already holds maxRooms rooms. */
export class RoomLimitError extends Error {}

/**
 * Rooms live in memory: a timing session lasts one meeting, so nothing needs to
 * survive a restart. Emits "change" with the new RoomState after every command.
 */
export class RoomStore extends EventEmitter {
  private rooms = new Map<string, StoredRoom>();
  private readonly maxRooms: number;
  private readonly now: Clock;

  constructor(
    private readonly ttlMs: number,
    { maxRooms = Number.POSITIVE_INFINITY, now = Date.now }: RoomStoreOptions = {},
  ) {
    super();
    this.maxRooms = maxRooms;
    this.now = now;
  }

  create(presetId?: string): CreatedRoom {
    // The periodic sweep may be minutes away: clear out expired rooms before refusing.
    if (this.rooms.size >= this.maxRooms) this.sweep();
    if (this.rooms.size >= this.maxRooms) throw new RoomLimitError("Too many rooms are open");
    const code = this.newCode();
    const room = createRoomState(code, this.now(), presetId);
    const controlToken = randomBytes(24).toString("base64url");
    this.rooms.set(code, { state: room, controlToken });
    return { room, controlToken };
  }

  get(code: string): RoomState | undefined {
    return this.rooms.get(normaliseCode(code))?.state;
  }

  canControl(code: string, token: string): boolean {
    const stored = this.rooms.get(normaliseCode(code));
    if (!stored) return false;
    const expected = Buffer.from(stored.controlToken);
    const given = Buffer.from(token);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  /** Throws CommandError for an invalid command; returns undefined if the room doesn't exist. */
  apply(code: string, command: Command): RoomState | undefined {
    const stored = this.rooms.get(normaliseCode(code));
    if (!stored) return undefined;
    const next = applyCommand(stored.state, command, this.now());
    if (next !== stored.state) {
      stored.state = next;
      this.emit("change", next);
    }
    return next;
  }

  /**
   * Removes rooms nobody has sent a command to within the TTL, running or not: a timer left
   * running for that long was abandoned, not mid-speech. Returns the codes removed.
   */
  sweep(): string[] {
    const cutoff = this.now() - this.ttlMs;
    const removed: string[] = [];
    for (const [code, stored] of this.rooms) {
      if (stored.state.updatedAt < cutoff) {
        this.rooms.delete(code);
        removed.push(code);
      }
    }
    for (const code of removed) this.emit("removed", code);
    return removed;
  }

  get size(): number {
    return this.rooms.size;
  }

  private newCode(): string {
    for (;;) {
      let code = "";
      for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
  }
}

export function normaliseCode(code: string): string {
  return code.trim().toUpperCase();
}
