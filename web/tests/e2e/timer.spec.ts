import { expect, test } from "@playwright/test";

test("the timekeeper's controls drive the speaker's light live", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start a timing room" }).click();
  await expect(page).toHaveURL(/\/room\/[A-Z2-9]{5}\/control$/);
  const code = page.url().match(/room\/([A-Z2-9]{5})/)![1];

  const display = await context.newPage();
  await display.goto(`/room/${code}`);
  const light = display.getByTestId("light");
  await expect(light).toHaveAttribute("data-light", "off");
  await expect(display.getByText("Waiting for the timekeeper")).toBeVisible();

  // Manual lights reach the other screen over the WebSocket.
  await page.getByRole("button", { name: "Amber", exact: true }).click();
  await expect(light).toHaveAttribute("data-light", "amber");
  // The colour is named too, for speakers who can't tell amber from green.
  await expect(display.getByTestId("light-name")).toHaveText("Amber");
  await page.getByRole("button", { name: "Automatic" }).click();
  await expect(light).toHaveAttribute("data-light", "off");

  // Custom times of 0:01 / 0:02 / 0:03 let the automatic light change within the test.
  await page.getByText("Custom times").click();
  await page.getByLabel("Green at").fill("0:01");
  await page.getByLabel("Amber at").fill("0:02");
  await page.getByLabel("Red at").fill("0:03");
  await page.getByRole("button", { name: "Use these times" }).click();
  await expect(page.getByText("Custom (0:01–0:03)").first()).toBeVisible();

  await page.getByLabel("Speaker", { exact: true }).fill("Ted");
  await page.getByLabel("Speaker", { exact: true }).press("Enter");
  await expect(display.getByText("Ted")).toBeVisible();

  await page.getByRole("button", { name: "Start" }).click();
  await expect(light).toHaveAttribute("data-light", "green", { timeout: 3000 });
  await expect(light).toHaveAttribute("data-light", "red", { timeout: 4000 });

  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();

  // Stop & reset takes two taps, so a stray one doesn't end the speech.
  await page.getByRole("button", { name: "Stop & reset" }).click();
  await expect(page.getByTestId("history")).toHaveCount(0);
  await page.getByRole("button", { name: "Tap again to stop" }).click();
  await expect(page.getByTestId("history")).toContainText("Ted");
  await expect(page.getByTestId("history")).toContainText("over");
  await expect(page.getByRole("button", { name: "Copy report" })).toBeVisible();
  await expect(page.getByTestId("control-clock")).toHaveText("0:00");
  await expect(light).toHaveAttribute("data-light", "off");
});

test("a viewer without the control link can't run the timer", async ({ page, browser }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start a timing room" }).click();
  await expect(page).toHaveURL(/\/control$/);
  const code = page.url().match(/room\/([A-Z2-9]{5})/)![1];

  const stranger = await browser.newPage();
  await stranger.goto(`/room/${code}/control`);
  await expect(stranger.getByText(`This device can't run room ${code}`)).toBeVisible();
  await stranger.close();
});

test("the control link hands timer access to another device", async ({ page, browser }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start a timing room" }).click();
  // The control link stays hidden until asked for, so a mirrored screen doesn't show it.
  await expect(page.getByText("Control (gives timer access)")).toBeHidden();
  await page.getByText("Hand over control to another device").click();
  await expect(page.getByText("Control (gives timer access)")).toBeVisible();
  const link = await page.locator("code", { hasText: "#token=" }).textContent();

  const other = await browser.newPage();
  await other.goto(link!);
  await expect(other.getByRole("button", { name: "Start" })).toBeVisible();
  await expect(other).not.toHaveURL(/#token=/);
  await other.close();
});

test("unknown rooms and bad codes are explained", async ({ page }) => {
  await page.goto("/room/ZZZZZ");
  await expect(page.getByText("Room ZZZZZ isn't running")).toBeVisible();

  await page.goto("/");
  await page.getByLabel("Room code").fill("nope");
  await page.getByRole("button", { name: "Join" }).click();
  await expect(page.getByText("Room codes are 5 letters and numbers")).toBeVisible();
});

test("the speaker's light flashes once past the maximum plus 30 seconds", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start a timing room" }).click();
  await expect(page).toHaveURL(/\/control$/);
  const code = page.url().match(/room\/([A-Z2-9]{5})/)![1];

  // The speaker's page runs on a fake clock, so the test can skip ahead instead of waiting 30 seconds.
  const display = await context.newPage();
  await display.clock.install();
  await display.goto(`/room/${code}`);
  const light = display.getByTestId("light");

  await page.getByText("Custom times").click();
  await page.getByLabel("Green at").fill("0:00");
  await page.getByLabel("Amber at").fill("0:00");
  await page.getByLabel("Red at").fill("0:01");
  await page.getByRole("button", { name: "Use these times" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(light).toHaveAttribute("data-light", "red");
  await expect(display.getByTestId("light-name")).toHaveText("Red");
  await expect(light).toHaveAttribute("data-overtime", "false");

  await display.clock.fastForward(30_000);
  await expect(light).toHaveAttribute("data-overtime", "true");
  await expect(display.getByTestId("light-name")).toHaveText("Over time");
  await expect(light).toHaveClass(/overtime-flash/);

  // Pausing stops the flashing. (The pause uses the server's real clock, a few seconds in.)
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(light).not.toHaveClass(/overtime-flash/);
});

/** Starts a room from the home page and returns its code. */
async function startRoom(page: import("@playwright/test").Page): Promise<string> {
  await page.goto("/");
  await page.getByRole("button", { name: "Start a timing room" }).click();
  await expect(page).toHaveURL(/\/control$/);
  return page.url().match(/room\/([A-Z2-9]{5})/)![1];
}

test("the agenda loads each speaker and timing after Stop & reset", async ({ page, context }) => {
  const code = await startRoom(page);
  const display = await context.newPage();
  await display.goto(`/room/${code}`);

  const name = page.getByLabel("Next speaker's name");
  const timing = page.getByLabel("Next speaker's timing");
  await name.fill("Ann");
  await timing.selectOption({ label: "Table Topics (1–2 min)" });
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await name.fill("Ben");
  await timing.selectOption({ label: "Evaluation (2–3 min)" });
  await name.press("Enter");
  await expect(page.getByTestId("agenda")).toContainText("Ann");
  await expect(page.getByTestId("agenda")).toContainText("Ben");

  // Ben goes first; loading him takes his name and timing.
  await page.getByRole("button", { name: "Move Ben up" }).click();
  await page.getByRole("button", { name: "Load Ben now" }).click();
  await expect(page.getByLabel("Speaker", { exact: true })).toHaveValue("Ben");
  await expect(page.getByLabel("Timing", { exact: true })).toHaveValue("evaluation");
  await expect(display.getByText("Ben")).toBeVisible();

  // After his speech, Stop & reset brings Ann up with Table Topics.
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("button", { name: "Load Ann now" })).toBeDisabled();
  await page.waitForTimeout(1100);
  await page.getByRole("button", { name: "Stop & reset" }).click();
  await page.getByRole("button", { name: "Tap again to stop" }).click();
  await expect(page.getByTestId("history")).toContainText("Ben");
  await expect(page.getByLabel("Speaker", { exact: true })).toHaveValue("Ann");
  await expect(page.getByLabel("Timing", { exact: true })).toHaveValue("table-topics");
  await expect(display.getByText("Ann")).toBeVisible();
  await expect(page.getByTestId("agenda")).toHaveCount(0);
});

test("a logged speech can be corrected or deleted", async ({ page }) => {
  await startRoom(page);
  await page.getByLabel("Speaker", { exact: true }).fill("Tde");
  await page.getByLabel("Speaker", { exact: true }).press("Enter");
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForTimeout(1100);
  await page.getByRole("button", { name: "Stop & reset" }).click();
  await page.getByRole("button", { name: "Tap again to stop" }).click();
  const history = page.getByTestId("history");
  await expect(history).toContainText("Tde");
  await expect(history).toContainText("Prepared speech (5–7 min)");

  await page.getByRole("button", { name: "Edit speech 1" }).click();
  await history.getByLabel("Speaker's name").fill("Ted");
  await history.getByLabel("Timing").selectOption({ label: "Table Topics (1–2 min)" });
  await history.getByRole("button", { name: "Save" }).click();
  await expect(history).toContainText("Ted");
  await expect(history).toContainText("Table Topics (1–2 min)");
  await expect(history).not.toContainText("Tde");

  await page.getByRole("button", { name: "Edit speech 1" }).click();
  await history.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Timed so far")).toBeHidden();
});

test("the clean view shows the clock with no buttons, and controls fade while a speech runs", async ({
  page,
  context,
}) => {
  const code = await startRoom(page);

  const clean = await context.newPage();
  await clean.goto(`/room/${code}?view=clean`);
  await expect(clean.getByTestId("display-clock")).toHaveText("0:00");
  await expect(clean.getByTestId("light").getByRole("button")).toHaveCount(0);

  const display = await context.newPage();
  await display.clock.install();
  await display.goto(`/room/${code}`);
  const controls = display.getByTestId("display-controls");
  await display.clock.fastForward(5_000);
  // Between speeches the room code stays up for people joining.
  await expect(controls).toHaveAttribute("data-hidden", "false");

  await page.getByRole("button", { name: "Start" }).click();
  await expect(display.getByTestId("light")).toHaveAttribute("data-light", "off");
  await display.clock.fastForward(5_000);
  await expect(controls).toHaveAttribute("data-hidden", "true");
  await display.mouse.move(200, 200);
  await expect(controls).toHaveAttribute("data-hidden", "false");
});

test("a contest's second timer records an independent time and can't change the light", async ({ page, browser }) => {
  const code = await startRoom(page);
  await page.getByLabel("Timing", { exact: true }).selectOption({ label: "International Speech Contest (5–7 min)" });
  await expect(page.getByTestId("contest-limits")).toHaveText("Contest: disqualified under 4:30 or over 7:30");

  await page.getByText("Second timer (for contests)").click();
  const link = await page.locator("code", { hasText: "/second#token=" }).textContent();

  const second = await (await browser.newContext()).newPage();
  await second.goto(link!);
  await expect(second).not.toHaveURL(/#token=/);
  await expect(second.getByText("Contest: disqualified under 4:30 or over 7:30")).toBeVisible();

  await page.getByRole("button", { name: "Start" }).click();
  await second.getByRole("button", { name: "Start" }).click();
  await expect(page.getByTestId("second-timer-status")).toHaveText("Second timer: running");
  await page.waitForTimeout(2100);
  await second.getByRole("button", { name: "Stop" }).click();
  await expect(second.getByRole("button", { name: "Resume" })).toBeVisible();
  await expect(page.getByTestId("second-timer-status")).toHaveText("Second timer: stopped");

  await page.getByRole("button", { name: "Stop & reset" }).click();
  await page.getByRole("button", { name: "Tap again to stop" }).click();
  const history = page.getByTestId("history");
  await expect(page.getByRole("columnheader", { name: "Second timer" })).toBeVisible();
  await expect(history).toContainText("0:02");
  await expect(history).toContainText("Disqualified");
  // The stopwatch clears for the next speaker.
  await expect(second.getByTestId("second-clock")).toHaveText("0:00");
  await expect(second.getByRole("button", { name: "Start" })).toBeVisible();

  // Its token is refused for anything but its own stopwatch.
  const api = "http://127.0.0.1:4110";
  const token = link!.split("#token=")[1];
  const refused = await second.request.post(`${api}/api/rooms/${code}/commands`, {
    headers: { authorization: `Bearer ${decodeURIComponent(token)}` },
    data: { type: "set-light", light: "red" },
  });
  expect(refused.status()).toBe(403);
});


test("the home page's footer links to the Toastmasters dashboard", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link", { name: "Toastmasters dashboard" })).toHaveAttribute(
    "href",
    "https://reports.devinpearson.me",
  );
  for (const [name, path] of [
    ["About", "/about"],
    ["Contact", "/contact"],
    ["Terms of Use", "/terms"],
  ]) {
    await expect(footer.getByRole("link", { name })).toHaveAttribute("href", `https://reports.devinpearson.me${path}`);
  }
  await expect(footer).toContainText("not affiliated with or endorsed by Toastmasters International");
});
