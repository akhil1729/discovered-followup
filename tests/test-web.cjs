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
async function drop(name,bytes=fs.readFileSync("samples/"+name)){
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
  w.confirm=()=>true;
  w.navigator.clipboard={writeText:async draft=>{text=draft}};
  function button(label,root=doc){
    const found=[...root.querySelectorAll("button")].find(b=>b.textContent===label);
    assert.ok(found,"Missing button "+label);
    return found;
  }
  const click=(label,root)=>button(label,root).click();
  const first=()=>get("lists").firstElementChild;
  async function group(label){
    get("review").querySelector("details").open=true;
    const box=[...doc.querySelectorAll(".group")].find(g=>g.textContent.startsWith(label));
    assert.ok(box,label);
    box.open=true;
    await wait();
    return box;
  }
  function enter(input,value){
    input.value=value;
    input.dispatchEvent(new w.Event("input"));
  }
  assert.ok(get("emails").hidden);
  click("Continue without these rows");
  first().open=true;
  click("Copy message",first());
  await wait();
  assert.match(text,/Hi North,/);
  assert.doesNotMatch(text,/Blair|Casey|Tech/);
  assert.match(first().firstChild.textContent,/Copied/);
  click("Preview & edit email",first());
  const editor=first().querySelector(".preview");
  enter(editor.querySelectorAll("input")[1],"Monday review");
  enter(editor.querySelector("textarea"),"Custom opening");
  click("Copy subject",editor);
  await wait();
  assert.equal(text,"Monday review");
  click("Copy message",editor);
  await wait();
  assert.match(text,/Custom opening/);
  assert.doesNotMatch(text,/Monday review/);
  click("Mark as sent",first());
  assert.match(get("progress").textContent,/1 of 2/);
  await group("Missing manager");
  click("Edit row 6");
  const form=doc.querySelector(".item form");
  form.querySelector("select").value="name:North";
  form.querySelector("[type=date]").value="2026-11-30";
  click("Save correction");
  assert.equal(get("heading").textContent,"4 follow-ups");
  assert.match(first().textContent,/Updated since sending/);
  assert.match(get("progress").textContent,/0 of 2/);
  click("Preview & edit email",first());
  assert.equal(first().querySelector(".preview textarea").value,"Custom opening");
  click("Copy subject",first());
  await wait();
  assert.equal(text,"Monday review");
  click("Copy message",first());
  await wait();
  assert.match(text,/Casey/);
  assert.doesNotMatch(text,/Blair/);
  get("undo").click();
  assert.match(first().textContent,/Updated since copy/);
  assert.equal(get("heading").textContent,"3 follow-ups");
  get("configure").click();
  get("weekends").checked=false;
  click("Apply rules");
  assert.equal(get("heading").textContent,"0 follow-ups");
  get("configure").click();
  get("defaults").click();
  get("assessment").value=3;
  click("Apply rules");
  assert.equal(get("heading").textContent,"2 follow-ups");
  get("configure").click();
  get("defaults").click();
  click("Apply rules");
  console.log("Email isolation, edits, separate copying, updated copied and sent drafts, date correction, rules and undo passed");
  get("demo").click();
  const missing=await group("Missing manager");
  const checks=missing.querySelectorAll("input[type=checkbox]");
  assert.equal(checks.length,10);
  checks[0].click();checks[1].click();
  const select=get("bulk").querySelector("select");
  select.value="new";
  select.dispatchEvent(new w.Event("change"));
  enter(get("bulk").querySelector("input"),"Dana Wuu");
  click("Use existing manager Dana Wu");
  click("Assign selected");
  assert.equal(get("heading").textContent,"26 follow-ups");
  get("undo").click();
  assert.equal(get("heading").textContent,"24 follow-ups");
  await group("Conflicting applications");
  click("Keep row 6");
  assert.match(get("stats").textContent,/16 for office review.*1 excluded/);
  assert.equal(get("heading").textContent,"25 follow-ups");
  click("Continue without these rows");
  for(const box of get("lists").children)click("Mark as sent",box);
  assert.equal(get("finish").hidden,false);
  click("Finish weekly review");
  assert.match(get("summaryText").textContent,/16 rows deferred/);
  click("Return to review");
  click("Undo sent",first());
  assert.equal(get("finish").hidden,true);
  console.log("Bulk assign, similar-name suggestion, undo, conflict comparison, deferral, completion and resume passed");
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

  const existing=get("lists").textContent;
  await drop("empty.csv","");
  assert.match(get("error").textContent,/empty/);
  assert.equal(get("lists").textContent,existing);
  await drop("wrong.csv","bad,header\na,b");
  assert.match(get("error").textContent,/Missing columns/);
  assert.equal(get("lists").textContent,existing);
  get("configure").click();
  click("Apply rules");
  assert.equal(get("heading").textContent,"25 follow-ups");
  get("reset").click();
  await drop("empty.csv","");
  assert.match(get("error").textContent,/empty/);
  assert.equal(get("lists").children.length,0);
  const header="Candidate Name,Email,Job Title,Hiring Manager,Status,Status Date\n";
  const offer="A,a@example.com,Job,Dana Wu,Offer Sent,2026-12-01";
  await drop("short.csv",header+offer+"\nA,a@example.com,Job,Dana Wu,Rejected");
  assert.equal(get("heading").textContent,"0 follow-ups");
  assert.match(get("stats").textContent,/2 for office review/);
  assert.equal(get("lists").children.length,0);
  await drop("formats.csv",header+[offer,
    "A,A@example.com,job,DANA  WU,Offer Sent,12/01/2026",
    "A,a@example.com,Second,dana wu,Offer Sent,2026-12-01",
    "B,b@example.com,Job,Dana Wu,New candidate,2026-12-01 29:59:59"].join("\n"));
  assert.equal(get("heading").textContent,"2 follow-ups");
  assert.equal(get("lists").children.length,1);
  assert.match(get("stats").textContent,/1 for office review.*1 duplicate/);
  assert.equal(doc.activeElement,get("heading"));
  await group("Missing or invalid date");
  click("Edit row 5");
  const prior=saved;
  get("download").click();
  assert.equal(prior,saved);
  assert.match(get("feedback").textContent,/Save or cancel/);
  click("Cancel");
  console.log("Failed import recovery, shortened rejection, equivalent dates, owner matching, invalid hour, focus and open-edit export guard passed");
  const stages=["Assessment Completed","Interview Requested","Offer Sent"];
  const cases=[1,2,7,2,3,8].map((age,i)=>
    "<em>Applicant</em>,"+i+"@example.com,Job,M,"+stages[i%3]+",2026-12-"+String(14-age).padStart(2,"0"));
  await drop("boundary.csv",header+cases.join("\n"));
  assert.equal(get("heading").textContent,"3 follow-ups");
  first().open=true;
  await wait();
  assert.equal(first().querySelectorAll("em").length,0);
  assert.match(first().textContent,/<em>Applicant/);
  assert.deepEqual([...first().querySelectorAll(".item strong")].map(node=>node.textContent),["8 days","3 days","2 days"]);
  await drop("duplicate-header.csv",header.trim()+",Email\n"+offer+",a@example.com");
  assert.match(get("error").textContent,/Repeated column/);
  assert.equal(get("heading").textContent,"3 follow-ups");
  await drop("header-only.csv",header);
  assert.match(get("error").textContent,/No applicants/);
  console.log("Threshold boundaries, sort order, literal HTML, repeated headers and header-only files passed");
  const repeated="Test,t@example.com,Tech,,Offer Sent,2026-11-01";
  const source=header.trim()+",Branch\n"+repeated+",East\n"+repeated+",West\nTest,t@example.com,Sales,North,Offer Sent,2026-11-01,East";
  await drop("repeat.csv",source);
  for(const bulk of [false,true]){
    const section=await group("Missing manager");
    if(bulk){
      section.querySelector("input").click();
      get("bulk").querySelector("select").value="name:North";
      click("Assign selected");
    }else{
      click("Edit row 2");
      doc.querySelector(".item form select").value="name:North";
      click("Save correction");
    }
    assert.equal(get("heading").textContent,"2 follow-ups");
    assert.match(get("stats").textContent,/0 for office review.*1 duplicate/);
    if(!bulk){
      get("undo").click();
      assert.match(get("stats").textContent,/1 for office review.*1 duplicate/);
    }
  }
  w.setTimeout=()=>{};
  get("download").click();
  w.setTimeout=timeout;
  const corrected=await new Promise(resolve=>{reader.onload=()=>resolve(reader.result);reader.readAsText(saved)});
  assert.match(corrected,/Tech,North,Offer Sent,2026-11-01,East/);
  assert.match(corrected,/Tech,North,Offer Sent,2026-11-01,West/);
  await drop("reopened.csv",corrected);
  assert.match(get("stats").textContent,/0 for office review.*1 duplicate/);
  console.log("Duplicate correction, undo, bulk assignment, extra column preservation and second job passed");
  await drop("big.csv",header+Array.from({length:10001},(_,i)=>"A,a"+i+"@example.com,Job,M,Offer Sent,2026-12-06").join("\n"));
  assert.equal(get("heading").textContent,"10001 follow-ups");
  get("lists").firstChild.open=true;
  await wait();
  assert.equal(doc.querySelectorAll(".item").length,50);
  click("Copy message",first());
  assert.match(text,/a10000@example.com/);
  console.log("Empty file, reset, 10,001 rows, pagination and full draft passed");
}
run().catch(error=>{console.error(error);process.exitCode=1});
