const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");

function read(filename) {
  return fs.readFileSync(filename, "utf8").replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
}

const result = esbuild.buildSync({
  entryPoints: ["src/app.js"],
  bundle: true,
  write: false,
  minify: true,
  metafile: true,
  define: { SAMPLE: JSON.stringify(read("samples/sample.csv")) }
});

const script = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const html = read("src/template.html")
  .replace("/*STYLE*/", () => read("src/interface.css").trim())
  .replace("/*APP*/", () => script);

// Include notices only for libraries that ship in the offline page.
const packages = new Set();
for (const file of Object.keys(result.metafile.inputs)) {
  const match = file.match(/^(.+\/)?node_modules\/((?:@[^/]+\/)?[^/]+)/);
  if (match) packages.add(match[0]);
}
const licenses = [...packages].sort().map(directory => {
  const name = fs.readdirSync(directory).find(file => /^licen[cs]e/i.test(file));
  if (!name) throw Error("Missing license for " + directory);
  return path.basename(directory) + "\n" + read(path.join(directory, name)).trim();
});
fs.writeFileSync("LICENSES.txt", licenses.join("\n\n") + "\n");
fs.writeFileSync("index.html", html.trimEnd() + "\n");
