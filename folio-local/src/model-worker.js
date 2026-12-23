import {MLCEngine,prebuiltAppConfig,deleteModelAllInfoInCache} from "@mlc-ai/web-llm";
const appConfig={...prebuiltAppConfig,cacheBackend:"opfs",opfsAccessMode:"sync"};
let engine;
let generating=false;
self.onmessage=async({data})=>{
  const {id,action,model,messages}=data;
  try {
    if (action==="stop") {
      engine?.interruptGenerate();
      return;
    }
    if (action==="unload") {
      await engine?.unload();
      engine=undefined;
      postMessage({id,done:true});
      return;
    }
    if (action==="load") {
      if (generating) throw new Error("Дождитесь завершения ответа.");
      await engine?.unload();
      engine=new MLCEngine({appConfig,initProgressCallback:(progress)=>postMessage({id,progress})});
      const record=prebuiltAppConfig.model_list.find(item=>item.model_id===model);
      if (!record) throw new Error("Эта сборка модели недоступна.");
      try {
        await engine.reload(model,{context_window_size:4096});
      } catch(error) {
        if(!/Tensor-cache|shard size|IntegrityError/i.test(error.message||String(error))) throw error;
        await engine.unload().catch(()=>{});
        postMessage({id,progress:{text:"Восстанавливаем повреждённые файлы модели",progress:0}});
        await deleteModelAllInfoInCache(model,appConfig);
        await engine.reload(model,{context_window_size:4096});
      }
      postMessage({id,done:true});
      return;
    }
    if (action==="generate") {
      if (!engine||generating) throw new Error("Сначала загрузите модель.");
      generating=true;
      const response=await engine.chat.completions.create({
        messages,stream:true,max_tokens:1250,temperature:.25,top_p:.8,
        extra_body:{enable_thinking:false}
      });
      let text="",finish;
      for await (const chunk of response) {
        text+=chunk.choices[0]?.delta?.content??"";
        finish=chunk.choices[0]?.finish_reason??finish;
        postMessage({id,delta:text});
      }
      postMessage({id,done:true,text,finish});
    }
  } catch(error) {
    postMessage({id,error:error.message||String(error)});
  } finally { if(action==="generate") generating=false; }
};
