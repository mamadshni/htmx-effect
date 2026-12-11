/**
 * The module's stylesheet and the editor's script (served under /assets/dashboard-v3/). The
 * widget documents load the stylesheet only: widgets have no script of their own besides htmx.
 */

import { moduleAssets } from "../module.js";

const files = moduleAssets("dashboard-v3", {
  styles: new URL("./dashboard-v3.css", import.meta.url),
  script: new URL("./client/editor.ts", import.meta.url),
});

export const assets = {
  ...files,
  stylesHead: <link rel="stylesheet" href="/assets/dashboard-v3/styles.css" />,
};
