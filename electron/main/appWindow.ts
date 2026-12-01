import { app, BrowserWindow, Menu, nativeImage, nativeTheme, Tray, type NativeImage } from "electron";
// Unpacked from app.asar (see electron-builder.yml): native code reads it.
import appIconFile from "../../resources/icon.png?asset&asarUnpack";
import { getPreferences, onPreferenceSet } from "./preferencesRepository";
import { handleTrusted } from "./secureIpc";

// Everything about the main window as a desktop window: its own title bar
// (the window has no system frame), what closing it does, and the tray icon
// that brings it back. Keys and values shared with src/lib/preferences.ts.
export const CLOSE_ACTION_PREFERENCE = "window.closeAction";
export const WINDOW_MAXIMIZED_CHANNEL = "window:maximized-changed";
export const TRAY_COMMAND_CHANNEL = "window:tray-command";

type CloseAction = "quit" | "tray";

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

function closeAction(): CloseAction {
  return getPreferences().get(CLOSE_ACTION_PREFERENCE) === "tray" ? "tray" : "quit";
}

let appIcon: NativeImage | null = null;
// One decoded copy of the 2000 px icon, scaled for the window and the tray.
function iconAt(size: number): NativeImage {
  appIcon ??= nativeImage.createFromPath(appIconFile);
  return appIcon.isEmpty() ? appIcon : appIcon.resize({ width: size, height: size, quality: "best" });
}

export function windowIcon(): NativeImage {
  return iconAt(256);
}

// Painted before the page loads; matches the app theme so starting does not
// flash the wrong colour. Theme key and values from src/lib/preferences.ts.
export function windowBackgroundColor(): string {
  const theme = getPreferences().get("ui.theme");
  const isDark = theme === "dark" || (theme !== "light" && nativeTheme.shouldUseDarkColors);
  return isDark ? "#0a0a0a" : "#ffffff";
}

export function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

export function quitApp(): void {
  isQuitting = true;
  app.quit();
}

function sendToWindow(channel: string, payload: unknown): void {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;
  mainWindow.webContents.send(channel, payload);
}

function createTray(): void {
  if (tray) return;
  tray = new Tray(iconAt(process.platform === "win32" ? 16 : 22));
  tray.setToolTip("Waves");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open Waves", click: showMainWindow },
      { label: "Play / Pause", click: () => sendToWindow(TRAY_COMMAND_CHANNEL, "toggle-play") },
      { label: "Next", click: () => sendToWindow(TRAY_COMMAND_CHANNEL, "next") },
      { type: "separator" },
      { label: "Quit", click: quitApp },
    ]),
  );
  tray.on("click", showMainWindow);
}

function destroyTray(): void {
  tray?.destroy();
  tray = null;
}

// The tray icon exists while "close to tray" is on, so the user always has a
// way back to a hidden window (and a way to quit it).
function syncTray(): void {
  if (closeAction() === "tray") createTray();
  else destroyTray();
}

// Called once per main window, before it loads.
export function attachMainWindow(window: BrowserWindow): void {
  mainWindow = window;
  syncTray();

  window.on("close", (event) => {
    if (isQuitting || closeAction() !== "tray") return;
    // Hidden, not destroyed: the page keeps the queue, the engine keeps
    // playing and the phone remote keeps answering.
    event.preventDefault();
    window.hide();
  });
  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
    destroyTray();
  });
  const sendMaximized = () => sendToWindow(WINDOW_MAXIMIZED_CHANNEL, window.isMaximized());
  window.on("maximize", sendMaximized);
  window.on("unmaximize", sendMaximized);
}

export function registerWindowHandlers(): void {
  app.on("before-quit", () => {
    isQuitting = true;
  });
  onPreferenceSet((key) => {
    if (key === CLOSE_ACTION_PREFERENCE) syncTray();
  });

  const senderWindow = (sender: Electron.WebContents) => BrowserWindow.fromWebContents(sender);
  handleTrusted("window:minimize", (event) => senderWindow(event.sender)?.minimize());
  handleTrusted("window:toggle-maximize", (event) => {
    const window = senderWindow(event.sender);
    if (!window) return;
    if (window.isMaximized()) window.unmaximize();
    else window.maximize();
  });
  handleTrusted("window:close", (event) => senderWindow(event.sender)?.close());
  handleTrusted("window:is-maximized", (event) => senderWindow(event.sender)?.isMaximized() ?? false);
}
