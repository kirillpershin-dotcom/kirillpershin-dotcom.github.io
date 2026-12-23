export function modelBlockReason(model,ua=navigator.userAgent) {
  return /iPhone|iPod/i.test(ua)&&model.startsWith("Qwen3.5-4B")
    ? "Запуск 4B на iPhone временно отключён после повторных падений страницы. Скачанные веса сохранены. Библиотека и оригиналы доступны. Модель 1.7B легче, но её качество профессионального разбора недостаточно."
    : "";
}
export const MODELS=[
  {id:"Qwen3.5-4B-q4f16_1-MLC",title:"Qwen3.5 · 4B",description:"Более подробный разбор. Около 4 ГБ видеопамяти по оценке WebLLM."},
  {id:"Qwen3-1.7B-q4f16_1-MLC",title:"Qwen3 · 1.7B",description:"Меньше нагрузка. Выше риск пропуска деталей."}
];
let worker;
let sequence=0;
const pending=new Map();
export async function detectGpu() {
  if (!navigator.gpu) return {available:false,reason:"Нужен Safari на iOS/iPadOS 26 или новее с WebGPU."};
  const adapter=await navigator.gpu.requestAdapter();
  if (!adapter) return {available:false,reason:"WebGPU не предоставил доступ к графическому процессору. Попробуйте перезапустить приложение."};
  return {available:true,fp16:adapter.features.has("shader-f16"),maxBuffer:adapter.limits.maxStorageBufferBindingSize};
}
function getWorker() {
  if (!worker) {
    worker=new Worker(new URL("./model-worker.js",import.meta.url),{type:"module"});
    worker.onmessage=({data})=>{
      const task=pending.get(data.id);
      if(!task) return;
      if(data.error) {pending.delete(data.id);clearTimeout(task.timer);task.reject(new Error(data.error));}
      else if(data.done) {pending.delete(data.id);clearTimeout(task.timer);task.resolve(data);}
      else task.update?.(data);
    };
    worker.onerror=()=>terminate("Локальная модель остановлена браузером. Сохранённые материалы доступны. Попробуйте лёгкую модель.");
  }
  return worker;
}
export function terminate(reason="Обработка остановлена.") {
  worker?.terminate();worker=undefined;
  for(const task of pending.values()){clearTimeout(task.timer);task.reject(new Error(reason));}
  pending.clear();
}
export function call(action,args={},update) {
  return new Promise((resolve,reject)=>{
    if(action==="load"){const reason=modelBlockReason(args.model);if(reason){reject(new Error(reason));return;}}
    const id=++sequence;
    const instance=getWorker();
    const timer=setTimeout(()=>terminate(action==="load"?"Загрузка не завершилась. Проверьте сеть и свободное место.":"Обработка заняла больше 5 минут и остановлена. Можно продолжить с сохранённой части."),action==="load"?1800000:300000);
    pending.set(id,{resolve,reject,update,timer});
    instance.postMessage({id,action,...args});
  });
}
export function interrupt(){worker?.postMessage({action:"stop"});}
