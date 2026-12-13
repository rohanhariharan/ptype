// screenshot a local html file: npx electron scripts/shot.js <file> <out.png> [w] [h] [delay] [scale] [query]
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");

const [
  file,
  out,
  w = "1120",
  h = "800",
  delay = "1200",
  scale = "2",
  query = "",
  script = "",
  post = "700",
] = process.argv.slice(2);

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: Number(w),
    height: Number(h),
    show: false,
    backgroundColor: "#d9d3c6",
    webPreferences: { offscreen: false },
  });
  win.webContents.setZoomFactor(Number(scale));
  win.webContents.on("console-message", (_e, level, message) => console.log("[console]", level, message));
  win.webContents.on("render-process-gone", (_e, d) => console.log("[gone]", JSON.stringify(d)));
  const url = "file://" + path.resolve(file) + (query ? "?" + query : "");
  await win.loadURL(url);
  await new Promise((r) => setTimeout(r, Number(delay)));
  if (script) {
    const r = await win.webContents.executeJavaScript(script).catch((e) => "[script] " + e.message);
    if (r !== undefined) console.log("[result]", typeof r === "string" ? r : JSON.stringify(r));
    await new Promise((r) => setTimeout(r, Number(post)));
  }
  const image = await win.webContents.capturePage();
  await fs.writeFile(out, image.toPNG());
  console.log("wrote", out, image.getSize());
  app.quit();
});
