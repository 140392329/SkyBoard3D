import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { OrthographicCamera, Vector3 } from "three";

const url = process.env.SKYBOARD_URL ?? "http://127.0.0.1:5173";
const output = new URL("../output/playwright/", import.meta.url);
const errors = [];
await mkdir(output, { recursive: true });

async function launch() {
  const args = ["--enable-webgl", "--enable-unsafe-swiftshader"];
  if (process.env.SKYBOARD_BROWSER_CHANNEL) return chromium.launch({ args, channel: process.env.SKYBOARD_BROWSER_CHANNEL });
  try {
    return await chromium.launch({ args });
  } catch (error) {
    if (!String(error).includes("Executable doesn't exist")) throw error;
    return chromium.launch({ args, channel: "chrome" });
  }
}
const browser = await launch();
console.log("Chromium", browser.version(), url);

async function open(options) {
  const context = await browser.newContext({ locale: "zh-CN", ...options });
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    if (response.status() >= 400 && /\.(webp|png|glb)(\?|$)/.test(response.url())) errors.push(response.status() + " " + response.url());
  });
  return { context, page };
}

async function screenshot(page, filename) {
  await page.screenshot({ path: fileURLToPath(new URL(filename, output)), animations: "disabled" });
}

async function fixedFirstTurn(page) {
  await page.addInitScript(() => {
    const read = crypto.getRandomValues.bind(crypto);
    const samples = [3, 5];
    crypto.getRandomValues = array => {
      if (samples.length && array instanceof Uint32Array && array.length === 1) {
        array[0] = samples.shift();
        return array;
      }
      return read(array);
    };
  });
}

async function waitForBoard(page) {
  await page.locator('[data-board="ready"] canvas').waitFor();
  await page.locator('[data-scenery="ready"]').waitFor();
  await page.waitForFunction(() => document.querySelector("canvas")?.width > 0);
}

async function desktopOffline() {
  const { context, page } = await open({ viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  await fixedFirstTurn(page);
  await page.goto(url);
  await page.getByRole("heading", { name: "天空飞行棋." }).waitFor();
  assert.ok(await page.locator(".hero-art").evaluate(async img => { await img.decode(); return img.naturalWidth > 0; }));
  await screenshot(page, "lobby-desktop.png");

  await page.getByRole("button", { name: "开始飞行" }).click();
  await waitForBoard(page);
  await screenshot(page, "game-desktop.png");
  await page.getByRole("button", { name: "俯视棋盘" }).click();
  await screenshot(page, "game-top.png");
  await page.getByRole("button", { name: "恢复默认视角" }).click();
  await page.getByRole("button", { name: "掷骰", exact: true }).click();
  await page.getByLabel("骰点 6").waitFor();
  await page.getByRole("button", { name: "跳过动画" }).click();

  const box = await page.locator("canvas").boundingBox();
  const aspect = box.width / box.height;
  const height = Math.max(12.85, 16.1 / aspect);
  const camera = new OrthographicCamera(-height * aspect, height * aspect, height, -height, 0.1, 105);
  camera.position.set(16, 27, 32);
  camera.lookAt(0, -0.62, 0);
  camera.updateMatrixWorld();
  const hit = new Vector3(2.13, 0.42, 11.42).project(camera);
  await page.mouse.click(box.x + (hit.x + 1) * box.width / 2, box.y + (1 - hit.y) * box.height / 2);
  await page.locator('[data-testid="game"][data-revision="2"]').waitFor();
  await page.getByText("1 号机起飞", { exact: true }).waitFor();
  await context.close();
  console.log("PASS desktop solo · loaded GLB, camera, 6, skip, 3D pick and takeoff");
}

async function mobileOffline() {
  const { context, page } = await open({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce"
  });
  await fixedFirstTurn(page);
  await page.goto(url);
  await page.locator(".hero-art").waitFor();
  await screenshot(page, "lobby-mobile.png");
  await page.getByRole("button", { name: "开始飞行" }).tap();
  await waitForBoard(page);
  await screenshot(page, "game-mobile.png");
  const viewport = page.locator("canvas");
  const box = await viewport.boundingBox();
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  const cdp = await context.newCDPSession(page);
  const touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const before = await viewport.screenshot();
  await touch("touchStart", [{ x, y }]);
  await touch("touchMove", [{ x: x + 60, y: y - 14 }]);
  await touch("touchEnd", []);
  const orbited = await viewport.screenshot();
  assert.ok(!before.equals(orbited), "one finger drag rotates the board");
  await touch("touchStart", [{ x: x - 32, y, id: 1 }, { x: x + 32, y, id: 2 }]);
  await touch("touchMove", [{ x: x - 65, y, id: 1 }, { x: x + 65, y, id: 2 }]);
  await touch("touchEnd", []);
  assert.ok(!orbited.equals(await viewport.screenshot()), "two finger pinch zooms the board");
  await page.getByRole("button", { name: "恢复默认视角" }).tap();
  await page.getByRole("button", { name: "掷骰", exact: true }).tap();
  await page.getByRole("button", { name: "1 号", exact: true }).tap();
  await page.locator('[data-testid="game"][data-revision="2"]').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await context.close();
  console.log("PASS mobile solo · 390x844, drag, pinch, touch controls and takeoff");
}

async function onlineRoom() {
  const desktop = { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" };
  const { context: hostContext, page: host } = await open(desktop);
  const { context: guestContext, page: guest } = await open({ ...desktop, viewport: { width: 1100, height: 800 } });
  for (const [page, name] of [[host, "云航领队"], [guest, "晴空飞行员"]]) {
    await page.goto(url);
    await page.getByRole("button", { name: "联机房间" }).click();
    await page.getByLabel("飞行员昵称").fill(name);
  }
  await host.getByRole("button", { name: "创建房间" }).click();
  await host.getByRole("heading", { name: "联机机库" }).waitFor();
  const code = await host.locator("[data-room-code]").textContent();
  await guest.getByLabel("邀请码").fill(code);
  await guest.getByRole("button", { name: "加入房间" }).click();
  await guest.getByRole("heading", { name: "联机机库" }).waitFor();
  await host.getByText("晴空飞行员", { exact: true }).waitFor();
  await host.getByRole("button", { name: "准备起飞", exact: true }).click();
  await guest.getByText("房主 · 已准备", { exact: true }).waitFor();
  await guest.getByRole("button", { name: "准备起飞", exact: true }).click();
  await host.getByText("已准备", { exact: true }).waitFor();
  await screenshot(host, "room-desktop.png");
  await host.getByRole("button", { name: "开始对局" }).click();
  await waitForBoard(host);
  await waitForBoard(guest);
  const hostTurn = await host.getByRole("button", { name: "掷骰", exact: true }).isEnabled();
  await (hostTurn ? host : guest).getByRole("button", { name: "掷骰", exact: true }).click();
  for (const page of [host, guest]) await page.locator(".dice-value").waitFor();
  const dice = await host.locator(".dice-value").textContent();
  assert.equal(await guest.locator(".dice-value").textContent(), dice);
  const revision = await host.getByTestId("game").getAttribute("data-revision");
  assert.equal(await guest.getByTestId("game").getAttribute("data-revision"), revision);

  for (const page of [host, guest]) await page.getByRole("button", { name: "聊天", exact: true }).click();
  await host.getByLabel("聊天内容").fill("<云端起飞>");
  await host.getByLabel("发送聊天").click();
  await guest.getByText("<云端起飞>", { exact: true }).waitFor();
  await screenshot(host, "game-online.png");
  await guest.reload();
  await waitForBoard(guest);
  assert.equal(await guest.getByTestId("game").getAttribute("data-revision"), revision);
  assert.equal(await guest.locator(".dice-value").textContent(), dice);
  await hostContext.close();
  await guestContext.close();
  console.log("PASS two independent browsers · create, join, ready, shared roll, chat and reload recovery");
}

try {
  await desktopOffline();
  await mobileOffline();
  if (!process.argv.includes("--offline")) await onlineRoom();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
