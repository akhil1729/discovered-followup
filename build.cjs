const fs = require("node:fs");
const result = require("esbuild").buildSync({
  entryPoints:["app.js"], bundle:true, write:false, minify:true, metafile:true,
  define:{SAMPLE:JSON.stringify(fs.readFileSync("sample.csv","utf8"))}
});
const code = result.outputFiles[0].text.replace(/<\/script/gi,"<\\/script");
fs.writeFileSync("index.html",fs.readFileSync("template.html","utf8").replace("/*STYLE*/",()=>fs.readFileSync("interface.css","utf8").trim()).replace("/*APP*/",()=>code));
const licenses = new Set();
for(const file of Object.keys(result.metafile.inputs)){
  if(!file.includes("node_modules/"))continue;
  const dir=file.split("node_modules/")[0]+"node_modules/"+file.split("node_modules/")[1].split("/")[0];
  const name=fs.readdirSync(dir).find(f=>/^licen[cs]e/i.test(f));
  if(name) licenses.add(dir.split("/").pop()+"\n"+fs.readFileSync(dir+"/"+name,"utf8"));
  else console.log("Check license",dir);
}
fs.writeFileSync("LICENSES.txt",[...licenses].join("\n\n"));
