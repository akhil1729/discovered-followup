const fs = require("node:fs");
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const {window:w}=new JSDOM(fs.readFileSync("index.html","utf8"),{
  runScripts:"dangerously",beforeParse(win){
    win.TextDecoder=TextDecoder;
    win.Date.prototype.toLocaleDateString=()=>"2026-12-14";
  }
});
const doc=w.document;
const get=id=>doc.getElementById(id);
const wait=()=>new Promise(resolve=>setTimeout(resolve,15));
async function drop(name,bytes=fs.readFileSync(name)){
  const file=new w.File([bytes],name);
  file.text=async()=>bytes.toString();
  file.arrayBuffer=async()=>new w.Uint8Array(bytes).buffer;
  const event=new w.Event("drop",{bubbles:true,cancelable:true});
  event.dataTransfer={files:[file]};
  doc.dispatchEvent(event);
  for(let i=0;i<100 && get("error").textContent.includes("Reading");i++) await wait();
}
async function run(){
  get("demo").click();
  assert.equal(get("heading").textContent,"24 follow-ups");
  for(const file of ["sample.xlsx","sample.csv","messy.csv"]){
    await drop(file);
    assert.equal(get("error").textContent,"");
    console.log(file,get("heading").textContent,get("stats").textContent);
    assert.equal(get("heading").textContent,file==="messy.csv"?"3 follow-ups":"24 follow-ups");
    assert.match(get("stats").textContent,file==="messy.csv"?/2 for office/:/18 for office/);
  }
  let text;
  w.navigator.clipboard={writeText:async draft=>{text=draft}};
  get("lists").querySelector("button").click();
  assert.match(text,/Hi North,/);
  assert.doesNotMatch(text,/Blair|Casey|Tech/);
  console.log("Manager isolation passed");
  await drop("empty.csv","");
  assert.match(get("error").textContent,/empty/);
  assert.equal(get("lists").children.length,0);
  const header="Candidate Name,Email,Job Title,Hiring Manager,Status,Status Date\n";
  await drop("big.csv",header+Array.from({length:10001},(_,i)=>"A,a"+i+"@example.com,Job,M,Offer Sent,2026-12-06").join("\n"));
  assert.equal(get("heading").textContent,"10001 follow-ups");
  get("lists").firstChild.open=true;
  await wait();
  assert.equal(doc.querySelectorAll(".item").length,50);
  get("lists").querySelector("button").click();
  assert.match(text,/a10000@example.com/);
  console.log("Empty file, reset, 10,001 rows, pagination and full draft passed");
}
run().catch(error=>{console.error(error);process.exitCode=1});
