// Applies the narrow demo integration to the original deployment blob.
// Usage: node erp/integrate.mjs path/to/original.js [output.js]
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const source = readFileSync(process.argv[2]);
const hash = createHash('sha1').update(`blob ${source.length}\0`).update(source).digest('hex');
if (hash !== 'b244b44a698a9fba0ac5ef40028e606bc04d9d00') throw new Error('Unexpected original frontend build.');
let code = source.toString('utf8');
function patch(before,after) {
  if (!code.includes(before) || code.indexOf(before)!==code.lastIndexOf(before)) throw new Error('Original integration point changed: '+before.slice(0,90));
  code=code.replace(before,after);
}
code='import {createWorkspaceStore as erpStore,makeERPComponents as erpComponents} from "/erp/app.mjs";\nimport {sortRows as erpSortRows} from "/erp/reporting.mjs";\nimport {knownStock as erpStock,isArchived as erpArchived} from "/erp/repository.mjs";\n'+code;
const start=code.indexOf('function Mfe({children:e})');
const end=code.indexOf('function Ml()',start);
patch(code.slice(start,end), 'const erpDemoRepository=erpStore(Xj);function Mfe({children:e}){const t=_.useSyncExternalStore(erpDemoRepository.subscribe,erpDemoRepository.get),r=_.useMemo(()=>({data:t,repository:erpDemoRepository,...erpDemoRepository}),[t]);return o.jsx(nV.Provider,{value:r,children:e})}');
const sidebarNavStart=code.indexOf('o.jsx("nav",{className:"flex-1 overflow-y-auto px-3 py-4 space-y-5",children:c2.map(t=>o.jsxs',code.indexOf('function YM('));
const sidebarNavEnd=code.indexOf(',o.jsxs("div",{className:"border-t border-sidebar-border',sidebarNavStart);
if(sidebarNavStart<0||sidebarNavEnd<0||sidebarNavEnd>code.indexOf('function $fe()')) throw new Error('Demo sidebar not found.');
patch(code.slice(sidebarNavStart,sidebarNavEnd),'o.jsx("nav",{className:"flex-1 overflow-y-auto px-3 py-4 space-y-2","aria-label":"ERP module sidebar",children:o.jsx(erpUI.SidebarFunctions,{onNavigate:e})})');
const shellStart=code.indexOf('function $fe()');
const shellEnd=code.indexOf('function Et(',shellStart);
const shell=code.slice(shellStart,shellEnd);
patch(shell,shell
  .replace('min-h-screen bg-background','erp-demo-shell min-h-screen bg-background')
  .replace('sticky top-0 z-20 h-14','erp-shell-header sticky top-0 z-20')
  .replace('px-4 sm:px-6 py-5 sm:py-6 max-w-[1500px] mx-auto space-y-5','erp-shell-main px-4 sm:px-6 mx-auto space-y-5')
  .replace('n=ai()','erpGrid=Ml().data.profile.navigation==="grid",n=ai()')
  .replace('children:[o.jsx("aside"','children:[!erpGrid&&o.jsx("aside"')
  .replace('children:o.jsx(YM,{})}),e&&','children:o.jsx(YM,{})}),!erpGrid&&e&&')
  .replace('className:"lg:pl-[246px]"','className:erpGrid?"":"lg:pl-[246px]"')
  .replace('o.jsx("button",{onClick:()=>t(!0),className:"lg:hidden','!erpGrid&&o.jsx("button",{onClick:()=>t(!0),className:"lg:hidden'));
const dashboardChartsStart=code.indexOf('function APe(');
const dashboardChartsEnd=code.indexOf('function TPe(',dashboardChartsStart);
const dashboardCharts=code.slice(dashboardChartsStart,dashboardChartsEnd);
patch(dashboardCharts,dashboardCharts
  .replace('margin:{top:4,right:4,left:-18,bottom:0}','margin:{top:4,right:8,left:0,bottom:0}')
  .replace('tick:LS,width:52','tick:LS,width:44,tickFormatter:value=>new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:1}).format(value)'));
const dashboardStart=code.indexOf('function RPe()');
const dashboardEnd=code.indexOf('function Ai(',dashboardStart);
patch(code.slice(dashboardStart,dashboardEnd),'function RPe(){const{data}=Ml(),snapshot=_.useMemo(()=>erpUI.dashboardSnapshot(data),[data]),view=_.useMemo(()=>eV(snapshot.data),[snapshot]);return o.jsxs("div",{className:"erp-dashboard",children:[o.jsx(erpUI.DashboardHero,{snapshot}),data.profile.navigation==="grid"&&o.jsx(erpUI.WorkspaceGrid,{}),o.jsxs(erpUI.DashboardLayout,{children:[o.jsx(erpUI.DashboardMetrics,{view}),o.jsx(APe,{view}),o.jsx(erpUI.DashboardOverview,{snapshot}),o.jsx(TPe,{view})]})]})}');
patch('n.filter(x=>Number(x.available)<=Number(x.reorder_level))','n.filter(x=>Number(x.reorder_level)>0&&Number(x.available)<=Number(x.reorder_level))');
patch('l=t.map(x=>x.invoice_date).filter(Boolean).sort().pop(),u=l?new Date(new Date(l).getTime()-6*864e5).toISOString().slice(0,10):"",d=$c(t.filter(x=>x.invoice_date>=u),x=>x.total)','l=ct(),u=new Date(new Date(l).getTime()-6*864e5).toISOString().slice(0,10),d=$c(t.filter(x=>x.invoice_date>=u&&x.invoice_date<=l),x=>x.total)');
patch('const w={};e.purchases.filter(x=>x.status!=="cancelled")','const w={};e.purchases.filter(x=>!["cancelled","draft"].includes(x.status))');
patch('const j=QM(x.expected_date);j&&(w[j]', 'const j=QM(x.received_date||x.order_date||x.date||x.expected_date);j&&(w[j]');
patch('Illustrative sample data. Nothing here is saved or connected to a real company.','Demonstration data is saved in this browser.');
patch('o.jsxs(ti,{to:"/login",className:"h-9 w-full rounded-lg','o.jsxs("a",{href:"/login",className:"h-9 w-full rounded-lg');
patch('i=r?XU[`/${r}`]||"Demo":"Executive Dashboard"','i=erpUI.titleFor(n.pathname)||(r==="dashboard"?"Executive Dashboard":r?XU[`/${r}`]||"Demo":"Executive Dashboard")');
const tableStart=code.indexOf('function tr({columns:');
const tableEnd=code.indexOf('const I4=',tableStart);
const table=code.slice(tableStart,tableEnd);
const tableRows='const[m,v]=_.useState(1),w=t.length,y=Math.max(1,Math.ceil(w/a)),b=Math.min(m,y),x=(b-1)*a,j=t.slice(x,x+a)';
const tableHeading='children:k.label},k.key))]})}),o.jsxs("tbody"';
if(!table.includes(tableRows)||!table.includes(tableHeading)) throw new Error('Expected table sort integration points.');
patch(table,table
  .replace(tableRows,'const[m,v]=_.useState(1),[erpSort,setErpSort]=_.useState([]),erpDemo=/^\\/demo(?:\\/|$)/.test(window.location.pathname),erpRows=erpDemo?erpSortRows(t,erpSort):t,w=t.length,y=Math.max(1,Math.ceil(w/a)),b=Math.min(m,y),x=(b-1)*a,j=erpRows.slice(x,x+a)')
  .replace(tableHeading,'scope:"col","aria-sort":erpSort[0]===k.key?(erpSort[1]===1?"ascending":"descending"):void 0,children:erpDemo&&k.label&&k.key!=="__actions"&&t.some(row=>Object.hasOwn(row,k.key))?o.jsx("button",{type:"button",className:"erp-sort",onClick:()=>{setErpSort(([key,dir])=>[k.key,key===k.key?-dir:1]);v(1)},children:k.label+(erpSort[0]===k.key?(erpSort[1]===1?" ↑":" ↓"):"")}):k.label},k.key))]})}),o.jsxs("tbody"'));
patch('o.jsx(ti,{to:"/login",className:"h-8 px-3 rounded-lg border border-border text-[11px] font-semibold inline-flex items-center gap-1.5 text-foreground/80 hover:text-brand hover:border-brand/30 transition",children:"Sign in"})','o.jsx(erpUI.TopBar,{})');
patch('children:o.jsx(Mfe,{children:o.jsx($k,{})})','children:o.jsx($k,{})');
patch('className:"mt-1 text-sm text-muted-foreground max-w-2xl",children:t})]}),r&&o.jsx("div",{className:"flex flex-wrap items-center gap-2",children:r})]})}function Lfe',
  'className:"mt-1 text-sm text-muted-foreground max-w-2xl",children:t}),o.jsx(erpUI.ContextActions,{})]}),r&&o.jsx("div",{className:"flex flex-wrap items-center gap-2",children:r})]})}function Lfe');
const originalGridStart=code.indexOf('function WPe(');
const originalGridEnd=code.indexOf('function BS(',originalGridStart);
const originalGrid=code.slice(originalGridStart,originalGridEnd);
const rowActionsStart=originalGrid.indexOf('render:k=>o.jsxs("div"');
const rowActionsEnd=originalGrid.indexOf('}],[y,b,i])',rowActionsStart);
const sampleActionStart=originalGrid.indexOf('children:[o.jsxs("button",{onClick:a');
const sampleActionEnd=originalGrid.indexOf('b&&o.jsxs("button",{onClick:()=>d(!0)',sampleActionStart);
patch(originalGrid,originalGrid
  .replace('remove:i,reset:a','repository:erpRepository')
  .replace('[s,l]=_.useState("")','[s,l]=_.useState(""),[archiveView,setArchiveView]=_.useState(!1)')
  .replace('const k=s.trim().toLowerCase();return k?y.rows.filter(E=>(y.searchKeys||[]).some(T=>String(E[T]??"").toLowerCase().includes(k))):y.rows},[y,s])','const k=s.trim().toLowerCase(),rows=y.rows.filter(E=>!b||((E.status==="archived")===archiveView));return k?rows.filter(E=>(y.searchKeys||[]).some(T=>String(E[T]??"").toLowerCase().includes(k))):rows},[y,s,b,archiveView])')
  .replace(originalGrid.slice(rowActionsStart,rowActionsEnd),'render:k=>o.jsx(erpUI.LegacyRowActions,{entity:y.kind,record:k,onEdit:()=>p(k)})')
  .replace('[y,b,i]','[y,b]')
  .replace(originalGrid.slice(sampleActionStart,sampleActionEnd),'children:[b&&o.jsx("button",{type:"button",onClick:()=>setArchiveView(!archiveView),className:"h-9 px-2.5 rounded-lg border border-border text-xs font-medium",children:archiveView?"Show active records":"Show archived"}),')
  .replace('b?k=>p(k):void 0','b?k=>erpUI.legacyCanEdit(y.kind,k)&&p(k):void 0')
  .replace('" Add ",b.noun','" New entry"'));
patch('mv=e=>e.invoices.map(t=>','mv=e=>e.invoices.filter(t=>t.status!=="archived").map(t=>');
patch('Rfe=e=>e.orders.filter(t=>!["draft","cancelled"].includes(t.status))','Rfe=e=>e.orders.filter(t=>!["draft","cancelled","archived"].includes(t.status))');
patch('const t=mv(e).filter(n=>n.status!=="cancelled")','const t=mv(e).filter(n=>!["cancelled","draft"].includes(n.status))');
patch('const t=mv(e).filter(x=>x.status!=="cancelled")','const t=mv(e).filter(x=>!["cancelled","draft"].includes(x.status))');
patch('Tfe=e=>Math.max(0,Number(e.total||0)-Number(e.amount_paid||0))','Tfe=e=>Math.max(0,Number(e.total||0)-Number(e.amount_paid||0)-Number(e.credit_total||0))');
patch('function e2e(){return o.jsx(kF,{children:o.jsxs(Ze,{element:o.jsx($fe,{}),children:[o.jsx(Ze,{index:!0,element:o.jsx(RPe,{})}),',
  'function e2e(){return o.jsxs(kF,{children:[o.jsx(Ze,{path:"login",element:o.jsx(Mfe,{children:o.jsx(erpUI.Login,{})})}),o.jsxs(Ze,{element:o.jsx(Mfe,{children:o.jsx($fe,{})}),children:[o.jsx(Ze,{index:!0,element:o.jsx(RPe,{})}),o.jsx(Ze,{path:"dashboard",element:o.jsx(RPe,{})}),o.jsx(Ze,{path:"operations/:feature",element:o.jsx(erpUI.Operations,{})}),...erpUI.routeEntries.map(([path,key])=>o.jsx(Ze,{path,element:o.jsx(erpUI.Operations,{featureKey:key})},path)),');
patch('path:"*",element:o.jsx(NF,{to:"/demo",replace:!0})})]})})}let Ts',
  'path:"*",element:o.jsx(NF,{to:"/demo",replace:!0})})]})]})}let Ts');
patch('function JPe(){var L,$;const{data:e,add:t,update:n}=Ml()','function JPe(){return o.jsx(erpUI.POSShiftGate,{Terminal:erpDemoPOSTerminal})}function erpDemoPOSTerminal({shift,onCartChange}){var $;const{data:e,repository:erpRepository}=Ml()');
const posStart=code.indexOf('I=()=>{const M=r.trim();');
const posEnd=code.indexOf(';return o.jsxs',posStart);
patch(code.slice(posStart,posEnd),'I=()=>{try{const lines=d.map(x=>({product_id:x.product_id,quantity:x.quantity,unit_price:x.price}));const result=erpRepository.pos({shiftId:shift.id,lines,method:p,tendered:v});b(result);h([]);w("");j("")}catch(error){j(error.message)}};_.useEffect(()=>onCartChange(d.length),[d.length,onCartChange])');
const posFunctionStart=code.indexOf('function erpDemoPOSTerminal(');
const posFunctionEnd=code.indexOf('function ',posFunctionStart+10);
const posFunction=code.slice(posFunctionStart,posFunctionEnd);
let demoPOS=posFunction;
function patchPOS(before,after) {
  if (!demoPOS.includes(before) || demoPOS.indexOf(before)!==demoPOS.lastIndexOf(before)) throw new Error('POS integration point changed: '+before);
  demoPOS=demoPOS.replace(before,()=>after);
}
patchPOS('[r,i]=_.useState(FS[0]),[a,s]=_.useState(((L=e.branches[0])==null?void 0:L.id)||"")','r=shift.salesperson,a=shift.branch_id');
patchPOS('e.orders.filter(M=>String(M.salesperson||"")===r.trim()),[e.orders,r]', 'e.orders.filter(M=>M.salesperson_id?M.salesperson_id===shift.salesperson_id:M.salesperson===r),[e.orders,r,shift.salesperson_id]');
patchPOS('O=e.products.filter(M=>M.status!=="archived")','O=e.products.filter(M=>!erpArchived(M)).map(M=>({...M,available:erpStock(e,M.id,a)}))');
patchPOS('${q.name} ${q.sku}', '${q.name} ${q.sku} ${q.barcode||""} ${q.part_number||""}');
patchPOS('String(V.sku||"").toLowerCase()===U','[V.sku,V.barcode,V.part_number].some(value=>String(value||"").toLowerCase()===U)');
patchPOS('No sample part matches that SKU.','No part matches that barcode, SKU, or part number.');
patchPOS('const U=d.find(q=>q.product_id===M.id);h(U?', 'const U=d.find(q=>q.product_id===M.id);if((U?.quantity||0)+1>M.available){j("The cart already contains the available stock at this branch.");return}h(U?');
const posHeaderStart=demoPOS.indexOf('subtitle:"One counter login');
const posHeaderEnd=demoPOS.indexOf('}),o.jsx("div",{className:"rounded-xl border border-brand',posHeaderStart);
if(posHeaderStart<0||posHeaderEnd<0)throw new Error('POS header not found.');
patchPOS(demoPOS.slice(posHeaderStart,posHeaderEnd),'subtitle:"Sales are recorded under the salesperson signed into this shift.",crumbs:[{label:"Sales"},{label:"POS Terminal"}]');
const salespersonStart=demoPOS.indexOf('o.jsxs("div",{children:[o.jsx("label"');
const salespersonEnd=demoPOS.indexOf('o.jsxs("div",{className:"rounded-lg border border-border divide-y divide-border/60 max-h-[210px]',salespersonStart);
if(salespersonStart<0||salespersonEnd<0)throw new Error('POS salesperson field not found.');
patchPOS(demoPOS.slice(salespersonStart,salespersonEnd),'');
patchPOS('}),o.jsx("button",{onClick:()=>b(null)', '}),o.jsx(ti,{to:"/demo/sales-invoices?record="+encodeURIComponent(y.invoiceId),className:"erp-button",children:"Open invoice "+y.invoiceNumber}),o.jsx("button",{onClick:()=>b(null)');
patchPOS('value:v,onChange:M=>w(M.target.value),placeholder:`Cash received (${k.total})`', 'value:v,onChange:M=>w(M.target.value),"aria-label":p==="cash"?"Cash received":"Card amount",placeholder:`${p==="cash"?"Cash received":"Card amount"} (${k.total})`');
patch(posFunction,demoPOS);
patch('Opens the dashboard instantly — no account needed.','Open the isolated demo workspace.');
patch('if(!Kde()){window.location.href="/demo";return}y(Yj,p)','window.location.href="/demo/login"');
patch('function DOe(){return','const erpUI=erpComponents({React:_,Link:ti,useLocation:ai,useNavigate:Bu,useParams:()=>({feature:ai().pathname.split("/").filter(Boolean).at(-1)}),useDemo:Ml,LoginBrand:Poe,Icons:Ife});function DOe(){if(/^\\/demo(?:\\/|$)/.test(window.location.pathname))return o.jsx(uX,{children:o.jsx(kF,{children:o.jsx(Ze,{path:"/demo/*",element:o.jsx(e2e,{})})})});return');
code=code.replaceAll('Nothing is saved; reload to start again.','Changes are saved in this browser.').replaceAll('Nothing is saved: reload to start again.','Changes are saved in this browser.').replaceAll('Nothing is saved.','Changes are saved in this browser.');
patch('async function BPe({document:e,kind:t,currency:n="QAR",company:r={},filename:i}){var v;',
  'async function BPe({document:e,kind:t,currency:n="QAR",company:r={},filename:i}){if(/^\\/demo(?:\\/|$)/.test(window.location.pathname)&&["127.0.0.1","localhost"].includes(window.location.hostname))return LPe({document:e,kind:t,currency:n,company:r});var v;');
patch('function d9({document:e,kind:t,currency:n="QAR",company:r={}}){const i=',
  'function d9({document:e,kind:t,currency:n="QAR",company:r={}}){if(/^\\/demo(?:\\/|$)/.test(window.location.pathname)){const escape=x=>typeof x==="string"?x.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll(String.fromCharCode(34),"&quot;"):Array.isArray(x)?x.map(escape):x&&typeof x==="object"?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,escape(v)])):x;e=escape(e);r=escape(r);n=/^[A-Z]{3}$/.test(n)?n:"QAR"}const i=');
writeFileSync(process.argv[3] || new URL('../index-B4sSgSHQ.js',import.meta.url),code);
