export function monitoredFetch(original,onProgress,idleMs=90000) {
  let total=0;
  const started=Date.now();
  return async(input,init={})=>{
    const abort=new AbortController();
    const signals=[abort.signal,init.signal,input instanceof Request?input.signal:null].filter(Boolean);
    let timer;
    const touch=()=>{clearTimeout(timer);timer=setTimeout(()=>abort.abort(new Error("Загрузка остановилась: 90 секунд нет новых данных. Проверьте соединение и повторите загрузку.")),idleMs);};
    touch();
    try{
      const response=await original(input,{...init,signal:AbortSignal.any(signals)});
      if(!response.ok||!response.body){clearTimeout(timer);return response;}
      const reader=response.body.getReader();
      touch();
      const stream=new ReadableStream({
        async pull(controller){
          try{
            const {done,value}=await reader.read();
            if(done){clearTimeout(timer);controller.close();return;}
            touch();total+=value.byteLength;
            onProgress({bytes:total,seconds:(Date.now()-started)/1000});
            controller.enqueue(value);
          }catch(error){clearTimeout(timer);controller.error(abort.signal.aborted?abort.signal.reason:error);}
        },
        cancel(reason){clearTimeout(timer);abort.abort();return reader.cancel(reason);}
      });
      const wrapped=new Response(stream,{status:response.status,statusText:response.statusText,headers:response.headers});
      Object.defineProperty(wrapped,"url",{value:response.url});
      return wrapped;
    }catch(error){clearTimeout(timer);throw abort.signal.aborted?abort.signal.reason:error;}
  };
}
