/* Bravo Wallet Transfer Analysis Board
 * All visualization URLs below come from user-provided Tableau Public embed snippets.
 * Customer behaviour tab uses user-provided GitHub image links.
 */
import { TableauEventType, FilterUpdateType } from 'https://public.tableau.com/javascripts/api/tableau.embedding.3.latest.min.js';

const ROOT = 'https://public.tableau.com/views/wallet_transfer/';
const FILTER_FIELDS = {
  service: ['Transfer Type', 'Service Filter', 'Service', 'Service Type', 'Service Filter', 'Services', 'Service Type', 'Service type', 'SERVICE', 'service', 'service_type'],
  wallet: ['Wallet Class', 'Wallet class', 'account_class', 'Account Class', 'Account class', 'wallet_class', 'WalletClass', 'wallet class', 'AccountClass', 'ACCOUNT_CLASS', 'Class', 'class'],
  transactionDate: ['Tran Date'],
  registrationDate: ['Tran Date'],
  customerDate: ['Tran Date'],
};

const VIEWS = [
  {id:'s1',tab:'services',container:'service-kpis',sheet:'TransactionsamountSDG',title:'Transactions Amount (SDG)',description:'Value of wallet transfer service transactions',height:195,date:'transactionDate',category:'service'},
  {id:'s2',tab:'services',container:'service-kpis',sheet:'Transactionscount',title:'Total Transactions Count',description:'Number of transactions across services',height:195,date:'transactionDate',category:'service'},
  {id:'s3',tab:'services',container:'service-kpis',sheet:'AverageticketSDG',title:'Average Ticket (SDG)',description:'Average transaction value',height:195,date:'transactionDate',category:'service'},
  {id:'s4',tab:'services',container:'service-composition',sheet:'ServiceShareofValue',title:'Service Share of Value',description:'Relative contribution of each service to transaction value · comparison view',height:440,date:'transactionDate',category:'service',wide:true},
  {id:'s5',tab:'services',container:'service-trends',sheet:'Servicesdailytotals',title:'Services Daily Totals',description:'Daily transaction performance by service',height:470,date:'transactionDate',category:'service',wide:true},
  {id:'s6',tab:'services',container:'service-trends',sheet:'Servicetransactionsperday',title:'Service Transactions per Day',description:'Daily transaction count by service',height:470,date:'transactionDate',category:'service',wide:true},
  {id:'c0',tab:'customers',container:'customer-overview',sheet:'CustomersinextractNov',title:'All Active Customers',description:'Customers included in the Tableau extract · snapshot metric',height:195,date:'customerDate',category:'wallet'},
  {id:'c1',tab:'customers',container:'customer-overview',sheet:'NewlyRegistered',title:'Newly Registered',description:'New customer registrations',height:195,date:'registrationDate',category:'wallet'},
  {id:'c2',tab:'customers',container:'customer-activity',sheet:'Activeusersbyday',title:'Active Users by Day',description:'Daily active customers',height:410,date:'transactionDate',category:'wallet',wide:true},
  {id:'c3',tab:'customers',container:'customer-classes',sheet:'Walletclassmixallcustomers',title:'Wallet Class Mix (All Customers)',description:'Distribution of the overall customer base · comparison view',height:400,date:'customerDate',category:'wallet'},
  {id:'c4',tab:'customers',container:'customer-classes',sheet:'WalletClassShareoftransactions',title:'Wallet Class Share of Transaction Value',description:'Value contribution by wallet class · comparison view',height:400,date:'transactionDate',category:'wallet'},
  {id:'c5',tab:'customers',container:'customer-location',sheet:'Customersbystate',title:'Customers by State',description:'Customer distribution by location',height:480,date:'customerDate',category:'wallet'},
  {id:'c6',tab:'customers',container:'customer-overview',sheet:'Unknownstate',title:'Unknown State',description:'Customers with missing or unknown state information',height:195,date:'customerDate',category:'wallet'},
];

const state = {tab:'services',from:null,to:null,service:[],wallet:[],generation:0,editedDate:false};
const mounted = new Map();
const categoryDomainLoaded = { service: false, wallet: false };
let minDataDate=null,maxDataDate=null;
const preferredDateField='Tran Date';
const $ = id => document.getElementById(id);
const dateLabel = v => new Date(`${v}T12:00:00`).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
const htmlEscape = v => String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalize = v => String(v||'').trim().toLowerCase().replace(/\s+/g,' ');
const friendly = e => String(e?.message||e||'Filter rejected').replace(/\s+/g,' ').slice(0,140);
const serviceOptions=['NFC','QR','WALLETTRANSFER','CASH_CODE'];
const isEmployee=v=>/employ|staff/i.test(v);
const walletDomain=new Set();
const canonicalWalletOrder = ['Standard','Silver','Gold Plus','Agent','Merchant','Pos','POS'];

function makeCards(){
  for(const view of VIEWS){
    const card=document.createElement('article');
    card.className='chart-card'+(view.wide?' wide':'');
    card.id=`card-${view.id}`;
    card.style.setProperty('--viz-height',`${view.height}px`);
    const url=ROOT+encodeURIComponent(view.sheet);
    card.innerHTML=`<div class="chart-head"><div><h4 class="chart-title">${htmlEscape(view.title)}</h4><p class="chart-description">${htmlEscape(view.description)}</p></div><span class="chart-num">${htmlEscape(view.id.toUpperCase())}</span></div><div class="chart-body" id="body-${view.id}"><div class="chart-placeholder">Loading Tableau...</div></div><div class="chart-foot" ><span class="chart-status" id="status-${view.id}"><span class="status-text">Loading</span></span><a href="${url}" target="_blank" rel="noopener noreferrer">Open on Tableau</a></div>`;
    $(view.container).appendChild(card);
  }
}

function setStatus(view,text,isError=false){
  const el=$(`status-${view.id}`);
  el.className='chart-status '+(isError?'warning':'ready');
  el.querySelector('.status-text').textContent=text;
  el.title=text;
}
function toUTCDate(s,dayAfter=false){const [y,m,d]=s.split('-').map(Number);return new Date(Date.UTC(y,m-1,d+(dayAfter?1:0)));}
function getWorksheets(viz){const sheet=viz.workbook?.activeSheet; if(!sheet) return []; return sheet.sheetType==='worksheet'?[sheet]:[...(sheet.worksheets||[])];}
async function availableFilters(ws){try{return await ws.getFiltersAsync();}catch{return [];}}
function prioritizeNames(filters,candidates){
  const names=filters.map(f=>f.fieldName).filter(Boolean);
  const exact=candidates.filter(c=>names.includes(c));
  const normalized=candidates.filter(c=>!exact.includes(c)&&names.some(n=>normalize(n)===normalize(c)));
  const other=candidates.filter(c=>!exact.includes(c)&&!normalized.includes(c));
  return [...new Set([...exact,...normalized,...other])];
}
async function applyFirst(ws,candidates,action){
  const filters=await availableFilters(ws); const errors=[];
  for(const field of prioritizeNames(filters,candidates)){
    try{await action(field); return {ok:true,field};}
    catch(e){errors.push(`${field}: ${friendly(e)}`);}
  }
  return {ok:false,error:errors[0]||'No matching field'};
}
// Map the menu's four service groups to the actual published Tableau member values.
function serviceGroup(value){
  const key=String(value??'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(/^(NFC|NFCTRANSFER|NFCPAYMENT)$/.test(key))return 'NFC';
  if(/^(QR|QRPAY|QRPAYMENT|QRTRANSFER|QRCODE|QRCODEPAYMENT)$/.test(key))return 'QR';
  if(/^(WALLETTRANSFER|WALLET|WALLETTOWALLET)$/.test(key))return 'WALLETTRANSFER';
  if(/CASHCODE/.test(key))return 'CASH_CODE';
  return null;
}
function serviceDomainValues(domain){
  return (domain?.values||[]).map(v=>({raw:String(v.value??v.formattedValue??''),label:String(v.formattedValue??v.value??'')})).filter(v=>v.raw);
}
function serviceMemberGroup(v){return serviceGroup(v.raw)||serviceGroup(v.label);}
async function applyServiceFilter(ws,selected,previousField){
  const filters=await availableFilters(ws);
  const names=await customerFieldNames(ws);
  const preferred=['Services','Service','Service Type','Transfer Type','Service Filter','tran_description','Tran Description',...FILTER_FIELDS.service];
  const candidates=[...new Set([...preferred.flatMap(n=>[...filters.map(f=>f.fieldName),...names].filter(x=>normalize(x)===normalize(n))),...preferred])];
  const errors=[];
  if(!selected.length||serviceOptions.every(group=>selected.includes(group))){
    if(previousField){try{await ws.clearFilterAsync(previousField);return {ok:true,field:null};}catch(e){return {ok:false,error:friendly(e)};}}
    return {ok:true,field:null,skipped:true};
  }
  // Try the published field first, with aliases resolved from its full domain.
  for(const field of candidates){
    const existing=filters.find(f=>normalize(f.fieldName)===normalize(field));
    let members=[],completeDomain=false;
    if(existing?.getDomainAsync){try{members=serviceDomainValues(await existing.getDomainAsync());completeDomain=members.length>0;}catch{}}
    if(!members.length){
      try{
        const data=await ws.getSummaryDataAsync({maxRows:10000,ignoreAliases:false});
        const index=(data.columns||[]).findIndex(c=>normalize(c.fieldName??c.caption)===normalize(field));
        if(index>=0)members=serviceDomainValues({values:(data.data||[]).map(row=>row[index]).filter(Boolean)});
      }catch{}
    }
    const matched=members.filter(v=>selected.includes(serviceMemberGroup(v)));
    if(completeDomain&&!selected.every(group=>matched.some(v=>serviceMemberGroup(v)===group))){
      errors.push(field+': selected service not exposed');continue;
    }
    const fallback=normalize(field).replace(/[^a-z]/g,'')==='trandescription' ? selected.flatMap(v=>({NFC:['NFC_TRANSFER'],QR:['QRPAY'],WALLETTRANSFER:['WALLETTRANSFER'],CASH_CODE:['GENERATE_CASH_CODE','REDEEM_CASH_CODE']})[v]||[v]) : selected;
    const values=[...new Set(selected.every(group=>matched.some(v=>serviceMemberGroup(v)===group))?matched.map(v=>v.label||v.raw):fallback)];
    try{
      await ws.applyFilterAsync(field,values,FilterUpdateType.Replace);
      const applied=(await ws.getFiltersAsync()).find(f=>normalize(f.fieldName)===normalize(field));
      if(!applied||!Array.isArray(applied.appliedValues))throw Error('Tableau did not expose the applied filter');
      const actual=serviceDomainValues({values:applied.appliedValues});
      if(applied.isAllSelected===true||!values.every(v=>actual.some(a=>normalize(a.raw)===normalize(v)||normalize(a.label)===normalize(v)))||actual.some(a=>!selected.includes(serviceMemberGroup(a))))throw Error('Tableau did not accept the requested services');
      if(previousField&&normalize(previousField)!==normalize(field))await ws.clearFilterAsync(previousField);
      return {ok:true,field:applied.fieldName||field};
    }catch(e){
      errors.push(field+': '+friendly(e));
      if(normalize(field)!==normalize(previousField)){try{await ws.clearFilterAsync(field);}catch{}}
    }
  }
  return {ok:false,error:errors[0]||'No compatible service field exposed'};
}
function buildWalletOptions(values){
  const map = new Map();
  values.forEach(v=>{ if(v && v!=='(All)' && !isEmployee(v)){ const key=normalize(v); if(!map.has(key)) map.set(key,v); } });
  const preferred=[];
  canonicalWalletOrder.forEach(v=>{ const found=[...map.entries()].find(([k,val])=>k===normalize(v)); if(found){ preferred.push(found[1]); map.delete(found[0]); } });
  const remaining=[...map.values()].sort((a,b)=>a.localeCompare(b));
  return ['all', ...preferred, ...remaining];
}
function resetSelectOptions(select, values, allLabel){
  const previous=new Set([...select.selectedOptions].map(o=>o.value).filter(v=>v!=='all'));
  select.replaceChildren(...values.filter(v=>v!=='all').map(v=>new Option(v,v,false,previous.has(v))));
  renderMultiSelect(select.id==='service-filter'?'service':'wallet');
}
function getSelections(kind){return [...$(kind==='service'?'service-filter':'class-filter').selectedOptions].map(o=>o.value).filter(v=>v!=='all');}
function renderMultiSelect(kind){
  const select=$(kind==='service'?'service-filter':'class-filter');
  const host=$(kind==='service'?'service-multi':'class-multi');
  const title=kind==='service'?'services':'wallet classes';
  const options=[...select.options].filter(o=>o.value!=='all');
  const old=host.querySelector('details');
  const wasOpen=old?.open||false, oldSearch=old?.querySelector('.multi-search')?.value||'';
  const oldScroll=old?.querySelector('.multi-items')?.scrollTop||0;
  host.replaceChildren();
  const details=document.createElement('details');details.open=wasOpen;
  const summary=document.createElement('summary');summary.className='multi-summary';
  const summaryText=document.createElement('span');summaryText.className='multi-summary-text';
  const count=document.createElement('span');count.className='multi-count';
  const icon=document.createElement('span');icon.className='filter-symbol';
  const paths=kind==='service'?'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>':'<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 9h18M15 13h6v4h-6a2 2 0 0 1 0-4Z"/>';
  icon.innerHTML='<svg class="filter-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths+'</svg>';
  summary.title=kind==='service'?'Service type':'Wallet class';
  summaryText.classList.add('filter-sr');
  summary.append(icon,summaryText,count);details.append(summary);
  const menu=document.createElement('div');menu.className='multi-menu';
  const search=document.createElement('input');search.type='search';search.className='multi-search';
  search.placeholder=`Search ${title}…`;search.setAttribute('aria-label',`Search ${title}`);search.value=oldSearch;
  const toolbar=document.createElement('div');toolbar.className='multi-toolbar';
  const selectAll=document.createElement('button');selectAll.type='button';selectAll.textContent='Select all';
  const clear=document.createElement('button');clear.type='button';clear.textContent='Clear';
  toolbar.append(selectAll,clear);
  const items=document.createElement('div');items.className='multi-items';
  const footer=document.createElement('div');footer.className='multi-footer';
  const status=document.createElement('span');
  const done=document.createElement('button');done.type='button';done.textContent='Done';
  done.addEventListener('click',()=>{details.open=false;summary.focus();});
  footer.append(status,done);
  const rows=options.map(option=>{
    const row=document.createElement('label');row.className='multi-option';
    const tick=document.createElement('input');tick.type='checkbox';tick.checked=option.selected;tick.value=option.value;
    const name=document.createElement('span');name.textContent=option.text;
    row.append(tick,name);items.append(row);
    tick.addEventListener('change',()=>{option.selected=tick.checked;refresh();});
    return {row,option,tick};
  });
  function refresh(){
    const chosen=options.filter(o=>o.selected);
    summaryText.textContent=chosen.length===0?`All ${title}`:chosen.length===1?chosen[0].text:`${chosen.length} ${title} selected`;
    count.textContent=chosen.length?String(chosen.length):'All';
    count.classList.toggle('is-all',chosen.length===0); summary.classList.toggle('filter-selected',chosen.length>0); summary.setAttribute('aria-label',summary.title+': '+summaryText.textContent);
    status.textContent=chosen.length?`${chosen.length} selected`:`All ${title} included`;
    rows.forEach(r=>r.tick.checked=r.option.selected);
    clear.disabled=chosen.length===0;
  }
  function searchRows(){
    const term=search.value.toLocaleLowerCase().trim();
    let shown=0;
    rows.forEach(({row,option})=>{row.hidden=!option.text.toLocaleLowerCase().includes(term);if(!row.hidden)shown++;});
    let empty=items.querySelector('.multi-empty');
    if(!shown){if(!empty){empty=document.createElement('p');empty.className='multi-empty';empty.textContent='No matching options';items.append(empty);}}
    else empty?.remove();
  }
  search.addEventListener('input',searchRows);
  selectAll.addEventListener('click',()=>{rows.filter(r=>!r.row.hidden).forEach(r=>r.option.selected=true);refresh();});
  clear.addEventListener('click',()=>{options.forEach(o=>o.selected=false);refresh();});
  const heading=document.createElement('strong');heading.className='filter-popup-heading';heading.textContent=kind==='service'?'Service type':'Wallet class';menu.append(heading,search,toolbar,items,footer);details.append(menu);host.append(details);
  refresh();searchRows();items.scrollTop=oldScroll;
}
document.addEventListener('pointerdown',event=>{
  for(const id of ['service-multi','class-multi']){
    const host=$(id);
    if(!host.contains(event.target)){const details=host.querySelector('details');if(details)details.open=false;}
  }
});
async function loadCategoryDomain(ws,kind){
  if(kind!=='wallet')return;
  for(const field of await availableFilters(ws)){
    if(!FILTER_FIELDS.wallet.some(n=>normalize(n)===normalize(field.fieldName))||!field.getDomainAsync)continue;
    try{const domain=await field.getDomainAsync(); for(const v of domain?.values||[]){const value=String(v.value??v.formattedValue??'');if(value&&!isEmployee(value)&&value!=='(All)')walletDomain.add(value);}
    if(walletDomain.size){resetSelectOptions($('class-filter'),buildWalletOptions([...walletDomain]).slice(1),'All wallet classes');categoryDomainLoaded.wallet=true;}}catch(e){console.info(friendly(e));}
  }
}

function isoFromTableau(value){
  if(value==null)return null;
  const raw=(typeof value==='object' && 'value' in value)?value.value:value;
  if(raw instanceof Date&&!isNaN(raw))return raw.toISOString().slice(0,10);
  const text=String(raw??'').trim();if(/^\d{4}-\d{2}-\d{2}/.test(text))return text.slice(0,10);
  const parsed=new Date(text);return !isNaN(parsed)?parsed.toISOString().slice(0,10):null;
}
async function discoverDataDates(ws){
  // Tableau published data is the authority; an unavailable domain never becomes a hard-coded cutoff.
  const found=[];
  try{
    const data=await ws.getSummaryDataAsync({maxRows:10000,ignoreAliases:false});
    const indexes=(data.columns||[]).map((col,i)=>({name:col.fieldName||col.caption||'',i})).filter(c=>FILTER_FIELDS.transactionDate.some(n=>normalize(c.name)===normalize(n)));
    for(const row of data.data||[])for(const c of indexes){const iso=isoFromTableau(row[c.i]);if(iso)found.push(iso);}
  }catch(e){console.info('Tableau date summary unavailable:',friendly(e));}
  if(!found.length){
    for(const filter of await availableFilters(ws)){
      if(!FILTER_FIELDS.transactionDate.some(n=>normalize(filter.fieldName)===normalize(n)))continue;
      try{const domain=await filter.getDomainAsync();for(const v of domain?.values||[]){const iso=isoFromTableau(v);if(iso)found.push(iso);}}catch{}
    }
  }
  if(found.length){
    const earliest=found.sort()[0],latest=found[found.length-1];
    minDataDate=minDataDate&&minDataDate<earliest?minDataDate:earliest;
    maxDataDate=maxDataDate&&maxDataDate>latest?maxDataDate:latest;
  }
}
function mountTab(tab){
  for(const view of VIEWS.filter(v=>v.tab===tab)){
    if(mounted.has(view.id)) continue;
    const viz=document.createElement('tableau-viz');
    viz.id=`viz-${view.id}`;
    viz.setAttribute('src',ROOT+encodeURIComponent(view.sheet));
    viz.setAttribute('toolbar','hidden');
    viz.setAttribute('hide-tabs','');
    viz.setAttribute('width','100%');
    viz.setAttribute('height',`${view.height}px`);
    mounted.set(view.id,{viz,ready:false,view,appliedFields:{},outcome:null});
    viz.addEventListener(TableauEventType.FirstInteractive,async()=>{
      const entry=mounted.get(view.id); entry.ready=true; setStatus(view,'Ready');
      for(const ws of getWorksheets(viz)){ if(view.category) await loadCategoryDomain(ws,view.category); if(view.id==='s2'||view.id==='s1'||view.id==='c2') await discoverDataDates(ws); }
      {
        await applyToView(view,state.generation); updateMessage();
      }
    });
    viz.addEventListener('error',()=>{setStatus(view,'Tableau failed to load',true); mounted.get(view.id).outcome={failed:['load'],ok:[]}; updateMessage();});
    $(`body-${view.id}`).replaceChildren(viz);
  }
}

const customerFieldCache = new WeakMap();
async function customerFieldNames(ws){
  if(customerFieldCache.has(ws)) return customerFieldCache.get(ws);
  let names=[];
  try{ const sources=await ws.getDataSourcesAsync(); names=sources.flatMap(source=>(source.fields||[]).map(field=>field.name)).filter(Boolean); }
  catch(e){ console.info('Cannot inspect customer data-source fields',ws.name,friendly(e)); }
  try{ names.push(...(await ws.getFiltersAsync()).map(f=>f.fieldName).filter(Boolean)); }
  catch(e){ console.info('Cannot inspect customer quick filters',ws.name,friendly(e)); }
  names=[...new Set(names)]; if(names.length) customerFieldCache.set(ws,names); return names;
}
function customerCandidates(names,kind,view){
  const favorites=kind==='wallet'?FILTER_FIELDS.wallet:(view.date==='registrationDate'?FILTER_FIELDS.registrationDate:view.date==='transactionDate'?FILTER_FIELDS.transactionDate:FILTER_FIELDS.customerDate);
  const matching=favorites.flatMap(want=>names.filter(n=>normalize(n)===normalize(want)));
  const likely=names.filter(n=>kind==='wallet'?/(?:wallet|account)[_\s-]*class|^class$/i.test(n):/date|created|registered|timestamp/i.test(n));
  return [...new Set([...matching,...likely,...favorites])];
}
async function applyCustomerField(ws,kind,view,value){
  const names=await customerFieldNames(ws);
  const candidates=customerCandidates(names,kind,view);
  const metadataKnown=names.length>0;
  const possibilities=metadataKnown?candidates.filter(n=>names.some(actual=>normalize(actual)===normalize(n))):candidates;
  if(!possibilities.length) return {ok:false,error:`No ${kind==='wallet'?'Wallet Class':'date'} field exposed by this published worksheet. Add the field in Tableau and republish.`};
  let lastError='Tableau rejected the field';
  for(const field of possibilities){
    try{
      if(kind==='wallet') await ws.applyFilterAsync(field,value,FilterUpdateType.Replace);
      else await ws.applyRangeFilterAsync(field,{min:toUTCDate(state.from),max:toUTCDate(state.to,true)});
      const filters=await ws.getFiltersAsync();
      const applied=filters.find(f=>normalize(f.fieldName)===normalize(field));
      if(!applied){ lastError=`${field}: Tableau did not create a worksheet filter`; continue; }
      if(kind==='wallet' && Array.isArray(applied.appliedValues) && applied.appliedValues.length){
        const actual=applied.appliedValues.map(v=>String(v.value??v.formattedValue??''));
        if(!value.every(v=>actual.some(a=>normalize(a)===normalize(v)))){ lastError=`${field}: selected wallet class "${value}" was not accepted`; continue; }
      }
      return {ok:true,field};
    }catch(e){ lastError=`${field}: ${friendly(e)}`; }
  }
  return {ok:false,error:lastError};
}
async function clearCustomerField(ws,field){ if(!field) return {ok:true,skipped:true}; try{ await ws.clearFilterAsync(field); return {ok:true}; } catch(e){ return {ok:false,error:`${field}: ${friendly(e)}`}; } }
async function applyToView(view,generation){
  const entry=mounted.get(view.id); if(!entry?.ready)return;
  const run=async()=>{
    if(generation!==state.generation)return;
    const ok=[],failed=[];
    const worksheets=getWorksheets(entry.viz);
    for(const ws of worksheets){
      const previous=entry.appliedFields[ws.name]||{};
      const kind=view.category;
      const selected=kind==='service'?(state.service.length?state.service:serviceOptions):(state.wallet.length?state.wallet:[...$('class-filter').options].map(o=>o.value).filter(v=>v!=='all'&&!isEmployee(v)));
      const names=kind==='service'?[]:await customerFieldNames(ws);
      const candidates=(list)=>[...new Set([...list.flatMap(n=>names.filter(x=>normalize(x)===normalize(n))),...list])];
      const result=kind==='service'
        ? await applyServiceFilter(ws,state.service.slice(),previous.category)
        : await applyFirst(ws,candidates(FILTER_FIELDS[kind]),async field=>{

        let values=selected;
        const filter=(await availableFilters(ws)).find(f=>normalize(f.fieldName)===normalize(field));
        if(filter?.getDomainAsync){try{const domain=await filter.getDomainAsync();const actual=(domain?.values||[]).map(v=>String(v.value??v.formattedValue??''));if(actual.length){values=selected.map(v=>actual.find(x=>normalize(x)===normalize(v))||v);if(kind==='wallet'&&!state.wallet.length)values=actual.filter(v=>v&&v!=='(All)'&&!isEmployee(v));}}catch{}}
        if(!values.length)throw Error('No eligible categories');
        await ws.applyFilterAsync(field,values,FilterUpdateType.Replace);
      });
      if(result.ok){if(result.field)previous.category=result.field;else delete previous.category;if(!result.skipped)ok.push(kind);}else failed.push(`${ws.name}: ${kind}: ${result.error}`);
      if(state.editedDate){
        const dateResult=await applyFirst(ws,[preferredDateField],async field=>{
          const min=toUTCDate(state.from),max=new Date(toUTCDate(state.to,true).getTime()-1);
          await ws.applyRangeFilterAsync(field,{min,max});
          if(kind==='service'){
            const applied=(await ws.getFiltersAsync()).find(f=>normalize(f.fieldName)===normalize(field));
            if(!applied)throw Error('Tableau did not expose the date filter');
            if(applied.minValue!=null&&isoFromTableau(applied.minValue)!==state.from)throw Error('Start date was not accepted');
            if(applied.maxValue!=null&&isoFromTableau(applied.maxValue)!==state.to)throw Error('End date was not accepted');
          }
        });
        if(dateResult.ok){previous.date=dateResult.field;ok.push('date');}else failed.push(`${ws.name}: date: ${dateResult.error}`);
      }else if(previous.date){try{await ws.clearFilterAsync(previous.date);delete previous.date;ok.push('date reset');}catch(e){failed.push(friendly(e));}}
      entry.appliedFields[ws.name]=previous;
    }
    if(!worksheets.length)failed.push('No active worksheet');
    entry.outcome={ok,failed};setStatus(view,failed.length?failed.join(' | '):'Filters applied',!!failed.length);
  };
  entry.queue=(entry.queue||Promise.resolve()).catch(()=>{}).then(run);return entry.queue;
}

function updateMessage(){
  if(state.tab==='behaviour'){
    const el=$('filter-message'); el.classList.remove('warning'); el.textContent='Behaviour uses independent filters.'; return;
  }
  const visible=VIEWS.filter(v=>v.tab===state.tab);
  const ready=visible.filter(v=>mounted.get(v.id)?.ready);
  const fails=ready.flatMap(v=>(mounted.get(v.id).outcome?.failed||[]).map(t=>`${v.title}: ${t}`));
  const successes=ready.flatMap(v=>mounted.get(v.id).outcome?.ok||[]);
  const pending=visible.length-ready.length;
  const el=$('filter-message'); el.classList.toggle('warning',fails.length>0);
  if(fails.length){ el.textContent=`${successes.length} filter action(s) succeeded; ${fails.length} issue(s). ${fails.slice(0,3).join(' | ')}${fails.length>3?' | More errors in browser console.':''}`; console.warn('Tableau filter diagnostics',fails); }
  else if(!pending && state.tab==='services' && !state.editedDate && !state.service.length){el.textContent='All dates and services shown.';}
  else if(successes.length){ el.textContent=`Applied ${successes.length} filter action(s). ${pending?pending+' chart(s) still loading.':''} Some published views may not contain these fields.`; }
  else { el.textContent=pending?`Waiting for ${pending} Tableau chart(s) to load. Apply again once they appear.`:'No applicable filter was requested, or the charts have no compatible fields.'; }
}
async function applyAll(){
  if(state.tab==='behaviour'){ updateMessage(); return; }
  const generation=++state.generation;
  const button=$('apply-filters'); button.disabled=true;
  const views=VIEWS.filter(v=>v.tab===state.tab);
  $('filter-message').textContent='Applying to Tableau charts...';
  try{ await Promise.allSettled(views.filter(v=>mounted.get(v.id)?.ready).map(v=>applyToView(v,generation))); }
  finally{ button.disabled=false; }
  updateMessage();
}
// Native date fields: no hard-coded reporting-period limit.
function validateDates(){
  const from=$('calendar-start-input').value,to=$('calendar-end-input').value;
  const error=from&&to&&from>to;
  $('calendar-error').hidden=!error;
  $('calendar-error').textContent=error?'End date must be on or after start date.':'';
  $('calendar-apply').disabled=!from||!to||error;
  return !!from&&!!to&&!error;
}
function closeCalendar(){$('date-range-popup').hidden=true;$('date-range-trigger').setAttribute('aria-expanded','false');}
function openCalendar(){
  $('calendar-start-input').value=$('date-from').value;
  $('calendar-end-input').value=$('date-to').value;
  validateDates();
  $('date-range-popup').hidden=false;
  $('date-range-trigger').setAttribute('aria-expanded','true');
}
function syncDateLabel(){$('date-range-trigger').classList.toggle('filter-selected',state.editedDate);$('date-range-text').textContent=state.editedDate?`${$('date-from').value} → ${$('date-to').value}`:'All available dates';}
$('date-range-trigger').addEventListener('click',()=>{$('date-range-popup').hidden?openCalendar():closeCalendar();});
for(const id of ['calendar-start-input','calendar-end-input']){
  $(id).addEventListener('input',validateDates);
  $(id).addEventListener('change',validateDates);
}
$('calendar-apply').addEventListener('click',()=>{
  if(!validateDates())return;
  $('date-from').value=$('calendar-start-input').value;
  $('date-to').value=$('calendar-end-input').value;
  state.editedDate=true;
  syncDateLabel();closeCalendar();if(readInputs())applyAll();
});
document.addEventListener('pointerdown',event=>{if(!$('date-range-field').contains(event.target))closeCalendar();});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('date-range-popup').hidden){closeCalendar();$('date-range-trigger').focus();}});
function updatePeriod(){ $('period-label').textContent=state.editedDate?`Dates selected: ${dateLabel(state.from)} – ${dateLabel(state.to)}`:'Dates selected: All available dates'; }
function changeTab(tab){
  state.tab=tab;
  for(const name of ['services','customers','behaviour']){
    const active=name===tab, button=$(`tab-${name}`);
    button.classList.toggle('active',active);
    button.setAttribute('aria-selected',String(active)); button.tabIndex=active?0:-1;
    $(`panel-${name}`).hidden=!active;
  }
  $('service-field').hidden=tab!=='services';
  $('class-field').hidden=tab!=='customers';
  const behaviourTab = tab==='behaviour';
  $('filterbar').hidden = behaviourTab;
  $('apply-filters').disabled=behaviourTab;
  $('reset-filters').disabled=behaviourTab;
  $('date-range-trigger').disabled=behaviourTab;
  if(behaviourTab) {closeCalendar(); mountBehaviour();}
  if(behaviourTab){
    $('filter-message').textContent='Behaviour uses independent filters.';
    $('filter-message').classList.remove('warning');
  } else {
    $('filter-message').textContent='Choose a service or wallet class and click Apply filters. Filter results and failures appear here.';
    $('filter-message').classList.remove('warning');
  }
  if(tab==='services' || tab==='customers'){mountTab(tab);applyAll();}
  window.dispatchEvent(new Event('resize'));
}
function readInputs(){
  const from=$('date-from').value,to=$('date-to').value;
  if(state.editedDate&&(!from||!to||from>to)){ $('filter-message').classList.add('warning'); $('filter-message').textContent='Choose a valid date range.'; return false; }
  state.from=state.editedDate?from:null;state.to=state.editedDate?to:null;state.service=getSelections('service');state.wallet=getSelections('wallet');updatePeriod();return true;
}

makeCards();

document.querySelectorAll('.tab').forEach(button=>button.addEventListener('click',()=>{ changeTab(button.dataset.tab); history.replaceState(null,'',`#${button.dataset.tab}`); }));
for(const id of ['date-from','date-to']) $(id).addEventListener('change',()=>{ state.editedDate=true; });
$('apply-filters').addEventListener('click',async()=>{ if(readInputs()) await applyAll(); });
$('reset-filters').addEventListener('click',async()=>{state.editedDate=false;$('date-from').value='';$('date-to').value='';syncDateLabel();closeCalendar();for(const id of ['service-filter','class-filter'])for(const o of $(id).options)o.selected=false;renderMultiSelect('service');renderMultiSelect('wallet');if(readInputs())await applyAll();});
for(const kind of ['service','wallet'])renderMultiSelect(kind);
$('calendar-all').addEventListener('click',async()=>{state.editedDate=false;state.from=null;state.to=null;$('date-from').value='';$('date-to').value='';syncDateLabel();closeCalendar();updatePeriod();await applyAll();});
updatePeriod();syncDateLabel();
let behaviourMounted=false;
async function mountBehaviour(){if(behaviourMounted)return;behaviourMounted=true;

const root='https://public.tableau.com/views/wallet_transfer/';
const views=[['frequency','CustomerFrequencySegment','Customer Frequency Segment'],['retention','RetentionRate','Retention Rate'],['retention','CustomerRetention','Customer Retention'],['value','NetAmountSDGRetention','Net Amount (SDG) Retention'],['value','CustomerLifetimeRevenueSDGcohort','Customer Lifetime Revenue (SDG) Cohort']];
const controls=[...document.querySelectorAll('#panel-behaviour details[data-field]')].map(el=>({el,field:el.dataset.field,values:new Set(),chosen:new Set()}));
const status=document.querySelector('#behaviour-status'),apply=document.querySelector('#behaviour-apply'),reset=document.querySelector('#behaviour-reset');
const entries=[];let busy=false;
const recency=controls[0];
for(const value of ['0 (active on latest day)','1 day','2 days','3–6 days','7–13 days','14+ (call trigger)'])recency.values.add(value);
const aliases=new Map();
let queued=false;
function describe(){for(const c of controls)c.el.querySelector('.count').textContent=c.chosen.size?c.chosen.size+' selected':'All';}
function render(c){const box=c.el.querySelector('.choices');box.replaceChildren();for(const value of [...c.values].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=c.chosen.has(value);input.addEventListener('change',()=>{input.checked?c.chosen.add(value):c.chosen.delete(value);describe();});label.append(input,document.createTextNode(value));box.append(label);}if(!c.values.size)box.textContent='No options exposed yet. Add this field to Filters in Tableau and republish if necessary.';search(c);}
function search(c){const q=c.el.querySelector('input[type=search]').value.toLowerCase();for(const label of c.el.querySelectorAll('.choices label'))label.hidden=!label.textContent.toLowerCase().includes(q);}
for(const c of controls){c.el.querySelector('input[type=search]').addEventListener('input',()=>search(c));c.el.querySelector('.clear').onclick=()=>{c.chosen.clear();render(c);describe();};}
document.addEventListener('pointerdown',e=>{for(const c of controls)if(!c.el.contains(e.target))c.el.open=false;});
const norm=s=>String(s??'').trim().toLowerCase();
function sheets(v){const s=v.workbook?.activeSheet;return !s?[]:s.sheetType==='worksheet'?[s]:[...(s.worksheets||[])];}
async function discover(entry){for(const ws of sheets(entry.viz)){let filters=[];try{filters=await ws.getFiltersAsync();}catch{}for(const c of controls){const f=filters.find(f=>norm(f.fieldName)===norm(c.field));if(f?.getDomainAsync)try{const domain=await f.getDomainAsync();for(const v of domain.values||[]){const x=v.value??v.formattedValue;if(x!=null){const raw=String(x);if(c===recency){const key=[...c.values].find(v=>v.replace(/[–—]/g,'-').toLowerCase()===raw.replace(/[–—]/g,'-').toLowerCase()||(/^(0|14\+)\s/.test(v)&&raw.startsWith(v.split(' ')[0]+' ')));if(key)aliases.set(key,raw);else c.values.add(raw);}else c.values.add(raw);}}}catch{}}
try{const t=await ws.getSummaryDataAsync({maxRows:10000,ignoreAliases:false});for(const c of controls){const i=(t.columns||[]).findIndex(x=>norm(x.fieldName??x.caption)===norm(c.field));if(i>=0)for(const row of t.data||[]){const v=row[i];if(v?.value!=null){const raw=String(v.value);if(c===recency){const key=[...c.values].find(x=>x.replace(/[–—]/g,'-').toLowerCase()===raw.replace(/[–—]/g,'-').toLowerCase()||(/^(0|14\+)\s/.test(x)&&raw.startsWith(x.split(' ')[0]+' ')));if(key)aliases.set(key,raw);else c.values.add(raw);}else c.values.add(raw);}}}}catch{}}for(const c of controls)render(c);}
function refresh(){const ready=entries.filter(e=>e.ready).length;apply.disabled=reset.disabled=busy||!ready;status.textContent=ready+' of 5 Tableau views connected. Options are populated from available published fields.';}
async function run(clear=false){if(busy){queued=true;return;}busy=true;apply.disabled=reset.disabled=true;if(clear){for(const c of controls){c.chosen.clear();render(c);}describe();}const errors=[];let success=0;await Promise.all(entries.filter(e=>e.ready).map(async e=>{const issues=[];for(const ws of sheets(e.viz)){for(const c of controls){const key=ws.name+'|'+c.field;try{if(c.chosen.size){const requested=[...c.chosen].map(v=>c===recency?(aliases.get(v)||v):v);
await ws.applyFilterAsync(c.field,requested,FilterUpdateType.Replace);e.applied.add(key);
const applied=(await ws.getFiltersAsync()).find(f=>norm(f.fieldName)===norm(c.field));
if(!applied)throw new Error('Tableau did not expose the applied filter');
if(Array.isArray(applied.appliedValues)&&!requested.every(v=>applied.appliedValues.some(a=>norm(a.value??a.formattedValue)===norm(v))))throw new Error('Tableau did not accept all selected values');
success++;}else if(e.applied.has(key)){await ws.clearFilterAsync(c.field);e.applied.delete(key);success++;}}catch(err){issues.push(c.field+': '+String(err.message||err));}}}e.note.textContent=issues.length?issues.join(' | '):'Filters synchronized';e.note.classList.toggle('warning',!!issues.length);errors.push(...issues.map(x=>e.title+': '+x));}));busy=false;refresh();if(queued){queued=false;void run();return;}status.textContent=success+' filter actions completed. '+(errors.length?errors.length+' failed; see individual view messages.':'No reported errors for completed actions.');}
apply.onclick=()=>run();reset.onclick=()=>run(true);for(const c of controls)render(c);
for(const [group,path,title] of views){const card=document.createElement('article');card.className='chart-card behaviour-live-card';if(path==='RetentionRate')card.classList.add('retention-rate-card');const h=document.createElement('h3');h.textContent=title;const note=document.createElement('p');note.className='viz-status';note.textContent='Waiting for Tableau…';const a=document.createElement('a');a.href=root+path;a.textContent='Open in Tableau';a.target='_blank';a.rel='noopener';const viz=document.createElement('tableau-viz');viz.setAttribute('src',root+path);viz.setAttribute('toolbar','hidden');viz.setAttribute('hide-tabs','');viz.setAttribute('width','100%');viz.setAttribute('height',group==='frequency'?'440px':path==='RetentionRate'?'620px':'370px');card.append(h,note,a);document.getElementById(group).append(card);entries.push({card,viz,note,title,ready:false,applied:new Set()});}
try{for(const e of entries){e.viz.addEventListener(TableauEventType.FirstInteractive,async()=>{e.ready=true;e.note.textContent='Connected';await discover(e);refresh();if(controls.some(c=>c.chosen.size))await run();});e.viz.addEventListener('error',()=>{e.note.textContent='Tableau could not load this view. Use Open in Tableau to check access.';e.note.classList.add('warning');});e.card.append(e.viz);}}catch(err){status.textContent='Tableau API unavailable. Open this preview in a browser with internet access.';for(const e of entries)e.note.textContent='Live view not connected';}

}
const initial = location.hash==='#customers' ? 'customers' : (location.hash==='#behaviour' ? 'behaviour' : 'services');
changeTab(initial);
