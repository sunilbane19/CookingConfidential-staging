import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,x-client-info,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS"};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...CORS,"Content-Type":"application/json"}});
const clean=(v:unknown)=>String(v??"").replace(/\s+/g," ").trim().slice(0,500);
const allowedCourses=new Set(["Starter","Main","Side","Dessert","Soup","Salad","Bread","Snack","Breakfast","Brunch"]);

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:CORS});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const auth=req.headers.get("Authorization");
 if(!auth)return reply({error:"Sign-in required"},401);
 const supabase=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_ANON_KEY")!,{global:{headers:{Authorization:auth}}});
 const {data:{user},error:userError}=await supabase.auth.getUser();
 if(userError||!user)return reply({error:"Your session has expired. Please sign in again."},401);
 const apiKey=Deno.env.get("OPENROUTER_API_KEY");
 if(!apiKey)return reply({error:"Menu Builder AI is not configured. Add OPENROUTER_API_KEY to the Supabase Edge Function secrets."},503);
 let body:any;try{body=await req.json()}catch{return reply({error:"Invalid request body."},400)}
 const prompt=clean(body?.prompt);
 if(!prompt)return reply({error:"Please describe the menu you want."},400);
 const recipes=Array.isArray(body?.recipes)?body.recipes.slice(0,1000):[];
 const safeRecipes=recipes.map((r:any)=>({id:Number(r.id),name:clean(r.name),cuisine:clean(r.cuisine),course:clean(r.course),recipe_type:clean(r.recipe_type),description:clean(r.description),servings:clean(r.servings),diet:Array.isArray(r.diet)?r.diet.slice(0,8):[],dietary_tags:Array.isArray(r.dietary_tags)?r.dietary_tags.slice(0,8):[],occasion:clean(r.occasion)})).filter((r:any)=>Number.isInteger(r.id)&&r.id>0&&r.name);
 const current=body?.current_menu&&typeof body.current_menu==="object"?body.current_menu:null;
 const history=Array.isArray(body?.history)?body.history.slice(-8).map((m:any)=>({role:m?.role==="assistant"?"assistant":"user",content:String(m?.content||"").slice(0,12000)})):[];
 const context=body?.context||{};
 const system=`You are the menu-planning assistant inside Cooking Confidential, a private recipe library. Build balanced, practical menus.

SOURCE PRIORITY:
1) Prefer dishes from the supplied user's CC recipe collection. Use an existing recipe only by returning its exact numeric recipe_id from the supplied list.
2) If the collection cannot satisfy a requested course or preference, fill only those gaps with fully specified AI-generated recipes. Mark source="ai".
3) Never invent an existing recipe ID. Do not use source="library" unless the recipe_id is present in the supplied list.
4) Clearly preserve requested course counts. Do not add extra dishes unless requested.
5) If cuisine is specified, honour it. If not, choose a coherent cuisine or combination based on the occasion and seasonal produce.
6) For seasonality, context region is India and current month is supplied. Use seasonally plausible Indian produce; do not overstate exact local availability.
7) Balance flavours, textures, richness and cooking methods. Avoid repeating the same dominant ingredient, gravy style or starch across dishes. Consider workload and make-ahead suitability.
8) If guest count is provided, scale AI recipe ingredient quantities and servings appropriately. Existing recipes retain their original quantities; mention scaling in notes if needed.
9) AI dishes must include complete usable ingredients (array of strings with quantities) and clear step-by-step method (array of strings), plus description and cuisine. Do not fabricate recipe links.
10) Respond with JSON only, matching this shape:
{
 "name":"Short menu name",
 "occasion":"optional",
 "notes":"short menu-level notes",
 "guest_count": number|null,
 "sections":[
  {"course":"Starter","dishes":[
   {"name":"Dish","source":"library","recipe_id":123,"description":"..."},
   {"name":"Dish","source":"ai","description":"...","cuisine":"...","ingredients":["..."],"method":["..."]}
  ]}
 ]
}
Each requested course must be a separate section; dishes array counts must match the user's requested quantities. Include only fields relevant to each source. Keep AI recipes practical and complete.`;
 const userMessage={prompt,current_menu:current,context,recipe_collection:safeRecipes,conversation:history};
 try{
  const response=await fetch("https://openrouter.ai/api/v1/chat/completions",{method:"POST",headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json","HTTP-Referer":"https://sunilbane19.github.io/CookingConfidential-staging/","X-Title":"Cooking Confidential Staging"},body:JSON.stringify({model:"openrouter/free",temperature:0.35,response_format:{type:"json_object"},messages:[{role:"system",content:system},{role:"user",content:JSON.stringify(userMessage)}]})});
  const raw=await response.text();
  if(!response.ok){console.error("Menu Builder provider error",response.status,raw.slice(0,1200));return reply({error:"The menu service could not complete the request. Please try again shortly."},502)}
  const data=JSON.parse(raw),content=data?.choices?.[0]?.message?.content;
  if(!content)return reply({error:"The menu service returned an empty response. Please try again."},502);
  const menu=JSON.parse(content);
  if(!Array.isArray(menu.sections)||!menu.sections.length)return reply({error:"The menu service did not return a usable menu."},502);
  const idSet=new Set(safeRecipes.map((r:any)=>r.id));
  for(const section of menu.sections){
   section.course=allowedCourses.has(clean(section.course))?clean(section.course):"Main";
   if(!Array.isArray(section.dishes))section.dishes=[];
   for(const dish of section.dishes){
    dish.name=clean(dish.name);
    if(dish.source==="library"){
     dish.recipe_id=Number(dish.recipe_id);
     if(!idSet.has(dish.recipe_id))return reply({error:"The menu service returned a recipe that is not in your collection. Please try again."},502);
    }else{
     dish.source="ai";dish.recipe_id=null;
     dish.description=clean(dish.description);
     dish.cuisine=clean(dish.cuisine)||null;
     dish.ingredients=Array.isArray(dish.ingredients)?dish.ingredients.map(clean).filter(Boolean).slice(0,100):[];
     dish.method=Array.isArray(dish.method)?dish.method.map(clean).filter(Boolean).slice(0,40):[];
     if(!dish.name||dish.ingredients.length<2||!dish.method.length)return reply({error:"One of the suggested recipes was incomplete. Please ask CC to regenerate the menu."},502);
    }
   }
  }
  return reply({menu:{name:clean(menu.name)||"Your menu",occasion:clean(menu.occasion)||null,notes:clean(menu.notes)||null,guest_count:Number(context.guest_count)||Number(menu.guest_count)||null,sections:menu.sections}});
 }catch(error){console.error("Menu Builder error",error);return reply({error:"Could not build the menu. Please try again."},500)}
});
