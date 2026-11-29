import Adw from "gi://Adw?version=1";
import Gio from "gi://Gio?version=2.0";

import { ReelWindow } from "./window.js";

const app = new Adw.Application({
  applicationId: __APP_ID__,
  flags: Gio.ApplicationFlags.FLAGS_NONE,
});

app.connect("activate", () => {
  const window =
    app.get_active_window() ?? new ReelWindow({ application: app });
  window.present();
});

app.run([imports.system.programInvocationName].concat(ARGV));
