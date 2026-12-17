const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { buildSync, transformSync } = require("esbuild");
const out = "dist";
fs.mkdirSync(out, { recursive: true });
const sources = new Map();
function asset(file, bytes) {
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  const name = path.basename(file, path.extname(file)) + "-" + hash + path.extname(file);
  fs.writeFileSync(path.join(out, name), bytes);
  sources.set(file, name);
}
const font = "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2";
asset("inter.woff2", fs.readFileSync(require.resolve(font)));
for (const [pkg, label] of [
  ["lucide-static", "icons"],
  ["@fontsource-variable/inter", "inter"],
]) {
  fs.copyFileSync("node_modules/" + pkg + "/LICENSE", out + "/" + label + "-LICENSE.txt");
}
const icons =
  "layout-dashboard book-open armchair users arrow-left-right wallet chart-column settings log-out panel-left scan-barcode bell indian-rupee library search menu x chevron-down user-plus book-plus book-up book-down";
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
asset(
  "icons.svg",
  '<svg xmlns="http://www.w3.org/2000/svg">' + sprite.join("") + "</svg>"
);
const modules = {
  qr: 'export { default } from "qrcode"',
  barcode: 'export { default } from "jsbarcode"',
  camera: 'export { BrowserMultiFormatReader } from "@zxing/browser"',
  charts: 'import { Chart, BarController, BarElement, CategoryScale, LinearScale, Legend, Tooltip } from "chart.js"; Chart.register(BarController, BarElement, CategoryScale, LinearScale, Legend, Tooltip); export default Chart',
  csv: 'export { default } from "papaparse"',
  excel: 'export { default } from "write-excel-file/browser"',
};
for (const [name, contents] of Object.entries(modules)) {
  const result = buildSync({
    stdin: { contents, resolveDir: process.cwd() },
    bundle: true, minify: true, format: "esm", write: false,
  });
  asset(name + ".mjs", result.outputFiles[0].contents);
}
function references(text) {
  return text.replace(/[\w-]+\.(?:mjs|js|css|woff2|svg)\b/g, file => sources.get(file) || file);
}
for (const file of fs.readdirSync(".")) {
  if (!/\.(css|js)$/.test(file) || ["build.js", "serve.js"].includes(file)) continue;
  const loader = file.endsWith(".css") ? "css" : "js";
  const source = references(fs.readFileSync(file, "utf8"));
  asset(file, transformSync(source, {
    loader, minifyWhitespace: true, minifySyntax: true,
  }).code);
}
for (const file of fs.readdirSync(".").filter(file => file.endsWith(".html"))) {
  const html = references(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(path.join(out, file), html);
}
