process.chdir(__dirname);
const fs = require("node:fs");
const types = {
  css: "text/css",
  js: "text/javascript",
  mjs: "text/javascript",
  svg: "image/svg+xml",
  html: "text/html",
  woff2: "font/woff2",
};
require("node:http")
  .createServer((req, res) => {
    let name = req.url.split("?")[0].slice(1) || "index";
    if (!name.includes(".")) name += ".html";
    const type = types[name.split(".").pop()];
    if (!/^[\w-]+\.\w+$/.test(name) || !type || !fs.existsSync("dist/" + name))
      return res.writeHead(404).end();
    res.setHeader("Content-Type", type);
    fs.createReadStream("dist/" + name).pipe(res);
  })
  .listen(8080, "127.0.0.1", () => console.log("Open http://localhost:8080"));
