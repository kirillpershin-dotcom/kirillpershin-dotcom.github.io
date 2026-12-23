let database;
function openDatabase(){
return database ??= new Promise((resolve,reject) => {
  const request = indexedDB.open("folio-local-v1",1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore("articles",{keyPath:"id"});
    request.result.createObjectStore("settings");
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(new Error("Не удалось открыть хранилище. Проверьте свободное место и настройки Safari."));
});
}
async function transaction(store,mode,operation) {
  const db = await openDatabase();
  return new Promise((resolve,reject) => {
    const tx = db.transaction(store,mode);
    const request = operation(tx.objectStore(store));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error ?? new Error("Не удалось сохранить данные."));
    tx.onabort = () => reject(tx.error ?? new Error("Сохранение прервано."));
  });
}
export const articles = {
  list:()=>transaction("articles","readonly",s=>s.getAll()),
  get:(id)=>transaction("articles","readonly",s=>s.get(id)),
  save:(value)=>transaction("articles","readwrite",s=>s.put(value))
};
export const settings = {
  get:(key)=>transaction("settings","readonly",s=>s.get(key)),
  set:(key,value)=>transaction("settings","readwrite",s=>s.put(value,key))
};
export function splitParts(sections) {
  return sections.map((section,i) => {
    const fragments = section.parts.flat();
    const parts = [];
    let current = [], size=0;
    for (const fragment of fragments) {
      let text = fragment.text;
      while (text.length) {
        const room = 1800-size;
        if (room<200) { parts.push({passages:current}); current=[]; size=0; continue; }
        let end = Math.min(room,text.length);
        if (end<text.length) {
          const boundary = Math.max(text.lastIndexOf(". ",end),text.lastIndexOf("\n",end));
          if (boundary>room*.55) end=boundary+1;
        }
        const piece=text.slice(0,end).trim();
        if (piece) {current.push({page:fragment.page,text:piece});size+=piece.length;}
        text=text.slice(end).trimStart();
      }
    }
    if (current.length) parts.push({passages:current});
    return {...section,number:i,parts};
  });
}
export function retrieve(article,question,section,scope) {
  const words = [...new Set(question.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)??[])];
  const sections=scope==="section"?[article.sections[section]]:article.sections;
  const ranked=sections.flatMap(s=>s.parts.map((p,i)=>{
    const text=p.passages.map(p=>p.text).join("\n");
    const analysis=(p.analysis??"")+" "+(p.details??"");
    const haystack=(text+" "+analysis).toLowerCase();
    const score=words.reduce((sum,w)=>sum+(haystack.includes(w)?1:0),0);
    return {passages:p.passages,score,section:s.number,part:i,analysis};
  }));
  ranked.sort((a,b)=>b.score-a.score || Number(b.section===section)-Number(a.section===section) || a.section-b.section || a.part-b.part);
  const chosen=ranked.slice(0,2);
  return {
    passages:chosen.flatMap(x=>x.passages),
    prepared:chosen.map(x=>x.analysis).join("\n").slice(0,1200),
    selected:chosen.map(x=>({section:x.section,part:x.part})),
    partial:chosen.length<ranked.length
  };
}
