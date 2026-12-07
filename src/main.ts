import Adw from "gi://Adw?version=1";
import Gio from "gi://Gio?version=2.0";
import Gst from "gi://Gst?version=1.0";
import "./lib/i18n.js";
import "./lib/promisify.js";
import { ReelWindow } from "./window.js";

const app = new Adw.Application({
  applicationId: __APP_ID__,
  flags: Gio.ApplicationFlags.HANDLES_OPEN,
});

function getWindow(): ReelWindow {
  const active = app.get_active_window();
  if (active instanceof ReelWindow) return active;

  const existing = app
    .get_windows()
    .find((w): w is ReelWindow => w instanceof ReelWindow);

  return existing ?? new ReelWindow({ application: app });
}

app.connect("activate", () => {
  getWindow().present();
});

app.connect("open", (_app, files) => {
  const window = getWindow();

  for (const file of files) {
    window.handleOpenFile(file);
  }

  window.present();
});

app.run([imports.system.programInvocationName].concat(ARGV));

Gst.init([""]);
