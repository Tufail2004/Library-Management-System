const fs = require("node:fs");
const path = require("node:path");
const { buildSync } = require("esbuild");
const out = "dist";
fs.mkdirSync(out, { recursive: true });
for (const file of fs.readdirSync(".")) {
  if (/\.(html|css|js)$/.test(file) && !["build.js", "serve.js"].includes(file))
    fs.copyFileSync(file, path.join(out, file));
}
const font = "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2";
fs.copyFileSync(require.resolve(font), out + "/inter.woff2");
for (const [pkg, label] of [
  ["lucide-static", "icons"],
  ["@fontsource-variable/inter", "inter"],
]) {
  fs.copyFileSync("node_modules/" + pkg + "/LICENSE", out + "/" + label + "-LICENSE.txt");
}
const icons =
  "layout-dashboard book-open book-copy book-check armchair users arrow-left-right wallet chart-column settings log-out panel-left scan-barcode bell sun moon monitor plus triangle-alert clock indian-rupee library calendar-days search menu x chevron-down user-plus book-plus bookmark-check circle-check book-up book-down";
const sprite = icons.split(" ").map((name) => {
  const svg = fs.readFileSync(require.resolve("lucide-static/icons/" + name + ".svg"), "utf8");
  return (
    '<symbol viewBox="0 0 24 24" id="' +
    name +
    '">' +
    svg.split(/<svg[^>]+>/)[1].split("</svg>")[0] +
    "</symbol>"
  );
});
fs.writeFileSync(
  out + "/icons.svg",
  '<svg xmlns="http://www.w3.org/2000/svg">' + sprite.join("") + "</svg>"
);
for (const [name, pkg] of Object.entries({
  qr: "qrcode",
  barcode: "jsbarcode",
  camera: "@zxing/browser",
  charts: "chart.js/auto",
  csv: "papaparse",
  excel: "write-excel-file/browser",
})) {
  buildSync({
    stdin: {
      contents:
        'import * as lib from "' +
        pkg +
        '"; export default ' +
        (name === "camera" ? "lib" : "lib.default"),
      resolveDir: process.cwd(),
    },
    bundle: true,
    minify: true,
    format: "esm",
    outfile: out + "/" + name + ".mjs",
  });
}
