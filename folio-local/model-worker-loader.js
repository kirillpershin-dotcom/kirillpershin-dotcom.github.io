import {monitoredFetch} from "./network-fetch.js";
const original=self.fetch.bind(self);
let activeId,lastReport=0;
self.addEventListener("message",({data})=>{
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
