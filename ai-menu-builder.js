import { supabase } from './auth-client.js?v=1.0.2';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean=s=>String(s??'').trim();
let recipes=[],dialog=null,state={prompt:'',menu:null,history:[],busy:false};

function addStyles(){
 if(document.querySelector('#ccAiMenuStyles'))return;
 const style=document.createElement('style');style.id='ccAiMenuStyles';style.textContent=`
 #ccAiMenuDialog{width:min(900px,96vw);max-width:900px;max-height:94vh;border:0;border-radius:16px;padding:0;background:var(--card);color:var(--ink);box-shadow:0 20px 70px #0003}
 #ccAiMenuDialog::backdrop{background:#211a16a6}
 .cc-ai-menu-shell{padding:26px 30px;max-height:94vh;overflow:auto}
 .cc-ai-menu-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}
 .cc-ai-menu-head h2{margin:3px 0 8px;font:normal 30px Georgia,serif}
 .cc-ai-menu-close{border:0;background:transparent;font-size:25px;cursor:pointer;color:var(--muted)}
 .cc-ai-menu-prompt{width:100%;min-height:105px;border:1px solid var(--line);border-radius:11px;padding:13px;font:15px/1.5 Arial;resize:vertical;background:#fff;color:#29231e}
 .cc-ai-menu-meta{display:grid;grid-template-columns:2fr 1fr 1fr;gap:10px;margin:12px 0}
 .cc-ai-menu-meta label{font:12px Arial;color:var(--muted)}
 .cc-ai-menu-meta input{display:block;width:100%;margin-top:5px;box-sizing:border-box;border:1px solid var(--line);border-radius:8px;padding:10px;font:14px Arial;background:#fff;color:#29231e}
 .cc-ai-menu-controls{display:flex;gap:9px;align-items:center;flex-wrap:wrap;margin:12px 0 18px}
 .cc-ai-menu-controls button{min-height:40px}
 .cc-ai-menu-result{border:1px solid var(--line);border-radius:12px;padding:16px;margin:14px 0;background:#fff}
 .cc-ai-menu-course{font:700 12px Arial;letter-spacing:1px;text-transform:uppercase;color:var(--accent);margin:0 0 10px;text-align:center}
 .cc-ai-menu-dish{padding:11px 0;border-top:1px solid #eee8df}
 .cc-ai-menu-dish:first-of-type{border-top:0}
 .cc-ai-menu-dish strong{font:600 16px Georgia,serif}
 .cc-ai-menu-dish p{margin:5px 0;color:#6d655d;font:13px/1.45 Arial}
 .cc-ai-menu-source{display:inline-block;font:10px Arial;letter-spacing:.5px;text-transform:uppercase;padding:4px 7px;border-radius:20px;margin-left:7px;background:#f2eee7;color:#655b50}
 .cc-ai-menu-source.ai{background:#f7eadc;color:#94531f}
 .cc-ai-menu-chat{display:grid;gap:8px;margin-top:14px}
 .cc-ai-menu-chat-row{padding:9px 11px;border-radius:9px;background:#f6f2eb;font:13px/1.45 Arial}
 .cc-ai-menu-chat-row.user{background:#f4e9e3}
 .cc-ai-menu-hint{font:12px/1.45 Arial;color:var(--muted);margin:8px 0}
 .cc-ai-menu-status{font:13px Arial;color:var(--muted);min-height:18px}
 @media(max-width:650px){.cc-ai-menu-shell{padding:20px 15px}.cc-ai-menu-meta{grid-template-columns:1fr 1fr}.cc-ai-menu-meta label:first-child{grid-column:1/-1}.cc-ai-menu-head h2{font-size:25px}}
 `;document.head.appendChild(style);
}

function renderDialog(){
 dialog=document.querySelector('#ccAiMenuDialog');
 if(!dialog){dialog=document.createElement('dialog');dialog.id='ccAiMenuDialog';document.body.appendChild(dialog)}
 dialog.innerHTML=`<div class="cc-ai-menu-shell">
  <div class="cc-ai-menu-head"><div><p class="eyebrow">COOKING CONFIDENTIAL · MENU BUILDER</p><h2>Build a menu</h2><p class="small-note">Describe the menu you have in mind. CC will look in your recipe collection first and use AI suggestions only to fill gaps.</p></div><button class="cc-ai-menu-close" type="button" aria-label="Close">×</button></div>
  <label for="ccAiMenuPrompt"><strong>What would you like to serve?</strong></label>
  <textarea id="ccAiMenuPrompt" class="cc-ai-menu-prompt" placeholder="e.g. A dinner menu with 1 starter, 2 mains and 1 dessert. Indian cuisine, one vegetarian and one non-vegetarian main. Seasonal ingredients."></textarea>
  <div class="cc-ai-menu-meta">
   <label>Menu name<input id="ccAiMenuName" placeholder="Suggested after menu is built"></label>
   <label>Date<input id="ccAiMenuDate" type="date"></label>
   <label>Guests<input id="ccAiMenuGuests" type="number" min="1" max="100" placeholder="Optional"></label>
  </div>
  <div class="cc-ai-menu-controls"><button class="primary" id="ccAiMenuGenerate" type="button">Build menu</button><span class="cc-ai-menu-status" id="ccAiMenuStatus"></span></div>
  <div id="ccAiMenuOutput"></div>
  <div id="ccAiMenuRefine" hidden>
   <label for="ccAiMenuFollowup"><strong>Refine this menu</strong></label>
   <textarea id="ccAiMenuFollowup" class="cc-ai-menu-prompt" style="min-height:68px" placeholder="e.g. Replace the starter with something lighter and make the mains less similar."></textarea>
   <div class="cc-ai-menu-controls"><button class="secondary" id="ccAiMenuRevise" type="button">Update menu</button><button class="primary" id="ccAiMenuSave" type="button">Save menu to CC</button></div>
  </div>
  <div id="ccAiMenuChat" class="cc-ai-menu-chat"></div>
 </div>`;
 dialog.querySelector('.cc-ai-menu-close').onclick=()=>dialog.close();
 dialog.querySelector('#ccAiMenuGenerate').onclick=()=>generate(false);
 dialog.querySelector('#ccAiMenuRevise').onclick=()=>generate(true);
 dialog.querySelector('#ccAiMenuSave').onclick=saveMenu;
 dialog.querySelector('#ccAiMenuPrompt').value=state.prompt;
 dialog.querySelector('#ccAiMenuName').value=state.menu?.name||'';
 dialog.querySelector('#ccAiMenuDate').value=state.menu?.date||'';
 dialog.querySelector('#ccAiMenuGuests').value=state.menu?.guest_count||'';
 if(state.menu)renderMenu();
 if(!dialog.open)dialog.showModal();
}

function menuMarkup(menu){
 return (menu.sections||[]).map(section=>`<section class="cc-ai-menu-result"><h3 class="cc-ai-menu-course">${esc(section.course)}</h3>${(section.dishes||[]).map(d=>`<div class="cc-ai-menu-dish"><strong>${esc(d.name)}</strong><span class="cc-ai-menu-source ${d.source==='ai'?'ai':''}">${d.source==='ai'?'AI suggestion':'From your collection'}</span>${d.description?'<p>'+esc(d.description)+'</p>':''}${d.source==='ai'?'<p class="cc-ai-menu-hint">When saved, CC creates a private recipe entry for this suggestion and links it to the menu. You can then open it to review or complete its ingredients and method.</p>':''}</div>`).join('')}</section>`).join('');
}
function renderMenu(){
 const out=dialog.querySelector('#ccAiMenuOutput');if(!out||!state.menu)return;
 out.innerHTML='<h3 style="font:normal 22px Georgia,serif;margin:18px 0 8px">'+esc(state.menu.name||'Suggested menu')+'</h3>'+menuMarkup(state.menu);
 dialog.querySelector('#ccAiMenuRefine').hidden=false;
 dialog.querySelector('#ccAiMenuName').value=state.menu.name||'';
 dialog.querySelector('#ccAiMenuGuests').value=state.menu.guest_count||dialog.querySelector('#ccAiMenuGuests').value||'';
}
function setBusy(value,message=''){
 state.busy=value;
 dialog.querySelectorAll('#ccAiMenuGenerate,#ccAiMenuRevise,#ccAiMenuSave').forEach(b=>b.disabled=value);
 dialog.querySelector('#ccAiMenuStatus').textContent=message;
}
async function loadRecipes(){
 const {data,error}=await supabase.from('cc_recipes').select('id,name,description,cuisine,country,region,course,recipe_type,servings,diet,dietary_tags,occasion,ingredients,method').order('name').limit(1000);
 if(error)throw new Error(error.message);
 recipes=data||[];
}
async function generate(isRevision){
 const prompt=clean(dialog.querySelector(isRevision?'#ccAiMenuFollowup':'#ccAiMenuPrompt').value);
 if(!prompt)return dialog.querySelector(isRevision?'#ccAiMenuFollowup':'#ccAiMenuPrompt').focus();
 if(!isRevision){state.history=[];state.menu=null;state.prompt=prompt}
 state.history.push({role:'user',content:prompt});
 setBusy(true,isRevision?'Refining your menu…':'Searching your collection and building your menu…');
 try{
  if(!recipes.length)await loadRecipes();
  const {data:{session}}=await supabase.auth.getSession();
  if(!session?.access_token)throw new Error('Your session has expired. Please sign in again.');
  const {data,error}=await supabase.functions.invoke('cc-menu-builder-staging',{body:{
    prompt,
    mode:isRevision?'refine':'build',
    original_prompt:state.prompt,
    current_menu:state.menu,
    history:state.history.slice(-8),
    recipes:recipes.map(r=>({id:r.id,name:r.name,cuisine:r.cuisine,course:r.course,recipe_type:r.recipe_type,description:r.description,servings:r.servings,diet:r.diet,dietary_tags:r.dietary_tags,occasion:r.occasion})),
    context:{month:new Date().getMonth()+1,year:new Date().getFullYear(),region:'India',guest_count:Number(dialog.querySelector('#ccAiMenuGuests').value)||null}
  }});
  if(error){
   let detail=data?.error||'';
   try{
    if(!detail&&error.context&&typeof error.context.json==='function'){
     const payload=await error.context.clone().json();
     detail=payload?.error||payload?.message||'';
    }
   }catch(_){}
   if(!detail)detail=error.message||'Menu generation failed.';
   throw new Error(detail);
  }
  const result=data?.menu||data;
  if(!Array.isArray(result.sections)||!result.sections.length)throw new Error('The menu response was incomplete. Please try again with a clearer request.');
  state.menu=result;
  state.history.push({role:'assistant',content:JSON.stringify(result)});
  renderMenu();
  dialog.querySelector('#ccAiMenuFollowup').value='';
  dialog.querySelector('#ccAiMenuChat').innerHTML=state.history.filter(x=>x.role==='user').map(x=>'<div class="cc-ai-menu-chat-row user"><strong>You:</strong> '+esc(x.content)+'</div>').join('');
  setBusy(false,'Menu ready to review.');
 }catch(error){
  state.history.pop();
  setBusy(false,error.message||'Could not build menu.');
 }
}
async function saveMenu(){
 if(!state.menu)return;
 const name=clean(dialog.querySelector('#ccAiMenuName').value)||clean(state.menu.name)||'New menu';
 const date=dialog.querySelector('#ccAiMenuDate').value||null;
 const guests=Number(dialog.querySelector('#ccAiMenuGuests').value)||null;
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return window.ccShowError?.('Please sign in again.','Sign-in required');
 setBusy(true,'Saving AI recipes and menu…');
 const inserted=[];
 try{
  const blocks=[],menuRows=[];let order=0;
  for(const section of state.menu.sections){
   blocks.push({type:'line',html:'<h3>'+esc(section.course)+'</h3>'});
   for(const dish of section.dishes||[]){
    let recipeId=Number(dish.recipe_id)||null;
    if(dish.source==='ai'){
     const recipe={
      name:clean(dish.name),description:clean(dish.description)||null,cuisine:clean(dish.cuisine)||null,
      course:clean(section.course)||null,recipe_type:'Dish',ingredients:Array.isArray(dish.ingredients)?dish.ingredients:[],
      method:Array.isArray(dish.method)?dish.method.join('\n'):String(dish.method||''),
      servings:guests?String(guests):null,source_type:'ai_menu_builder',source_title:'AI-generated menu suggestion',
      visibility:'private',created_by:user.id
     };
     const ins=await supabase.from('cc_recipes').insert(recipe).select('id').single();
     if(ins.error)throw new Error('Could not save "'+recipe.name+'": '+ins.error.message);
     recipeId=Number(ins.data.id);inserted.push(recipeId);
    }
    if(!recipeId)throw new Error('A menu dish is missing its recipe link: '+clean(dish.name));
    const href='#recipe-'+recipeId;
    blocks.push({type:'line',html:'<p><a href="'+href+'" data-recipe-id="'+recipeId+'">'+esc(dish.name)+'</a></p>'});
    menuRows.push({recipe_id:recipeId,section:section.course,sort_order:order++,custom_label:null});
   }
  }
  const documentData={version:1,blocks};
  const menuPayload={name,menu_date:date,guest_count:guests,occasion:clean(state.menu.occasion)||null,notes:clean(state.menu.notes)||null,content:JSON.stringify(documentData),document:documentData,visibility:'private',created_by:user.id,status:'published',menu_type:'recipe'};
  const created=await supabase.from('cc_menus').insert(menuPayload).select('id').single();
  if(created.error)throw new Error('Could not save menu: '+created.error.message);
  const menuId=Number(created.data.id);
  const rows=menuRows.map(r=>({...r,menu_id:menuId}));
  const links=await supabase.from('cc_menu_items').insert(rows);
  if(links.error){await supabase.from('cc_menus').delete().eq('id',menuId);throw new Error('Menu was created but its recipe links could not be saved: '+links.error.message)}
  await window.ccReloadMenus?.();
  dialog.close();
  window.ccMenuEditor?.showMenu?.({id:menuId,name,menu_date:date,occasion:state.menu.occasion||null,guest_count:guests,document:documentData,content:JSON.stringify(documentData)});
 }catch(error){
  // Generated recipes are intentionally retained if the menu save fails, so no reviewed recipe content is lost.
  window.ccShowError?.(error.message||'Could not save menu.','Menu save failed');
 }finally{setBusy(false,'')}
}
function addButton(){
 const head=document.querySelector('#content .section-head');
 if(!head||!head.querySelector('h2')?.textContent.includes('Your menus'))return;
 if(document.querySelector('#ccAiMenuBuildButton'))return;
 const button=document.createElement('button');button.id='ccAiMenuBuildButton';button.className='primary';button.type='button';button.textContent='✦ Build menu with AI';button.style.margin='0 0 16px';
 button.onclick=async()=>{
  state={prompt:'',menu:null,history:[],busy:false};
  try{await loadRecipes();renderDialog()}catch(e){window.ccShowError?.(e.message,'Could not load recipe collection')}
 };
 head.insertAdjacentElement('afterend',button);
}
addStyles();
const observer=new MutationObserver(addButton);observer.observe(document.body,{subtree:true,childList:true});
addButton();
