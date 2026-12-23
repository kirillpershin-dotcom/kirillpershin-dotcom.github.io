import {monitoredFetch} from "./network-fetch.js";
const original=self.fetch.bind(self);
let activeId,lastReport=0,ready=false;
const queued=[];
self.addEventListener("message",event=>{
  if(!ready){queued.push(event.data);event.stopImmediatePropagation();return;}
  const data=event.data;
  if(data.action==="load"){
    activeId=data.id;
    self.fetch=monitoredFetch(original,network=>{
      if(performance.now()-lastReport<400)return;
      lastReport=performance.now();
      self.postMessage({id:activeId,progress:{network}});
    });
  }
});
await import("./model-runtime.js");
ready=true;
for(const data of queued)self.dispatchEvent(new MessageEvent("message",{data}));
queued.length=0;
