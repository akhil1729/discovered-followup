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
  get("lists").querySelector("button[aria-label]").click();
  assert.match(text,/Hi North,/);
  assert.doesNotMatch(text,/Blair|Casey|Tech/);
  console.log("Manager isolation passed");
  w.confirm=()=>true;
  function button(text) {
    return [...doc.querySelectorAll("button")].find(b=>b.textContent===text);
  }
  const north=()=>get("lists").firstChild;
  north().open=true;
  button("Preview & edit email").click();
  const subject=doc.querySelector(".preview input");
  subject.value="A revised subject";
  subject.dispatchEvent(new w.Event("input"));
  const body=doc.querySelector(".preview textarea");
  body.value="Custom text";
  body.dispatchEvent(new w.Event("input"));
  north().querySelector("[aria-label]").click();
  assert.equal(text,"Subject: A revised subject\n\nCustom text");
  get("configure").click();
  get("weekends").checked=false;
  button("Apply rules").click();
  assert.equal(get("heading").textContent,"0 follow-ups");
  get("configure").click();
  get("defaults").click();
  button("Apply rules").click();
  assert.equal(get("heading").textContent,"3 follow-ups");
  get("lists").querySelectorAll("details")[2].open=true;
  await wait();
  button("Edit row 6").click();
  const form=doc.querySelector(".item form");
  form.querySelector("[list]").value="North";
  form.querySelector("[type=date]").value="2026-11-30";
  button("Save correction").click();
  assert.equal(get("heading").textContent,"4 follow-ups");
  assert.ok(north().querySelector("[aria-label]").disabled);
  button("Preview & edit email").click();
  assert.equal(doc.querySelector(".preview textarea").value,"Custom text");
  button("Refresh from current list").click();
  north().querySelector("[aria-label]").click();
  assert.match(text,/Casey/);
  assert.doesNotMatch(text,/Blair/);
  get("undo").click();
  assert.equal(get("heading").textContent,"3 follow-ups");
  get("configure").click();
  get("assessment").value=3;
  button("Apply rules").click();
  assert.equal(get("heading").textContent,"2 follow-ups");
  get("configure").click();
  get("defaults").click();
  button("Apply rules").click();
  console.log("Subject, body, weekday counting, custom thresholds, correction, stale draft protection, refresh and undo passed");
  get("demo").click();
  get("lists").querySelectorAll("details")[2].open=true;
  await wait();
  button("Keep row 6").click();
  assert.match(get("stats").textContent,/16 for office review.*1 excluded/);
  assert.equal(get("heading").textContent,"25 follow-ups");
  let saved;
  w.URL.createObjectURL=blob=>{saved=blob;return "blob:test"};
  w.HTMLAnchorElement.prototype.click=()=>{};
  w.URL.revokeObjectURL=()=>{};
  const timeout=w.setTimeout;
  w.setTimeout=()=>{};
  get("download").click();
  w.setTimeout=timeout;
  const reader=new w.FileReader();
  const csvText=await new Promise(resolve=>{reader.onload=()=>resolve(reader.result);reader.readAsText(saved)});
  await drop("corrected.csv",csvText);
  assert.equal(get("heading").textContent,"25 follow-ups");
  assert.match(get("stats").textContent,/46 rows · 16 for office review/);
  console.log("Conflict resolution and corrected CSV round trip passed");

  await drop("empty.csv","");
  assert.match(get("error").textContent,/empty/);
  assert.equal(get("lists").children.length,0);
  const header="Candidate Name,Email,Job Title,Hiring Manager,Status,Status Date\n";
  await drop("big.csv",header+Array.from({length:10001},(_,i)=>"A,a"+i+"@example.com,Job,M,Offer Sent,2026-12-06").join("\n"));
  assert.equal(get("heading").textContent,"10001 follow-ups");
  get("lists").firstChild.open=true;
  await wait();
  assert.equal(doc.querySelectorAll(".item").length,50);
  get("lists").querySelector("button[aria-label]").click();
  assert.match(text,/a10000@example.com/);
  console.log("Empty file, reset, 10,001 rows, pagination and full draft passed");
}
run().catch(error=>{console.error(error);process.exitCode=1});

