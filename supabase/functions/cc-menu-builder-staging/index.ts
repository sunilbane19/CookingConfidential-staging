import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,x-client-info,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS"};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...CORS,"Content-Type":"application/json","Cache-Control":"no-store"}});
const clean=(v:unknown)=>String(v??"").replace(/<\/?[a-z][^>]*>/gi," ").replace(/&nbsp;|&#160;/gi," ").replace(/&amp;/gi,"&").replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/\s+/g," ").trim().slice(0,500);
const allowedCourses=new Set(["Starter","Main","Side","Dessert","Soup","Salad","Bread","Snack","Breakfast","Brunch"]);
const STOP=new Set(["with","from","that","this","have","would","like","menu","build","make","serve","some","dish","dishes","course","prefer","please","and","the","for","one","two","three","four","guests","guest","people","person","vegetarian","non","veg"]);
function fallbackInterpret(prompt:string){
 const p=prompt.toLowerCase();
 const nums:any={one:1,a:1,an:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
 const n=(s:string)=>/^\d+$/.test(s)?Number(s):nums[s]||null;
 const cuisines=["Spanish","Greek","Indian","Italian","French","Mexican","Thai","Chinese","Japanese","Korean","Vietnamese","Turkish","Moroccan","Lebanese","Mediterranean","British","American","Sri Lankan","Goan","Portuguese"];
 const cuisine=cuisines.find(x=>p.includes(x.toLowerCase()))||null;
 const altMatch=p.match(/(?:add|include|use|try|fall back to)\s+(?:some\s+)?(spanish|greek|indian|italian|french|mexican|thai|chinese|japanese|korean|vietnamese|turkish|moroccan|lebanese|mediterranean|british|american|sri lankan|goan|portuguese)\s+(?:recipes?\s+)?(?:if|when)|(?:if|when)[^.!?]{0,100}?(?:not enough|insufficient|don't have enough)[^.!?]{0,60}?(?:add|use|include)?\s*(spanish|greek|indian|italian|french|mexican|thai|chinese|japanese|korean|vietnamese|turkish|moroccan|lebanese|mediterranean|british|american|sri lankan|goan|portuguese)/i);
 const alt=(altMatch?.[1]||altMatch?.[2]||"").toLowerCase();
 const altCuisine=cuisines.find(x=>x.toLowerCase()===alt);
 const alternates=altCuisine&&altCuisine!==cuisine?[altCuisine]:[];
 const aliases:any={Starter:/\b(starters?|appetizers?|appetisers?|tapas)\b/i,Main:/\b(mains?|main courses?|entrees?)\b/i,Dessert:/\b(desserts?|sweets?|puddings?)\b/i,Side:/\b(sides?|accompaniments?)\b/i,Soup:/\b(soups?)\b/i,Salad:/\b(salads?)\b/i,Bread:/\b(bread)\b/i,Snack:/\b(snacks?)\b/i,Breakfast:/\b(breakfast)\b/i,Brunch:/\b(brunch)\b/i};
 const only=/\b(?:only|just)\s+(?:the\s+)?(?:starters?|appetizers?|appetisers?|tapas|mains?|main courses?|entrees?|desserts?|sweets?|puddings?|soups?|salads?|sides?|bread|snacks?|breakfast|brunch)\b|\b(?:starters?|appetizers?|appetisers?|tapas|mains?|main courses?|entrees?|desserts?|soups?|salads?|sides?|bread|snacks?|breakfast|brunch)\s+only\b/i.test(p);
 const courses:any[]=[];
 if(only){
  const key=Object.keys(aliases).find(k=>aliases[k].test(p.replace(/\b(?:only|just)\b/i,"")))||"Starter";
  const match=p.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:different\s+)?(?:starters?|appetizers?|appetisers?|tapas|mains?|main courses?|entrees?|desserts?|soups?|salads?|sides?|dishes|snacks?)\b/i);
  courses.push({course:key,count:n(match?.[1]||"")||(key==="Starter"&&/\btapas\b/i.test(p)?3:1)});
 }else{
  for(const [course,re] of Object.entries(aliases)){
   const m=p.match(new RegExp("(\\\\d+|one|two|three|four|five|six|seven|eight|nine|ten)?\\\\s*"+re.source.slice(2,-2),"i"));
   if(m)courses.push({course,count:n(m[1]||"")||1});
  }
 }
 if(!courses.length){
  if(/\b(?:dinner|supper)\b/.test(p))courses.push({course:"Starter",count:1},{course:"Main",count:1},{course:"Dessert",count:1});
  else if(/\blunch\b/.test(p))courses.push({course:"Starter",count:1},{course:"Main",count:1});
  else if(cuisine&&/\bmenu\b/.test(p))courses.push({course:"Starter",count:1},{course:"Main",count:1},{course:"Dessert",count:1});
  else return null;
 }
 const include:string[]=[],exclude:string[]=[],constraints:string[]=[];
 if(/\bvegan\b/.test(p))include.push("vegan");else if(/\bvegetarian\b|\bveg\b/.test(p))include.push("vegetarian");
 const no=p.match(/\bno\s+(fish|seafood|shellfish|meat|dairy|gluten|nuts?)\b/i);if(no)exclude.push(no[1].toLowerCase());
 if(/\bnon.?veg(?:etarian)?\b/.test(p)&&/\bvegetarian\b|\bveg\b/.test(p))constraints.push("Include both vegetarian and non-vegetarian choices where the requested course count allows.");
 const guest=p.match(/\b(?:for|serves?)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b|\b(\d+)\s+guests?\b/i);
 return {cuisine,alternate_cuisines:alternates,allow_cuisine_fallback:alternates.length>0,courses,include_dietary:include,exclude_dietary:exclude,guest_count:n(guest?.[1]||guest?.[2]||""),occasion:null,only_courses:only,constraints,needs_clarification:false,clarification_question:null};
}
function selectCandidates(recipes:any[],prompt:string,context:any){
 const terms=(prompt.toLowerCase().match(/[a-z]{3,}/g)||[]).filter(t=>!STOP.has(t));
 const ranked=recipes.map(r=>{
  const text=[r.name,r.cuisine,r.course,r.recipe_type,r.description,...(Array.isArray(r.diet)?r.diet:[]),...(Array.isArray(r.dietary_tags)?r.dietary_tags:[]),r.occasion].join(" ").toLowerCase();
  let score=0;
  for(const term of terms){if(text.includes(term))score+=term.length>=7?3:2;}
  if(context?.cuisine&&text.includes(String(context.cuisine).toLowerCase()))score+=5;
  return {r,score};
 });
 ranked.sort((a,b)=>b.score-a.score||a.r.name.localeCompare(b.r.name));
 const chosen=ranked.slice(0,12).map(x=>x.r);
 return chosen;
}

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:CORS});
 if(req.method!=="POST")return reply({error:"Method not allowed",code:"METHOD_NOT_ALLOWED"},405);
 const auth=req.headers.get("Authorization");
 if(!auth)return reply({error:"Sign-in required",code:"AUTH_REQUIRED"},401);
 const supabase=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_ANON_KEY")!,{global:{headers:{Authorization:auth}}});
 const {data:{user},error:userError}=await supabase.auth.getUser();
 if(userError||!user)return reply({error:"Your session has expired. Please sign in again.",code:"SESSION_EXPIRED"},401);
 const apiKey=Deno.env.get("OPENROUTER_API_KEY");
 if(!apiKey&&body?.mode!=="interpret")return reply({error:"Menu Builder AI is not configured. Add OPENROUTER_API_KEY to the Supabase Edge Function secrets.",code:"AI_NOT_CONFIGURED"},503);
 let body:any;try{body=await req.json()}catch{return reply({error:"Invalid request body.",code:"INVALID_BODY"},400)}
 const prompt=clean(body?.prompt);
 if(!prompt)return reply({error:"Please describe the menu you want.",code:"PROMPT_REQUIRED"},400);

 if(body?.mode==="interpret"){
  const apiKey=Deno.env.get("OPENROUTER_API_KEY");

  const system=`You interpret natural-language requests for a private recipe-library menu builder. Do not select or invent dishes. Convert the user's request into strict JSON only:
  {"cuisine":string|null,"alternate_cuisines":string[],"allow_cuisine_fallback":boolean,"courses":[{"course":"Starter|Main|Side|Dessert|Soup|Salad|Bread|Snack|Breakfast|Brunch","count":integer}],"include_dietary":string[],"exclude_dietary":string[],"guest_count":integer|null,"occasion":string|null,"only_courses":boolean,"constraints":string[],"needs_clarification":boolean,"clarification_question":string|null}
  Rules:
  - Understand ordinary conversational English, synonyms, spelling variations and implied meal types.
  - "starters only", "only starters", "no mains or dessert" means courses contains Starter only and only_courses=true. Never add default courses when the user says only.
  - "Spanish tapas" means Spanish cuisine and a tapas/starter-style request. If no count is given, choose a modest default of 3 starter dishes.
  - "Italian dinner" defaults to 1 Starter, 1 Main and 1 Dessert. "Lunch" defaults to 1 Starter and 1 Main. "Breakfast" and "brunch" use their named course only.
  - If the user specifies quantities, preserve them exactly. Do not add courses.
  - Interpret dietary language precisely. "vegetarian" includes vegetarian and vegan; "vegan" is stricter; "no shellfish" belongs in exclude_dietary. "mostly vegetarian" should be represented as include_dietary ["vegetarian"] plus a constraint "prefer vegetarian; a minority of other dishes is acceptable".
  - "one vegetarian and one non-vegetarian main" means Main count 2 and include both dietary classes in constraints.
  - Extract guest count from "for six", "serves six", etc.
  - Cuisine is one concise cuisine label. Do not infer cuisine from a dish name.
  - If the user explicitly permits a fallback cuisine when the primary has too few matching recipes, return the primary in cuisine, the named alternatives in alternate_cuisines in order, and allow_cuisine_fallback=true. Do not add alternatives unless explicitly permitted. Preserve course-only and dietary constraints across all alternatives.
  - If the request lacks enough information to form a menu, set needs_clarification=true and ask one concise question.
  - Never output recipe names, recipe IDs, ingredients or methods. The app will select recipes from its own library.
  - Return valid JSON only, no markdown.`;
  try{
   let response:Response|null=null,raw="",lastError="",usedIntentModel="";
   const intentModels=["google/gemma-4-31b-it:free","google/gemma-4-26b-a4b-it:free","nvidia/nemotron-3.5-lightning:free"];
   for(const model of intentModels){
    if(!apiKey){lastError="OPENROUTER_API_KEY is not configured";break;}
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),5200);
    try{
     const attemptResponse=await fetch("https://openrouter.ai/api/v1/chat/completions",{method:"POST",signal:controller.signal,headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json","HTTP-Referer":"https://sunilbane19.github.io/CookingConfidential-staging/","X-Title":"Cooking Confidential Staging - Request Interpreter"},body:JSON.stringify({model,temperature:0.1,max_tokens:900,response_format:{type:"json_object"},messages:[{role:"system",content:system},{role:"user",content:prompt}]})});
     const attemptRaw=await attemptResponse.text();
     if(attemptResponse.ok){response=attemptResponse;raw=attemptRaw;usedIntentModel=model;break;}
     lastError="HTTP "+attemptResponse.status+": "+attemptRaw.slice(0,240);
    }catch(attemptError){lastError=String(attemptError);}
    finally{clearTimeout(timer);}
   }
   if(!response?.ok){
    console.warn("OpenRouter intent interpretation unavailable; using deterministic parser",lastError);
    const fallback=fallbackInterpret(prompt);
    if(!fallback)return reply({error:"I couldn't confidently interpret that request while the language service is unavailable. Please specify the courses you want, for example '3 Spanish starters only'.",code:"INTERPRETATION_FAILED",retryable:true},503);
    return reply({intent:fallback,diagnostics:{mode:"deterministic_fallback",model:null,reason:"OpenRouter unavailable"}},200);
   }
   const data=JSON.parse(raw);const content=data?.choices?.[0]?.message?.content;
   if(!content){const fallback=fallbackInterpret(prompt);if(fallback)return reply({intent:fallback,diagnostics:{mode:"deterministic_fallback",model:null,reason:"Empty model response"}},200);return reply({error:"The language model returned no interpretation. Please rephrase your request.",code:"EMPTY_INTERPRETATION",retryable:true},502);}
   const intent=JSON.parse(content);
   if(!Array.isArray(intent.courses)||intent.courses.length>8)return reply({error:"The request interpretation was incomplete. Please rephrase it.",code:"INVALID_INTENT",retryable:true},502);
   const normalized=intent.courses.map((x:any)=>({course:allowedCourses.has(clean(x.course))?clean(x.course):null,count:Math.max(1,Math.min(20,Number(x.count)||1))}));
   if(normalized.some((x:any)=>!x.course))return reply({error:"I couldn't identify the requested courses. Please rephrase your request.",code:"INVALID_COURSE",retryable:true},502);
   return reply({intent:{...intent,courses:normalized, cuisine:clean(intent.cuisine)||null,alternate_cuisines:Array.isArray(intent.alternate_cuisines)?intent.alternate_cuisines.map(clean):[],allow_cuisine_fallback:intent.allow_cuisine_fallback===true, include_dietary:Array.isArray(intent.include_dietary)?intent.include_dietary.map(clean):[],exclude_dietary:Array.isArray(intent.exclude_dietary)?intent.exclude_dietary.map(clean):[],guest_count:Number(intent.guest_count)||null,constraints:Array.isArray(intent.constraints)?intent.constraints.map(clean):[]},diagnostics:{mode:"intent_interpretation",model:data?.model||usedIntentModel}},200);
  }catch(error){console.error("Menu intent interpretation exception",String(error));const fallback=fallbackInterpret(prompt);if(fallback)return reply({intent:fallback,diagnostics:{mode:"deterministic_fallback",model:null,reason:"Model response could not be parsed"}},200);return reply({error:"I could not interpret that request. Please specify the courses you want.",code:"INTERPRETATION_FAILED",retryable:true},503);}
 }
 const recipes=Array.isArray(body?.recipes)?body.recipes.slice(0,1000):[];
 const safeRecipes=recipes.map((r:any)=>({id:Number(r.id),name:clean(r.name),cuisine:clean(r.cuisine),course:clean(r.course),recipe_type:clean(r.recipe_type),description:clean(r.description),servings:clean(r.servings),diet:Array.isArray(r.diet)?r.diet.slice(0,8):[],dietary_tags:Array.isArray(r.dietary_tags)?r.dietary_tags.slice(0,8):[],occasion:clean(r.occasion)})).filter((r:any)=>Number.isInteger(r.id)&&r.id>0&&r.name);
 const context=body?.context||{};
 const candidates=selectCandidates(safeRecipes,prompt,context);
 const current=body?.current_menu&&typeof body.current_menu==="object"?body.current_menu:null;
 const mode=body?.mode==="refine"?"refine":"build";
 const originalPrompt=clean(body?.original_prompt||prompt);
 const history=Array.isArray(body?.history)?body.history.slice(-6).map((m:any)=>({role:m?.role==="assistant"?"assistant":"user",content:String(m?.content||"").slice(0,5000)})):[];
 // Handle the common "replace AI suggestions with recipes from my collection" refinement deterministically.
 // This avoids another slow model round-trip and guarantees exact CC recipe IDs.
 const libraryOnlyRequest=mode==="refine" && /\b(remove|replace|swap|substitute|no)\b/i.test(prompt) && /\b(ai|suggestion|suggestions|generated)\b/i.test(prompt) && /\b(from|with|using|use)\s+(my\s+)?(cc|collection|recipe collection)\b/i.test(prompt);
 if(libraryOnlyRequest && current && Array.isArray(current.sections)){
  const revised=JSON.parse(JSON.stringify(current));
  const used=new Set(revised.sections.flatMap((s:any)=>(s.dishes||[]).filter((d:any)=>d.source==="library"&&Number(d.recipe_id)).map((d:any)=>Number(d.recipe_id))));
  const replacements:any[]=[];
  const courseAliases:any={starter:["starter","appetizer","appetiser"],main:["main","main course","mains","entree"],dessert:["dessert","sweet","pudding"],side:["side","accompaniment"],soup:["soup"],salad:["salad"],bread:["bread"]};
  const dietClass=(r:any)=>{
   const tags=[...(Array.isArray(r?.diet)?r.diet:[]),...(Array.isArray(r?.dietary_tags)?r.dietary_tags:[])].map((x:any)=>String(x).toLowerCase());
   if(tags.some((x:string)=>/(non.?veg|pescatarian|fish|shellfish|meat|chicken|beef|pork|lamb)/.test(x)))return "nonveg";
   if(tags.some((x:string)=>/(vegan|vegetarian)/.test(x)))return "veg";
   return "unknown";
  };
  const recipeById=new Map(safeRecipes.map((r:any)=>[r.id,r]));
  const bothMainTypes=/vegetarian/i.test(originalPrompt)&&/non.?vegetarian|non.?veg/i.test(originalPrompt);
  const keyCourse=(v:string)=>{const x=String(v||"").toLowerCase().trim();for(const [k,vals] of Object.entries(courseAliases)){if((vals as string[]).includes(x)||x.includes(k))return k;}return x;};
  for(const section of revised.sections){
   for(let i=0;i<(section.dishes||[]).length;i++){
    const oldDish=section.dishes[i];
    if(oldDish.source!=="ai")continue;
    const course=keyCourse(section.course);
    const terms=(String(oldDish.name||"")+" "+originalPrompt).toLowerCase().match(/[a-z]{3,}/g)||[];
    let requiredDiet="unknown";
    if(course==="main"&&bothMainTypes){
     const currentMainDiets=(section.dishes||[]).filter((d:any)=>d!==oldDish&&d.source==="library"&&Number(d.recipe_id)).map((d:any)=>dietClass(recipeById.get(Number(d.recipe_id))));
     if(currentMainDiets.includes("nonveg")&&!currentMainDiets.includes("veg"))requiredDiet="veg";
     else if(currentMainDiets.includes("veg")&&!currentMainDiets.includes("nonveg"))requiredDiet="nonveg";
    }
    const ranked=safeRecipes.filter((r:any)=>!used.has(r.id)&&(requiredDiet==="unknown"||dietClass(r)===requiredDiet)).map((r:any)=>{
     const rCourse=keyCourse(r.course||r.recipe_type);
     const courseMatch=rCourse===course||(course==="main"&&/(main|curry|rice|biryani|pasta|roast|grill)/i.test(rCourse));
     let score=courseMatch?100:0;
     const txt=[r.name,r.cuisine,r.course,r.recipe_type,r.description].join(" ").toLowerCase();
     for(const term of terms){if(!STOP.has(term)&&txt.includes(term))score+=term.length>6?2:1;}
     if(r.cuisine&&originalPrompt.toLowerCase().includes(r.cuisine.toLowerCase()))score+=12;
     return {r,score};
    }).filter((x:any)=>x.score>=60).sort((a:any,b:any)=>b.score-a.score||a.r.name.localeCompare(b.r.name));
    if(!ranked.length)return reply({error:"I couldn't find a suitable "+section.course+(requiredDiet==="veg"?" vegetarian":requiredDiet==="nonveg"?" non-vegetarian":"")+" recipe in your CC collection to replace "+oldDish.name+". The menu has not been changed. You can keep the AI suggestion or choose a recipe manually.",code:"NO_LIBRARY_REPLACEMENT",retryable:false},409);
    const chosen=ranked[0].r;used.add(chosen.id);
    section.dishes[i]={name:chosen.name,source:"library",recipe_id:chosen.id,description:chosen.description||"From your Cooking Confidential collection."};
    replacements.push({course:section.course,removed:oldDish.name,added:chosen.name,recipe_id:chosen.id});
   }
  }
  if(!replacements.length)return reply({error:"There are no AI suggestions in this menu to replace.",code:"NO_AI_SUGGESTIONS",retryable:false},409);
  revised.notes=[revised.notes,"Replaced AI suggestions with recipes from your CC collection."].filter(Boolean).join(" ");
  return reply({menu:revised,diagnostics:{mode:"library_refinement",replacements}},200);
 }
 const system=`You are the menu-planning assistant inside Cooking Confidential, a private recipe library. Build balanced, practical menus.

SOURCE PRIORITY:
1) Prefer dishes from the supplied user's CC recipe collection. Use an existing recipe only by returning its exact numeric recipe_id from the supplied list.
2) If the collection cannot satisfy a requested course or preference, fill only those gaps with fully specified AI-generated recipes. Mark source="ai".
3) Never invent an existing recipe ID. Do not use source="library" unless the recipe_id is present in the supplied list.
4) Clearly preserve requested course counts. Do not add extra dishes unless requested.
5) If cuisine is specified, honour it.
6) Balance flavours, textures, richness and cooking methods. Avoid repeating the same dominant ingredient, gravy style or starch. Consider workload and make-ahead suitability.
7) If guest count is provided, scale AI recipe ingredient quantities and servings appropriately. Existing recipes retain their original quantities; mention scaling in notes if needed.
8) AI dishes must include complete usable ingredients (array of strings with quantities) and clear step-by-step method (array of strings), plus description and cuisine. Do not fabricate recipe links.
9) Respond with JSON only, matching this shape:
{"name":"Short menu name","occasion":"optional","notes":"short menu-level notes","guest_count":number|null,"sections":[{"course":"Starter","dishes":[{"name":"Dish","source":"library","recipe_id":123,"description":"..."},{"name":"Dish","source":"ai","description":"...","cuisine":"...","ingredients":["..."],"method":["..."]}]}]}
Each requested course must be a separate section; dish counts must match the requested quantities. Include only fields relevant to each source. Keep AI recipes practical and complete.`;
 const modelCandidates=["google/gemma-4-31b-it:free","google/gemma-4-26b-a4b-it:free","nvidia/nemotron-3.5-lightning:free"];
 const compactCandidates=candidates.map((r:any)=>({id:r.id,name:r.name,cuisine:r.cuisine,course:r.course,recipe_type:r.recipe_type,description:r.description.slice(0,220),diet:r.diet,dietary_tags:r.dietary_tags}));
 const userMessage={prompt,current_menu:current,context,recipe_collection:compactCandidates,collection_size:safeRecipes.length,conversation:history};
 let lastFailure="The AI providers are busy. Please try again shortly.";
 let menu:any=null,usedModel="";
 for(const model of modelCandidates){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),14000);
  try{
   const response=await fetch("https://openrouter.ai/api/v1/chat/completions",{method:"POST",signal:controller.signal,headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json","HTTP-Referer":"https://sunilbane19.github.io/CookingConfidential-staging/","X-Title":"Cooking Confidential Staging"},body:JSON.stringify({model,temperature:0.2,max_tokens:5000,response_format:{type:"json_object"},messages:[{role:"system",content:system},{role:"user",content:JSON.stringify(userMessage)}]})});
   const raw=await response.text();
   if(!response.ok){
    console.error("Menu Builder model failed",{model,status:response.status,body:raw.slice(0,700)});
    lastFailure=response.status===429?"The selected free AI model is busy or rate-limited. Trying another model.":response.status===404?"The selected free AI model is temporarily unavailable. Trying another model.":"The AI provider returned HTTP "+response.status+". Trying another model.";
    continue;
   }
   let data:any;try{data=JSON.parse(raw)}catch{lastFailure="The AI provider returned an unreadable response.";continue}
   const choice=data?.choices?.[0]||{};
   const content=choice?.message?.content;
   if(!content){
    lastFailure=choice.finish_reason==="length"?"The AI response was cut short. Trying another model.":"The AI provider returned no menu content.";
    console.error("Menu Builder empty model response",{model,finish_reason:choice.finish_reason,usage:data?.usage});
    continue;
   }
   try{menu=JSON.parse(content)}catch{
    lastFailure="The AI response was not valid menu JSON. Trying another model.";
    console.error("Menu Builder invalid model JSON",{model,finish_reason:choice.finish_reason,content:String(content).slice(0,500)});
    continue;
   }
   if(!Array.isArray(menu?.sections)||!menu.sections.length){
    menu=null;lastFailure="The AI response did not contain a usable menu.";continue;
   }
   usedModel=model;
   break;
  }catch(error){
   lastFailure=error instanceof DOMException&&error.name==="AbortError"?"The AI model took too long. Trying another model.":"A temporary AI connection error occurred.";
   console.error("Menu Builder model request failed",{model,error:String(error)});
  }finally{clearTimeout(timer)}
 }
 if(!menu){
  return reply({error:"I couldn't build the menu because the available free AI models are currently busy or returned incomplete responses. Your recipe collection is unchanged. Please try again shortly.",code:"AI_MODELS_UNAVAILABLE",retryable:true},503);
 }
 console.log("Menu Builder completed",{model:usedModel,candidate_count:candidates.length,collection_size:safeRecipes.length});
 const idSet=new Set(candidates.map((r:any)=>r.id));
 for(const section of menu.sections){
  section.course=allowedCourses.has(clean(section.course))?clean(section.course):"Main";
  if(!Array.isArray(section.dishes))section.dishes=[];
  for(const dish of section.dishes){
   dish.name=clean(dish.name);
   if(dish.source==="library"){
    dish.recipe_id=Number(dish.recipe_id);
    if(!idSet.has(dish.recipe_id))return reply({error:"The AI returned a recipe outside the selected collection candidates. Please retry.",code:"UNKNOWN_RECIPE",retryable:true},502);
   }else{
    dish.source="ai";dish.recipe_id=null;dish.description=clean(dish.description);dish.cuisine=clean(dish.cuisine)||null;
    dish.ingredients=Array.isArray(dish.ingredients)?dish.ingredients.map(clean).filter(Boolean).slice(0,100):[];
    dish.method=Array.isArray(dish.method)?dish.method.map(clean).filter(Boolean).slice(0,40):[];
    if(!dish.name||dish.ingredients.length<2||!dish.method.length)return reply({error:"One of the suggested recipes was incomplete. Please regenerate the menu.",code:"INCOMPLETE_AI_RECIPE",retryable:true},502);
   }
  }
 }
 return reply({menu:{name:clean(menu.name)||"Your menu",occasion:clean(menu.occasion)||null,notes:clean(menu.notes)||null,guest_count:Number(context.guest_count)||Number(menu.guest_count)||null,sections:menu.sections},diagnostics:{collection_size:safeRecipes.length,candidates_sent:candidates.length,model:usedModel}},200);
});
