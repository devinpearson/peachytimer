import type { Light, Preset, RoomState, Thresholds, TimingInput } from "./timer";

/**
 * Where the browser reaches the API. Set NEXT_PUBLIC_API_BASE_URL to an empty string when the API is
 * served from the site's own origin (under /api and /ws, as in production): requests are then relative.
 */
export function apiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000").replace(/\/+$/, "");
}

/** The WebSocket URL for a room, on the same host as the API (the page's own host for an empty base). */
export function socketUrl(code: string, base = apiBaseUrl(), origin = pageOrigin()): string {
  const url = new URL(base || "/", origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/ws`;
  url.search = new URLSearchParams({ room: code }).toString();
  return url.toString();
}

function pageOrigin(): string {
  return typeof window === "undefined" ? "http://localhost" : window.location.origin;
}

export type Command =
  | { type: "start" }
  | { type: "pause" }
  | { type: "reset" }
  | { type: "set-preset"; presetId: string }
  | { type: "set-thresholds"; label: string; thresholds: Thresholds }
  | { type: "set-light"; light: Light | null }
  | { type: "set-speaker"; speaker: string }
  | { type: "set-agenda"; items: { speaker: string; timing: TimingInput }[] }
  | { type: "load-slot"; index: number }
  | { type: "edit-history"; finishedAt: number; speaker: string; timing?: TimingInput }
  | { type: "delete-history"; finishedAt: number }
  | { type: "second-start" }
  | { type: "second-stop" }
  | { type: "second-clear" };

export interface RoomResponse {
  room: RoomState;
  serverTime: number;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

type Fetch = typeof fetch;

async function request<T>(path: string, init: RequestInit = {}, fetcher: Fetch = fetch): Promise<T> {
  const response = await fetcher(`${apiBaseUrl()}${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...init.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(typeof body.error === "string" ? body.error : `Request failed (${response.status})`, response.status);
  }
  return body as T;
}

export function createRoom(presetId?: string, fetcher?: Fetch) {
  return request<RoomResponse & { controlToken: string }>(
    "/api/rooms",
    { method: "POST", body: JSON.stringify(presetId ? { presetId } : {}) },
    fetcher,
  );
}

export function getPresets(fetcher?: Fetch) {
  return request<{ presets: Preset[] }>("/api/presets", {}, fetcher);
}

export function sendCommand(code: string, token: string, command: Command, fetcher?: Fetch) {
  return request<RoomResponse>(
    `/api/rooms/${encodeURIComponent(code)}/commands`,
    { method: "POST", body: JSON.stringify(command), headers: { authorization: `Bearer ${token}` } },
    fetcher,
  );
}

/** The token for the room's second-timer link; only the timekeeper's token may ask. */
export function getSecondTimerToken(code: string, token: string, fetcher?: Fetch) {
  return request<{ token: string }>(
    `/api/rooms/${encodeURIComponent(code)}/second-timer`,
    { headers: { authorization: `Bearer ${token}` } },
    fetcher,
  );
}
