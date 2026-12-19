const {JSDOM}=require("jsdom");
const assert=require("node:assert/strict");
const w=new JSDOM("<body></body>",{runScripts:"outside-only"}).window;
w.eval(require("fs").readFileSync("custom_components/notifyhub/panel.js","utf8"));
const p=w.document.createElement("notifyhub-panel");
w.document.body.append(p);
const q=s=>p.shadowRoot.querySelector(s),tick=()=>new Promise(r=>setImmediate(r));
const calls=[];
let data={revision:0,devices:{phone1:"ExamplePhone"},profile:{device:"phone1",rules:{"battery.low":"notify","battery.critical":"notify","battery.daily":"notify"}},events:{"battery.low":["10","10"],"battery.critical":["5","5"],"battery.daily":["09","09"]}};
const ha={user:{id:"u",name:"Demo"},language:"sv",async callWS(x){calls.push(x);if(x.save)data.profile=x.save;return structuredClone(data)}};
(async()=>{
 const banners=[];
 w.document.addEventListener("hass-notification",e=>banners.push(e.detail.message));
 ha.localize=k=>k==="ui.common.successfully_saved"?"Sparat med framgång":undefined;
 data.devices.phone2="Second phone";
 p.hass=ha;await tick();
 assert(q("#save").disabled);
 q("#save").click();assert.equal(calls.length,1);
 const phone=q("#phone");
 phone.value="phone2";phone.onchange();assert(!q("#save").disabled);
 phone.value="phone1";phone.onchange();assert(q("#save").disabled);
 assert(!q("#notify").disabled);
 assert.equal(q("#phone").value,"phone1");
 let [low,critical,daily]=p.shadowRoot.querySelectorAll("#rows select");
 assert.equal(daily.options.length,3);
 daily.value="alarm";daily.onchange();assert(!q("#save").disabled);
 daily.value="notify";daily.onchange();assert(q("#save").disabled);
 assert.equal(q("output").textContent,"");
 low.value="both";low.onchange();
 assert.equal(critical.value,"alarm");
 critical.value="off";critical.onchange();assert.equal(low.value,"notify");
 daily.value="off";daily.onchange();assert(q("#alarm").disabled);
 const send=ha.callWS;
 ha.callWS=async()=>{throw new Error("Offline")};
 q("#save").click();await tick();
 assert.equal(daily.value,"off");assert(!q("#save").disabled);
 assert.match(q("output").textContent,/Offline/);assert.equal(banners.length,0);
 ha.callWS=send;
 q("#save").click();
 assert(q("#save").disabled);assert.equal(q("#save").getAttribute("aria-busy"),"true");
 assert.equal(q("#save").textContent,"Sparar…");assert.equal(banners.length,0);
 await tick();
 assert(q("#save").disabled);assert(!q("#alarm").disabled);
 assert.equal(q("output").textContent,"Sparat");
 assert.deepEqual(banners,["Sparat med framgång"]);
 assert.equal(calls[1].save.rules["battery.daily"],"off");
 w.confirm=()=>false;q("#alarm").click();assert.equal(calls.length,2);
 q("#notify").click();await tick();assert.equal(calls[2].test,"notify");
 data.devices={};data.profile={device:"",rules:{}};
 p.hass={...ha,user:{id:"v",name:"Second"},language:"nb"};await tick();
 assert.equal(q("h1").textContent,"Mine varsler");assert(q("#alarm").disabled);
 assert(!p.shadowRoot.textContent.includes("ExamplePhone"));
 const apiCalls=[];
 data.catalog={"battery.low":{category:"Batteries",name:"Low",status:"active",icon:"mdi:battery",escalates_to:"battery.critical"}};
 const admin={...ha,user:{id:"admin",is_admin:true,name:"Admin"},language:"en",
   states:{"sensor.room":{state:"21",attributes:{friendly_name:"Room"}}},
   async callWS(x){
     if(x.operation==="create"){
       assert.equal(x.event_id,"utility.warm");
       data.catalog[x.event_id]=x.data;
       return {revision:1};
     }
     if(x.operation==="preview"){
       assert.equal(x.monitor.entity,"sensor.room");
       return {alias:"Warm",triggers:[{trigger:"numeric_state"}]};
     }
     return structuredClone(data);
   },
   async callApi(method,path,config){
     apiCalls.push(method);if(!apiCalls.includes("POST"))throw {status_code:404};return config||{};
   }};
 assert.equal(p.shadowRoot.querySelectorAll("nav button").length,1);
 p.hass=admin;await tick();
 q("nav button:nth-child(2)").click();
 q("#admin button").click();
 const input=(key,val)=>{const el=q("[name="+key+"]");el.value=val;
    el.dispatchEvent(new w.Event("input",{bubbles:true}));};
 input("category","Utility");input("name","Warm");
 assert.equal(q("[name=event_id]").value,"utility.warm");
 q("form").requestSubmit();await tick();
 assert(data.catalog["utility.warm"]);
 async function wizard(){
   p.wizard("utility.warm");await tick();if(q("form a"))return;input("entity","sensor.room");input("value","25");
   q("form").requestSubmit();await tick();
   assert(q("pre"));q("form section button.primary").click();await tick();
 }
 await wizard();await wizard();
 assert.deepEqual(apiCalls,["GET","GET","POST","GET","GET"]);
 console.log("Panel and wizard tests passed");
})().catch(err=>{console.error(err);process.exitCode=1});
