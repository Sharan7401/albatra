import {features,numberOf,oracleMenu} from './catalog.mjs';
import {activePOSShift,allowedPOSSalespeople,canArchive,canEdit,createDemoRepository,dashboardSnapshot,find,isArchived,historicalPrice,invoiceBalance,knownStock,permittedActions,posShiftTotals,purchaseBalance,purchaseLineProgress,purchaseStatistics,pendingDeliveriesForYear,stockReceiptCosts,today} from './repository.mjs';
import {downloadCSV,mappingFields,previewWorkbook,readWorkbook,sheetHeaders} from './import.mjs';
import clientSheets from './client-catalogue.mjs';
import {dashboardPreferences,dashboardPresets,dashboardWidgets,linkedWorkspaces,normalizeDashboardLayout,workspaceMenu} from './workspace-navigation.mjs';
import {postedAccountBalances,sortRows,statementRows,withinDates} from './reporting.mjs';

export function createWorkspaceStore(seed) {
  const examples = seed();
  return createDemoRepository(seed,previewWorkbook(clientSheets,{},examples.products),undefined,{examples:true});
}
const money = (value,currency='QAR') => new Intl.NumberFormat('en-QA',{style:'currency',currency:/^[A-Z]{3}$/.test(currency)?currency:'QAR'}).format(Number(value)||0);
const branchName = (state,id)=>id==='IN-TRANSIT'?'In transit':find(state,'branches',id)?.name || id || '—';
const labelOf = (row,entity)=>entity==='products'?`${row.sku} · ${row.name}`:numberOf(row)===row.name?row.name:`${numberOf(row)}${row.customer_name||row.supplier_name||row.name?` · ${row.customer_name||row.supplier_name||row.name}`:''}`;
const entityDate = (row)=>row.date || row.invoice_date || row.order_date || row.quote_date || '';
function salesMonthRange(month) {
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return ['',''];
  const start=month+'-01';
  const end=new Date(start+'T00:00:00Z');
  end.setUTCMonth(end.getUTCMonth()+1,0);
  return [start,end.toISOString().slice(0,10)];
}
const searchText = value=>String(value??'').toLowerCase().trim();
const aliases={customers:'customer-master',suppliers:'supplier-master',branches:'branch-master'};
const workspaceLabels=new Map(workspaceMenu.map(entry=>[entry.key,entry]));
const customScreens=['app-settings',...Object.keys(linkedWorkspaces)];
const routeEntries=[...Object.keys(features).filter(key=>key!=='settings'),...customScreens].map(key=>[aliases[key]||key,key]);
const routeFor=key=>`/demo/${aliases[key]||key}`;
const menuGroups = new Map();
for(const entry of workspaceMenu) {
  if(!menuGroups.has(entry.group)) menuGroups.set(entry.group,[]);
  menuGroups.get(entry.group).push(entry);
}
const menuIcons={Dashboard:'Boxes',Inventory:'Boxes',Sales:'FileText',Purchases:'ShoppingCart',Banking:'CreditCard',Accounting:'ClipboardList',People:'Users','Human Resources':'Users','Reports and Analysis':'TrendingUp',Settings:'FileText'};
const related={
  '/demo/products':['items','prices','costs','import'],
  '/demo/items':['import'],
  '/demo/inventory':['branch-stock','stock-receipts','stock-adjustments','transfers'],
  '/demo/quotations':['quotes','quote-approvals','quote-to-invoice'],
  '/demo/orders':['sales-invoices','deliveries','delivery-invoices'],
  '/demo/invoices':['sales-invoices','invoice-returns','customer-receipt-vouchers'],
  '/demo/purchases':['purchase-quotes','purchase-orders','purchase-receipts','purchase-returns'],
  '/demo/customers':['customers','customer-pricing','customer-statements','customer-lpos'],
  '/demo/suppliers':['suppliers','supplier-transactions','supplier-payment-vouchers'],
  '/demo/reports':['branch-stock','customer-outstanding','supplier-outstanding','financials'],
  '/demo/settings':['users','roles','numbering','import'],
  '/demo/users':['roles'],
  '/demo/stock-receipts':['purchase-receipts'],
  '/demo/transfers':['transfer-receipts'],
};
const entrySources={
  stock:['stock-receipts','New stock receipt'],
  movements:['stock-adjustments','New stock adjustment'],
  journal:['journal-entries','New journal entry'],
  supersessions:['items','New item'],
  sales:['sales-invoices','New invoice'],
  purchases:['purchase-orders','New purchase order'],
  receivables:['customer-receipt-vouchers','New customer receipt'],
  payables:['supplier-payment-vouchers','New supplier payment'],
  financial:['journal-entries','New journal entry'],
  customerStatement:['customer-receipt-vouchers','New customer receipt'],
  customerHistory:['customer-receipt-vouchers','New customer receipt'],
  supplierHistory:['supplier-payment-vouchers','New supplier payment'],
  invoicedDeliveries:['deliveries','New delivery'],
  priorDeliveries:['deliveries','New delivery'],
  history:['stock-receipts','New stock receipt'],
};
const ordinaryColumns=[['number','Record'],['name','Name / description'],['account','Account / location'],['date','Date'],['status','Status'],['total','Total / qty']];
const bankLedgerAccounts=state=>new Set((state.bankAccounts||[]).filter(bank=>!isArchived(bank)&&bank.account_id).map(bank=>bank.account_id));
const itemColumns=[['number','Item code'],['name','Item description'],['manufacturer','Manufacturer part #'],['classification','Category / brand'],['status','Status'],['quantity','On hand']];
function recordColumns(feature) {
  if(feature.report==='sales')return [['number','Invoice'],['account','Customer'],['branch','Branch'],['channel','Sales channel'],['salesperson','Salesperson'],['date','Invoice date'],['status','Status'],['total','Invoiced amount']];
  if(feature.key==='activity-logs')return [['number','Record'],['actor','Actor'],['account','Branch'],['date','Timestamp'],['status','Action']];
  if(feature.entity==='products')return itemColumns;
  if(feature.report==='stock'||feature.report==='movements')return [['number','Reference'],['name','Item'],['account','Branch'],['date','Date'],['status','Status'],['total','Quantity']];
  const fieldLabel={invoices:'Customer',quotations:'Customer',purchases:'Supplier',purchaseQuotes:'Supplier',purchaseReceipts:'Supplier',purchaseReturns:'Supplier',transfers:'From → to',transferReceipts:'Receiving branch',deliveries:'Customer'}[feature.entity];
  if(!fieldLabel)return ordinaryColumns;
  return [['number','Document no.'],['name','Remarks / description'],['account',fieldLabel],['date','Document date'],['status','Status'],['total','Amount']];
}
const displayStatus=value=>String(value||'').replaceAll('_',' ');
const statusTone=status=>{
  const label=String(status).toLowerCase();
  if(['posted','paid','received','approved','accepted','completed','active','available','invoiced','converted'].includes(label))return 'positive';
  if(/partial|awaiting|pending|unpaid|overdue|low/.test(label))return 'attention';
  if(/sent|dispatched|ready|delivered|transit/.test(label))return 'progress';
  return 'neutral';
};
const emptyLine=()=>({product_id:'',quantity:'1',unit_price:''});

export function makeERPComponents({React,Link,useLocation,useNavigate,useParams,useDemo,LoginBrand,Icons}) {
  const h=React.createElement;
  const {useState,useEffect,useMemo,useRef,useId}=React;
  const btn=(label,onClick,props={})=>h('button',{type:'button',className:'erp-button',onClick,...props},label);
  const primary=(label,onClick,props={})=>btn(label,onClick,{className:'erp-button erp-primary',...props});
  const link=(label,to,props={})=>h(Link,{to,className:'erp-button',...props},label);
  const title=(name,subtitle,actions,domain)=>h('header',{className:'erp-page-heading'},
    h('div',null,h('nav',{'aria-label':'Breadcrumb',className:'erp-breadcrumb'},
      h(Link,{to:'/demo/dashboard'},'Workspace'),domain&&h('span',null,'/'),domain&&h('span',null,domain)),
      h('h1',null,name),subtitle&&h('p',null,subtitle),h(ContextActions)),
    actions&&h('div',{className:'erp-heading-actions'},actions));
  const flash=(message,error=true)=>message&&h('p',{role:error?'alert':'status',className:error?'erp-error':'erp-success'},message);
  const panel=(children,props={})=>h('section',{className:'erp-panel',...props},children);
  const sortHeader=([key,label],sort,setSort)=>h('th',{key,scope:'col',
    'aria-sort':sort[0]===key?(sort[1]===1?'ascending':'descending'):undefined},
    btn(label+(sort[0]===key?(sort[1]===1?' ↑':' ↓'):''),()=>setSort([key,sort[0]===key?-sort[1]:1]),{className:'erp-sort'}));
  const keyFor=(row)=>row.id || numberOf(row);
  function Modal({heading,children,onClose,print=false,drawer=false}) {
    const dialog=useRef(null);
    const label=useId();
    useEffect(()=>{dialog.current?.showModal();},[]);
    return h('dialog',{ref:dialog,className:`erp-dialog${print?' erp-print':drawer?' erp-drawer':''}`,'aria-labelledby':label,onCancel:onClose},
      h('header',{className:'erp-toolbar erp-noprint'},h('h2',{id:label},heading),btn('×',onClose,{className:'erp-button erp-modal-close','aria-label':'Close dialog'})),
      children);
  }
  function Entry({field,state,value,onChange}) {
    const inputId=useId();
    const list=state[field.type];
    const text=field.type==='arabic';
    const props={id:inputId,value:value??'',onChange:event=>onChange(event.target.value),required:field.required,'aria-label':field.label,dir:text?'rtl':undefined};
    let content;
    if(Array.isArray(list)&&field.type==='products') content=h(ItemLookup,{state,value,onChange,inputId,label:field.label,required:field.required});
    else if(Array.isArray(list)||field.type.includes('|')) {
      const options=Array.isArray(list)?list.filter(x=>!isArchived(x)||x.id===value).map(x=>[x.id,labelOf(x,field.type)]):field.type.split('|').map(x=>[x,x]);
      content=h('select',props,h('option',{value:''},'Select…'),options.map(([id,label])=>h('option',{key:id,value:id},label)));
    } else if(field.type==='textarea') content=h('textarea',{...props,rows:3});
    else {
      const numeric=['money','quantity','cost','percent'].includes(field.type);
      content=h('input',{...props,type:numeric?'number':['date','email'].includes(field.type)?field.type:'text',min:numeric?0:undefined,max:field.type==='percent'?100:undefined,step:numeric?'any':undefined,size:16});
    }
    return h('div',{className:'erp-field'},h('label',{htmlFor:inputId},field.label,field.required?' *':''),content);
  }
  function ItemLookup({state,value,onChange,label='Item',required,inputId}) {
    const listId=useId();
    const selected=find(state,'products',value);
    const [input,setInput]=useState(selected?labelOf(selected,'products'):'');
    useEffect(()=>{setInput(selected?labelOf(selected,'products'):'');},[value]);
    const options=state.products.filter(x=>x.status!=='archived');
    return h(React.Fragment,null,h('input',{id:inputId,list:listId,value:input,required,placeholder:'Search item code or part',autoComplete:'off','aria-label':label,onChange:event=>{
      const raw=event.target.value;
      setInput(raw);
      const exact=options.find(x=>[labelOf(x,'products'),x.sku,x.barcode,x.part_number,x.oem_number].some(y=>y&&searchText(y)===searchText(raw)));
      if(exact)onChange(exact.id);
      else if(value)onChange('');
    }}),h('datalist',{id:listId},options.map(p=>h('option',{key:p.id,value:labelOf(p,'products')},p.part_number||''))));
  }

  function Login() {
    const {data,repository}=useDemo();
    const navigate=useNavigate();
    const [name,setName]=useState(data.profile.name||'Demo Operator');
    const [role,setRole]=useState(data.profile.role||'demo-admin');
    const [error,setError]=useState('');
    return h('div',{className:'min-h-screen grid lg:grid-cols-[1.02fr_1fr] bg-background'},
      h(LoginBrand),
      h('main',{className:'flex items-center justify-center px-5 py-10 sm:px-10'},
        h('div',{className:'w-full max-w-[400px] erp-login-panel'},
          h('div',{className:'lg:hidden flex items-center gap-3'},h('span',{className:'w-10 h-10 rounded-lg bg-brand text-white font-heading font-bold inline-flex items-center justify-center'},'AB'),h('strong',{className:'font-heading'},'AL BATRA')),
          h('div',null,h('p',{className:'text-[10px] font-bold uppercase tracking-[0.18em] text-brand'},'DEMO WORKSPACE'),h('h1',{className:'font-heading text-[26px] font-extrabold tracking-tight mt-2'},'Open Al Batra'),h('p',{className:'mt-2 text-sm text-muted-foreground'},'Changes are saved in this browser.')),
          h('form',{className:'erp-space',onSubmit:event=>{event.preventDefault();try{repository.profile({name:name.trim(),role});navigate('/demo',{replace:true});}catch(e){setError(e.message);}}},
            h('label',{className:'erp-field'},'Display name',h('input',{required:true,value:name,maxLength:80,onChange:e=>setName(e.target.value)})),
            h('label',{className:'erp-field'},'Demo role',h('select',{value:role,onChange:e=>setRole(e.target.value)},data.roles.filter(x=>!isArchived(x)).map(x=>h('option',{key:x.id,value:x.id},x.name)))),
            flash(error),h('button',{className:'erp-button erp-primary',type:'submit'},'Enter demo')),
          h('a',{href:'/login',className:'text-xs font-semibold text-muted-foreground hover:text-brand'},'Staff sign-in'))));
  }
  function TopBar() {
    const {data,repository}=useDemo();
    const navigate=useNavigate();
    const location=useLocation();
    const [query,setQuery]=useState('');
    const [open,setOpen]=useState(false);
    const [profile,setProfile]=useState(false);
    const [gridOpen,setGridOpen]=useState(false);
    const [error,setError]=useState('');
    const input=useRef(null);
    const change=patch=>{try {repository.profile(patch);setError('');}catch(e){setError(e.message);}};
    useEffect(()=>{setOpen(false);setQuery('');setGridOpen(false);},[location.pathname]);
    useEffect(()=>{
      const onKey=e=>{
        if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();input.current?.focus();setOpen(true);}
        if(e.key==='Escape')setOpen(false);
      };
      document.addEventListener('keydown',onKey);return()=>document.removeEventListener('keydown',onKey);
    },[]);
    const q=searchText(query);
    const modules=q?[...workspaceMenu,...oracleMenu.filter(x=>!workspaceLabels.has(x.key))].filter(x=>searchText(`${x.group} ${x.label} ${features[x.key]?.label||''}`).includes(q)).slice(0,7):[];
    const items=q?data.products.filter(x=>searchText(`${x.sku} ${x.part_number} ${x.name} ${x.description_ar}`).includes(q)).slice(0,6):[];
    const first=modules[0]?routeFor(modules[0].key):items[0]?`${routeFor('items')}?record=${encodeURIComponent(items[0].id)}`:'';
    return h('div',{className:'erp-top'},
      h('form',{className:'erp-search',onSubmit:e=>{e.preventDefault();if(first)navigate(first);}},
        h('input',{ref:input,placeholder:'Search functions or items',value:query,onFocus:()=>setOpen(true),onChange:e=>{setQuery(e.target.value);setOpen(true);},'aria-label':'Global search'}),
        open&&q&&h('div',{className:'erp-search-results'},modules.map(x=>link(x.label,routeFor(x.key),{key:x.key})),items.map(x=>link(labelOf(x,'products'),`${routeFor('items')}?record=${encodeURIComponent(x.id)}`,{key:x.id})),!first&&h('p',null,'No matches.'))),
      h('select',{value:data.profile.branch_id,'aria-label':'Workspace branch',onChange:e=>change({branch_id:e.target.value})},h('option',{value:'all'},'All branches'),data.branches.filter(x=>!isArchived(x)).map(x=>h('option',{key:x.id,value:x.id},x.name))),
      link('Dashboard','/demo/dashboard',{className:'erp-button erp-dashboard-link','aria-current':['/demo','/demo/dashboard'].includes(location.pathname)?'page':undefined}),
      h('div',{className:'erp-mode-toggle',role:'group','aria-label':'Navigation view'},
        btn('Sidebar',()=>{change({navigation:'sidebar'});setGridOpen(false);},{'aria-pressed':data.profile.navigation!=='grid'}),
        btn('Grid',()=>{change({navigation:'grid'});if(!['/demo','/demo/dashboard'].includes(location.pathname))setGridOpen(true);},{'aria-pressed':data.profile.navigation==='grid'})),
      gridOpen&&data.profile.navigation==='grid'&&h(Modal,{heading:'Main Menu',onClose:()=>setGridOpen(false)},h('div',{className:'erp-dialog-body'},h(WorkspaceGrid,{onNavigate:()=>setGridOpen(false)}))),
      btn(data.profile.name,()=>setProfile(true),{className:'erp-button erp-profile'}),
      profile&&h(Modal,{heading:'Demo profile',onClose:()=>setProfile(false)},h('div',{className:'erp-dialog-body'},h('p',null,data.profile.name),h('label',{className:'erp-field'},'Demo role',h('select',{value:data.profile.role,onChange:e=>change({role:e.target.value})},data.roles.filter(x=>!isArchived(x)).map(x=>h('option',{value:x.id,key:x.id},x.name)))),flash(error),link('Switch demo user','/demo/login'))));
  }
  function SidebarDomain({domain,entries,onNavigate}) {
    const Icon=Icons[menuIcons[domain]]||Icons.FileText;
    const location=useLocation();
    const disclosure=useRef(null);
    const active=entries.some(entry=>routeFor(entry.key)===location.pathname||`/demo/operations/${entry.key}`===location.pathname);
    useEffect(()=>{if(active&&disclosure.current)disclosure.current.open=true;},[active,location.pathname]);
    return h('details',{ref:disclosure,className:'erp-sidebar-domain'},
      h('summary',{className:'erp-sidebar-summary'},h(Icon,{'aria-hidden':true}),h('span',null,domain)),
      h('div',{className:'erp-sidebar-items'},entries.map(entry=>{
        const href=routeFor(entry.key);
        const current=location.pathname===href||location.pathname===`/demo/operations/${entry.key}`;
        return h(Link,{key:entry.key,to:href,onClick:onNavigate,className:'erp-sidebar-link', 'aria-current':current?'page':undefined},entry.label);
      })));
  }
  function SidebarFunctions({onNavigate}) {
    return Array.from(menuGroups,([domain,entries])=>h(SidebarDomain,{key:domain,domain,entries,onNavigate}));
  }
  function WorkspaceGrid({onNavigate}) {
    const {pathname}=useLocation();
    return h('nav',{'aria-label':'ERP module grid',className:'erp-workspace-grid'},
      !onNavigate&&h('h2',{className:'font-heading text-sm font-bold'},'Main Menu'),
      h('div',{className:'erp-tiles'},workspaceMenu.map(entry=>{
        const href=routeFor(entry.key);
        const Icon=Icons[menuIcons[entry.group]]||Icons.FileText;
        return h(Link,{key:entry.key,to:href,onClick:onNavigate,className:'erp-tile','aria-current':pathname===href?'page':undefined},
          h('span',{className:'erp-tile-icon'},h(Icon,{'aria-hidden':true})),h('span',null,entry.label),h('span',{className:'erp-tile-arrow','aria-hidden':true},'↗'));
      })));
  }
  function DashboardLayout({children}) {
    const {data}=useDemo();
    const preferences=dashboardPreferences(data.profile);
    const [metrics,performance,branches,activity]=children;
    const shortcuts=(heading,keys)=>panel(h(React.Fragment,null,h('h2',null,heading),
      h('div',{className:'erp-actions'},keys.map(key=>link(workspaceLabels.get(key).label,routeFor(key),{key})))));
    const widgets={metrics,performance,branches,activity,
      accounting:shortcuts('Accounting shortcuts',['ledger','customer-receipt-vouchers','supplier-payments','journal-entries']),
      shop:shortcuts('Shop shortcuts',['pos','quotes','stock-receipts','transfers'])};
    const visible=preferences.order.filter(key=>!preferences.hidden.includes(key));
    return visible.length
      ? visible.map(key=>h(React.Fragment,{key},widgets[key]))
      : panel(link('Choose dashboard widgets',routeFor('app-settings')));
  }
  function DashboardHero({snapshot}) {
    const {data,repository}=useDemo();
    const [error,setError]=useState('');
    const {name,preset}=dashboardPreferences(data.profile);
    const scope=snapshot.scope?snapshot.branches[0]?.name:'All branches';
    const shops=[['all','All branches'],...data.branches.filter(row=>!isArchived(row)).map(row=>[row.id,row.name])];
    const switchShop=branch=>{
      try {repository.profile({branch_id:branch});setError('');}
      catch(error) {setError(error.message);}
    };
    return h(React.Fragment,null,h('header',{className:'erp-dashboard-hero'},
      h('div',{className:'erp-hero-copy'},
        h('p',{className:'erp-hero-scope'},h('span',{'aria-hidden':true}),scope),
        h('h1',null,name||(snapshot.scope?`${scope} Dashboard`:`${dashboardPresets[preset].label} Dashboard`))),
      h('div',{className:'erp-hero-actions'},
        link('Customize dashboard',routeFor('app-settings'),{className:'erp-button erp-hero-secondary'}),
        link('Sales invoices',routeFor('sales-invoices'),{className:'erp-button erp-hero-secondary'}),
        link('New quotation',routeFor('quotes')+'?new=1',{className:'erp-button erp-primary'}))),
      h('div',{className:'erp-shop-tabs',role:'group','aria-label':'Shop dashboards'},
        shops.map(([id,label])=>btn(label,()=>switchShop(id),{key:id,'aria-pressed':(snapshot.scope||'all')===id}))),
      flash(error));
  }

  function AppSettings() {
    const {data,repository}=useDemo();
    const [message,setMessage]=useState(null);
    const branch=data.profile.branch_id||'all';
    const change=patch=>{
      try {repository.profile(patch);setMessage(null);}
      catch(error) {setMessage({text:error.message,error:true});}
    };
    return h('div',{className:'erp-space erp-preferences'},
      title('App Settings','Customize and save a layout for each shop.',link('View dashboard',routeFor('dashboard')),'Settings'),
      message&&flash(message.text,message.error),
      panel(h(React.Fragment,null,h('h2',null,'Navigation and shop'),
        h('div',{className:'erp-preference-options'},
          h('label',{className:'erp-field'},'Navigation layout',
            h('select',{value:data.profile.navigation||'sidebar',onChange:event=>change({navigation:event.target.value})},
              h('option',{value:'sidebar'},'Sidebar'),h('option',{value:'grid'},'Grid'))),
          h('label',{className:'erp-field'},'Dashboard to customize',
            h('select',{value:branch,onChange:event=>change({branch_id:event.target.value})},h('option',{value:'all'},'All branches'),
              data.branches.filter(row=>!isArchived(row)).map(row=>h('option',{key:row.id,value:row.id},row.name))))))),
      h(DashboardEditor,{key:branch,branch}),
      h(POSPermissions));
  }

  function POSPermissions() {
    const {data,repository}=useDemo();
    const [message,setMessage]=useState(null);
    const canManage=data.profile.role==='demo-admin';
    const people=data.demoUsers.filter(user=>!isArchived(user));
    return panel(h('div',{className:'erp-space'},
      h('h2',null,'POS salesperson access'),
      h('p',null,canManage?'Add salespeople in Employees, then grant access here. An assigned home branch limits where the salesperson can open a shift.':'Use the Demo Administrator profile to change POS access.'),
      link('Manage employees',routeFor('users')),
      message&&flash(message.text,message.error),
      people.map(user=>h('label',{key:user.id,className:'erp-field'},
        h('span',null,user.name+' · '+(user.branch_id?branchName(data,user.branch_id):'All branches')),
        h('select',{'aria-label':`POS access for ${user.name}`,value:user.pos_enabled?'allowed':'denied',disabled:!canManage,
          onChange:event=>{
            try {
              repository.setPOSPermission(user.id,event.target.value==='allowed');
              setMessage({text:'POS access saved.',error:false});
            } catch(error) {setMessage({text:error.message,error:true});}
          }},h('option',{value:'denied'},'No POS access'),h('option',{value:'allowed'},'POS allowed'))))));
  }

  function POSShiftGate({Terminal}) {
    const {data,repository}=useDemo();
    const shift=activePOSShift(data);
    const branches=data.branches.filter(branch=>!isArchived(branch));
    const [branch,setBranch]=useState(()=>branches.find(shop=>shop.id===data.profile.branch_id)?.id||branches[0]?.id||'');
    const [seller,setSeller]=useState('');
    const [opening,setOpening]=useState('0');
    const [closing,setClosing]=useState(false);
    const [counted,setCounted]=useState('');
    const [cartSize,setCartSize]=useState(0);
    const [error,setError]=useState('');
    const currency=data.settings.currency;
    const people=allowedPOSSalespeople(data,branch);
    const fmt=value=>money(value,currency);
    const timestamp=value=>new Date(value).toLocaleString();
    const open=event=>{
      event.preventDefault();
      try {
        repository.openPOSShift({userId:seller,branch,openingCash:opening});
        setOpening('0');setError('');
      } catch(err) {setError(err.message);}
    };
    const close=event=>{
      event.preventDefault();
      try {
        repository.closePOSShift({shiftId:shift.id,countedCash:counted});
        setClosing(false);setCounted('');setSeller('');setCartSize(0);setError('');
      } catch(err) {setError(err.message);}
    };
    const reportLink=userId=>routeFor('sales-report')+'?period=month&channel=POS'+(userId?'&salesperson='+encodeURIComponent(userId):'');
    const history=data.posShifts.filter(entry=>entry.closed_at);
    if(shift) {
      const totals=posShiftTotals(data,shift);
      return h('div',{className:'erp-space'},
        panel(h('div',{className:'erp-space'},
          h('h2',null,'Open POS shift'),
          h('p',null,`${shift.salesperson} · ${shift.branch_name}`),
          h('p',null,`Logged in ${timestamp(shift.opened_at)} · Opening cash ${fmt(shift.opening_cash)} · Expected cash ${fmt(totals.expected_cash)}`),
          h('div',{className:'erp-actions'},
            link('My sales this month',reportLink(shift.salesperson_id)),
            btn('Log out of POS',()=>{setClosing(true);setError('');},{disabled:closing})),
          closing&&h('form',{className:'erp-space',onSubmit:close},
            h('p',null,`Expected drawer cash is ${fmt(totals.expected_cash)}.`),
            cartSize>0&&h('p',null,'Closing the shift discards the unposted cart.'),
            h('label',{className:'erp-field'},'Counted closing cash (optional)',
              h('input',{type:'number',min:'0',step:'0.01',value:counted,onChange:event=>setCounted(event.target.value)})),
            h('div',{className:'erp-actions'},btn('Continue shift',()=>setClosing(false)),
              h('button',{type:'submit',className:'erp-button erp-primary'},'Close shift'))),
          flash(error))),
        h(Terminal,{key:shift.id,shift,onCartChange:setCartSize}));
    }
    return h('div',{className:'erp-space erp-preferences'},
      title('Point of Sale','Log in to a demo shift before ringing up sales.',link('Monthly salesperson sales',reportLink()),'Sales'),
      panel(h('form',{className:'erp-space',onSubmit:open},
        h('h2',null,'POS login'),
        h('label',{className:'erp-field'},'POS branch',
          h('select',{value:branch,onChange:event=>{setBranch(event.target.value);setSeller('');}},
            branches.map(shop=>h('option',{value:shop.id,key:shop.id},shop.name)))),
        h('label',{className:'erp-field'},'Salesperson',
          h('select',{value:seller,onChange:event=>setSeller(event.target.value),required:true},
            h('option',{value:''},'Select a salesperson'),people.map(user=>h('option',{value:user.id,key:user.id},user.name)))),
        h('label',{className:'erp-field'},'Opening cash',
          h('input',{type:'number',required:true,min:'0',step:'0.01',value:opening,onChange:event=>setOpening(event.target.value)})),
        !people.length&&h('p',null,'Grant POS access for this branch in App Settings.'),
        h('div',{className:'erp-actions'},
          h('button',{type:'submit',className:'erp-button erp-primary',disabled:!seller},'Log in to POS'),
          link('Manage POS access',routeFor('app-settings'))),
        flash(error))),
      history.length>0&&panel(h('div',{className:'erp-space'},
        h('h2',null,'Closed shifts'),
        h('div',{className:'erp-table-wrap'},h('table',{className:'erp-table'},
          h('thead',null,h('tr',null,['Salesperson','Branch','Login','Logout','Opening cash','Sales','Expected cash','Counted cash','Cash difference'].map(label=>
            h('th',{key:label,scope:'col'},label)))),
          h('tbody',null,history.map(entry=>h('tr',{key:entry.id},
            [entry.salesperson,entry.branch_name,timestamp(entry.opened_at),timestamp(entry.closed_at),fmt(entry.opening_cash),
              `${entry.sales} · ${fmt(entry.invoiced)}`,fmt(entry.expected_cash),
              entry.counted_cash===null?'—':fmt(entry.counted_cash),entry.cash_difference===null?'—':fmt(entry.cash_difference)]
              .map((value,index)=>h('td',{key:index},value))))))))));
  }

  function DashboardEditor({branch}) {
    const {data,repository}=useDemo();
    const saved=dashboardPreferences(data.profile,branch);
    const [draft,setDraft]=useState(saved);
    const [message,setMessage]=useState(null);
    const {preset,order,hidden}=draft;
    const edit=patch=>{setDraft({...draft,...patch});setMessage(null);};
    const save=event=>{
      event.preventDefault();
      try {
        repository.saveDashboard(branch,draft);
        setDraft(normalizeDashboardLayout(draft));
        setMessage({text:'Dashboard saved for this shop.',error:false});
      } catch(error) {setMessage({text:error.message,error:true});}
    };
    const move=(index,direction)=>{
      const next=[...order];
      [next[index],next[index+direction]]=[next[index+direction],next[index]];
      edit({order:next});
    };
    return h('form',{className:'erp-space',onSubmit:save},
      message&&flash(message.text,message.error),
      panel(h(React.Fragment,null,h('h2',null,'Dashboard layout'),
        h('div',{className:'erp-preference-options'},
          h('label',{className:'erp-field'},'Dashboard name',h('input',{value:draft.name,maxLength:80,onChange:event=>edit({name:event.target.value})})),
          h('label',{className:'erp-field'},'Dashboard preset',
            h('select',{value:preset,onChange:event=>edit(normalizeDashboardLayout({name:draft.name,preset:event.target.value}))},
              Object.entries(dashboardPresets).map(([value,{label}])=>h('option',{key:value,value},label))))))),
      panel(h(React.Fragment,null,
        h('div',{className:'erp-toolbar'},h('h2',null,'Dashboard widgets'),btn('Reset preset',()=>edit(normalizeDashboardLayout({name:draft.name,preset})))),
        h('ul',{className:'erp-widget-list'},order.map((key,index)=>h('li',{key},
          h('label',null,h('input',{type:'checkbox',checked:!hidden.includes(key),onChange:event=>edit({hidden:event.target.checked?hidden.filter(value=>value!==key):[...hidden,key]})}),dashboardWidgets[key]),
          h('span',{className:'erp-actions'},
            btn('↑',()=>move(index,-1),{disabled:index===0,'aria-label':`Move ${dashboardWidgets[key]} up`}),
            btn('↓',()=>move(index,1),{disabled:index===order.length-1,'aria-label':`Move ${dashboardWidgets[key]} down` }))))))),
      h('div',{className:'erp-actions'},h('button',{type:'submit',className:'erp-button erp-primary'},'Save dashboard'),
        btn('Discard edits',()=>{setDraft(saved);setMessage(null);})));
  }

  function LinkedWorkspace({screen}) {
    const entry=workspaceLabels.get(screen);
    const destinations=linkedWorkspaces[screen]||[];
    return h('div',{className:'erp-space'},
      title(entry.label,screen==='general-reports'?undefined:'This workflow is pending implementation in the demo.',null,entry.group),
      destinations.length>0&&panel(h(React.Fragment,null,h('h2',null,'Available workspaces'),
        h('div',{className:'erp-actions'},destinations.map(([label,key])=>link(label,routeFor(key),{key}))))));
  }

  function PrintPreferences({templates=false}) {
    const {data,repository}=useDemo();
    const options=data.settings.erpPrint||{};
    const [kind,setKind]=useState('sales-invoices');
    const template=options.templates?.[kind]||{};
    const [message,setMessage]=useState(null);
    const [draft,setDraft]=useState(null);
    const current=draft||(templates?template:options);
    const edit=(key,value)=>setDraft({...current,[key]:value});
    const save=event=>{
      event.preventDefault();
      try {
        repository.updateSettings({erpPrint:templates?{...options,templates:{...options.templates,[kind]:current}}:{...options,...current}});
        setDraft(null);
        setMessage({text:'Print preferences saved.',error:false});
      } catch(error) {setMessage({text:error.message,error:true});}
    };
    const paper=['A4','Letter'].includes(current.paper)?current.paper:'A4';
    return h('div',{className:'erp-space erp-preferences'},
      title(templates?'Document Templates':'Print Settings',undefined,undefined,'Settings'),
      message&&flash(message.text,message.error),
      panel(h('form',{className:'erp-space',onSubmit:save},
        templates?h(React.Fragment,null,
          h('label',{className:'erp-field'},'Document type',
            h('select',{value:kind,onChange:event=>{setKind(event.target.value);setDraft(null);setMessage(null);}},
              ['sales-invoices','quotes','deliveries','purchase-orders','transfers'].map(key=>h('option',{key,value:key},workspaceLabels.get(key).label)))),
          h('label',{className:'erp-field'},'Heading',h('input',{value:current.heading||'',maxLength:100,onChange:event=>edit('heading',event.target.value),placeholder:workspaceLabels.get(kind).label})),
          h('label',{className:'erp-field'},'Footer',h('textarea',{value:current.footer||'',maxLength:250,onChange:event=>edit('footer',event.target.value)})))
        :h(React.Fragment,null,
          h('label',{className:'erp-field'},'Paper size',h('select',{value:paper,onChange:event=>edit('paper',event.target.value)},h('option',null,'A4'),h('option',null,'Letter'))),
          h('label',null,h('input',{type:'checkbox',checked:current.remarks!==false,onChange:event=>edit('remarks',event.target.checked)}),' Include remarks'),
          h('label',null,h('input',{type:'checkbox',checked:current.barcode!==false,onChange:event=>edit('barcode',event.target.checked)}),' Include barcode')),
        h('div',{className:'erp-actions'},h('button',{type:'submit',className:'erp-button erp-primary'},'Save settings'),link('Open a document for print preview',routeFor(kind))))));
  }

  function DashboardMetrics({view}) {
    const metrics=[
      ['Total sales',view.totalSales,'Invoiced in period','Receipt','sales-report'],
      ['Recent sales',view.recentSales,'Last 7 days','TrendingUp','sales-report'],
      ['Outstanding receivables',view.receivables,'Unpaid invoice balances','CreditCard','customer-outstanding'],
      ['Inventory value',view.inventoryValue,'At purchase cost','Boxes','branch-stock'],
    ];
    const counts=[
      ['Total orders',view.totalOrders],['Pending orders',view.pendingOrders],['Completed orders',view.completedOrders],
      ['Products',view.productCount],['Low stock',view.lowStock.length],['Open quotations',view.pendingQuotes],
    ];
    return h('section',{className:'erp-dashboard-metrics','aria-label':'Business indicators'},
      h('div',{className:'erp-metric-cards'},metrics.map(([label,value,note,icon,key],index)=>{
        const Icon=Icons[icon];
        return h(Link,{className:`erp-metric-card erp-metric-${index}`,key:label,to:routeFor(key)+(index===1?'?period=7':'')},
          h('div',{className:'erp-metric-meta'},h('span',{className:'erp-metric-icon'},h(Icon,{'aria-hidden':true})),h('span',{'aria-hidden':true},'↗')),
          h('span',{className:'erp-metric-label'},label),h('strong',null,money(value,view.currency)),
          h('span',{className:'erp-metric-note'},note));
      })),
      h('dl',{className:'erp-metric-counts'},counts.map(([label,value])=>h('div',{key:label},h('dt',null,label),h('dd',null,Number(value).toLocaleString())))));
  }

  function DashboardOverview({snapshot}) {
    const {data,repository}=useDemo();
    const [sort,setSort]=useState(['name',1]);
    const currency=data.settings.currency;
    const format=value=>money(value,currency);
    const columns=[['name','Branch'],['stockedItems','Stocked items'],['invoiced','Invoiced sales'],['receivables','Customer outstanding'],['payables','Supplier outstanding'],['incomingTransfers','Incoming transfers']];
    return h('section',{className:'erp-space erp-branch-overview','aria-label':'Branch overview'},
      h('div',{className:'erp-toolbar erp-dashboard-heading'},
        h('div',null,h('h2',{className:'font-heading text-sm font-bold'},'Branch overview'),h('p',{className:'text-xs text-muted-foreground'},snapshot.clientItems?`${snapshot.clientItems} client items in the catalogue. Stock and financial figures come from demo transactions.`:'Built-in demo records.'))),
      flash(repository.startupError),
      h('div',{className:'erp-table-wrap'},h('table',{className:'erp-table'},
        h('thead',null,h('tr',null,columns.map(column=>sortHeader(column,sort,setSort)))),
        h('tbody',null,sortRows(snapshot.branches,sort).map(row=>h('tr',{key:row.id},
          h('th',{scope:'row'},row.name),h('td',null,row.stockedItems),h('td',null,row.invoiceCount?format(row.invoiced):'—'),
          h('td',null,format(row.receivables)),h('td',null,format(row.payables)),h('td',null,row.incomingTransfers)))))));
  }

  function ContextActions() {
    const {pathname}=useLocation();
    const keys=related[pathname];
    if(!keys)return null;
    return h('nav',{'aria-label':'Related actions',className:'erp-context-actions'},
      keys.map(key=>link(features[key].label,routeFor(key),{key})));
  }

  function RecordForm({feature,state,record,sourceId,repository,onClose,onSaved}) {
    function selectSource(current,value) {
      if(!value)return {...current,source_id:''};
      const table=feature.fields.find(f=>f.key==='source_id')?.type;
      const source=find(state,table,value);
      if(!source||isArchived(source))return current;
      const related=state[feature.entity]?.filter(x=>x.id!==record?.id&&x.source_id===value&&['posted','delivered','invoiced'].includes(x.status))||[];
      const used=new Map();
      for(const d of related) for(const line of d.items||[])used.set(line.product_id,(used.get(line.product_id)||0)+Number(line.quantity));
      const lines=source.items?.map(x=>{
        const remaining=feature.post==='purchaseReceipt'?Math.max(0,x.quantity-(x.received_qty||0)):Math.max(0,x.quantity-(used.get(x.product_id)||0));
        if(feature.post!=='purchaseReceipt')used.set(x.product_id,Math.max(0,(used.get(x.product_id)||0)-x.quantity));
        return {...x,quantity:remaining,unit_price:x.unit_price??x.unit_cost??(x.quantity?x.total/x.quantity:0)};
      }).filter(x=>x.quantity>0);
      return {...current,source_id:value,branch_id:(feature.post==='transferReceipt'?source.to_branch_id:source.branch_id)||current.branch_id,customer_id:source.customer_id||current.customer_id,supplier_id:source.supplier_id||current.supplier_id,items:feature.lines?(lines?.length?lines:[emptyLine()]):current.items};
    }
    const [form,setForm]=useState(()=>{
      const initial={
        ...record,
        ...(feature.fields.some(f=>f.key==='date')?{date:entityDate(record||{})||today()}:{}),
        ...(feature.fields.some(f=>f.key==='branch_id')?{branch_id:record?.branch_id||(state.profile.branch_id==='all'?state.branches.find(branch=>!isArchived(branch))?.id:state.profile.branch_id)}:{}),
        ...(feature.journal?{lines:record?.lines||[{account:'',debit:'',credit:''},{account:'',debit:'',credit:''}]}:{}),
        ...(feature.lines?{items:record?.items?.map(x=>({...x,unit_price:x.unit_price??x.unit_cost??((x.total||0)/x.quantity||0)}))||[emptyLine()]}:{})
      };
      return !record&&sourceId?selectSource(initial,sourceId):initial;
    });
    const [error,setError]=useState('');
    const set=(key,value)=>setForm(current=>key==='source_id'?selectSource(current,value):{...current,[key]:value});
    const cost=feature.receiptCost&&stockReceiptCosts(form.items,feature.receiptCost==='percentage'?form.cost_percent:0);
    const changeLine=(index,key,value)=>setForm(current=>({...current,items:current.items.map((line,i)=>i!==index?line:{...line,[key]:value,...(key==='product_id'?{unit_price:(feature.group==='Purchases'||['stockIn','adjust','stockOut'].includes(feature.post))?find(state,'products',value)?.cost_price??0:historicalPrice(state,value,current.customer_id,current.branch_id)}:{})})}));
    return h(Modal,{heading:`${record?'Edit':'New'} · ${feature.label}`,onClose,drawer:true},
      h('form',{className:'erp-dialog-body erp-space erp-entry-form',onSubmit:event=>{
        event.preventDefault();
        try {onSaved(repository.save(feature,form,record?.id));} catch(err) {setError(err.message);}
      }},
        feature.proposed&&h('p',{className:'erp-notice'},'Proposed workflow · Requires client validation'),
        h('section',{className:'erp-form-section'},h('h3',null,feature.master?'Record details':'Document details'),h('div',{className:'erp-fields'},feature.fields.map(f=>h(Entry,{key:f.key,field:f,state,value:form[f.key],onChange:value=>set(f.key,value)})))),
        feature.entity==='products'&&btn('Generate barcode from item code',()=>{const barcode=String(form.sku||'').trim().toUpperCase();if(!barcode||!/^[0-9A-Z .$/+%\-]+$/.test(barcode)){setError('Enter an item code using Code 39 letters, numbers or punctuation.');return;}set('barcode',barcode);setError('');},{disabled:!form.sku}),
        feature.lines&&h('section',{className:'erp-space erp-form-section'},h('h3',null,'Item lines'),
          h('div',{className:'erp-lines'},form.items.map((x,i)=>h('div',{className:'erp-line',key:i},
            h('div',{className:'erp-field'},h('span',null,`Item ${i+1}`),h(ItemLookup,{state,value:x.product_id,onChange:value=>changeLine(i,'product_id',value),label:`Item ${i+1}`,required:true})),
            h('label',{className:'erp-field'},'Quantity',h('input',{type:'number',min:'0.001',step:'0.001',required:true,value:x.quantity,onChange:e=>changeLine(i,'quantity',e.target.value)})),
            h('label',{className:'erp-field'},feature.receiptCost?'Base unit cost':'Unit price',h('input',{type:'number',min:0,step:'any',required:Boolean(feature.receiptCost),value:x.unit_price,onChange:e=>changeLine(i,'unit_price',e.target.value)})),
            btn('Remove line',()=>set('items',form.items.filter((_,index)=>index!==i)),{disabled:form.items.length===1})))),
          h('div',{className:'erp-toolbar'},btn('Add line',()=>set('items',[...form.items,emptyLine()])),h('strong',null,money(cost?.total??(form.items.reduce((sum,x)=>sum+Number(x.quantity||0)*Number(x.unit_price||0),0)-Number(form.discount||0)),state.settings.currency)))),
        feature.receiptCost==='percentage'&&cost&&h('p',null,`Base ${money(cost.base,state.settings.currency)} · Landed-cost charge ${money(cost.surcharge,state.settings.currency)}`),
        feature.journal&&h('section',{className:'erp-space erp-form-section'},h('h3',null,'Journal lines'),
          form.lines.map((line,index)=>h('div',{className:'erp-line',key:index},
            ...[{key:'account',label:'Account',type:'demoAccounts',required:true},{key:'debit',label:'Debit',type:'money'},{key:'credit',label:'Credit',type:'money'}].map(field=>h(Entry,{key:field.key,field,state,value:line[field.key],onChange:value=>set('lines',form.lines.map((row,i)=>i===index?{...row,[field.key]:value}:row))})),
            btn('Remove line',()=>set('lines',form.lines.filter((_,i)=>i!==index)),{disabled:form.lines.length<=2}))),
          btn('Add journal line',()=>set('lines',[...form.lines,{account:'',debit:'',credit:''}]))),
        flash(error),h('div',{className:'erp-actions erp-form-footer'},btn('Cancel',onClose),h('button',{type:'submit',className:'erp-button erp-primary'},feature.master?'Save record':'Save draft'))));
  }

  function Barcode({value}) {
    const text=String(value).toUpperCase();
    const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%';
    const masks=[0x034,0x121,0x061,0x160,0x031,0x130,0x070,0x025,0x124,0x064,0x109,0x049,0x148,0x019,0x118,0x058,0x00d,0x10c,0x04c,0x01c,0x103,0x043,0x142,0x013,0x112,0x052,0x007,0x106,0x046,0x016,0x181,0x0c1,0x1c0,0x091,0x190,0x0d0,0x085,0x184,0x0c4,0x0a8,0x0a2,0x08a,0x02a];
    if([...text].some(c=>!alphabet.includes(c))) return h('p',null,`Barcode reference: ${value}`);
    const encoded=[0x094,...[...text].map(c=>masks[alphabet.indexOf(c)]),0x094];
    let x=10;
    const bars=encoded.flatMap((mask,i)=>{
      const row=[];
      for(let j=8;j>=0;j--){
        const width=mask&(1<<j)?3:1;
        if(j%2===0)row.push(h('rect',{key:`${i}-${j}`,x,y:0,width,height:42,fill:'#000'}));
        x+=width;
      }
      x++;
      return row;
    });
    return h('figure',{className:'erp-barcode'},h('svg',{role:'img','aria-label':`Barcode for ${value}`,viewBox:`0 0 ${x+9} 42`,preserveAspectRatio:'none'},bars),h('figcaption',null,value));
  }

  function PrintView({feature,row,state,onClose}) {
    const tech=feature.key==='transfers'||feature.key.includes('transfer-receipts');
    const preferences=state.settings.erpPrint||{};
    const template=preferences.templates?.[feature.key]||{};
    const paper=preferences.paper==='Letter'?'Letter':'A4';
    return h(Modal,{heading:'Print preview',onClose,print:true},
      h('div',{className:'erp-dialog-body erp-space'},
        h('div',{className:'erp-toolbar erp-noprint'},h('span',null,'Print or choose Save as PDF.'),primary('Print / Save PDF',()=>window.print())),
        h('style',null,`@page { size: ${paper}; }`),
        h('article',{className:'erp-print-sheet'},
          h('div',{className:'erp-toolbar'},h('div',null,h('h2',null,state.settings.company_name||'Al Batra Auto Spare Parts'),h('p',{lang:'ar',dir:'rtl'},state.settings.company_name_ar||'البتراء لقطع غيار السيارات')),h('strong',null,'DEMO')),
          h('h3',null,template.heading||(tech?'Material Transfer Note':feature.label)),
          tech&&h('p',{lang:'ar',dir:'rtl'},'إشعار تحويل المواد'),
          h('dl',{className:'erp-details'},['Document',numberOf(row),'Date',entityDate(row),'Branch',branchName(state,row.branch_id),'Account',row.customer_name||row.supplier_name||row.recipient,'Destination',row.to_branch_id&&branchName(state,row.to_branch_id),'Remarks',preferences.remarks!==false&&row.notes].reduce((acc,value,i,all)=>i%2===0&&all[i+1]?[...acc,h('div',{key:value},h('dt',null,value),h('dd',null,all[i+1]))]:acc,[])),
          row.items?.length>0&&h('table',null,h('thead',null,h('tr',null,['Item / الصنف','Quantity / الكمية',row.receipt_cost?'Acquisition unit cost':'Unit price','Total'].map(cell=>h('th',{key:cell},cell)))),h('tbody',null,row.items.map((x,i)=>h('tr',{key:i},h('td',null,`${x.sku||''} ${x.name||''}`),h('td',null,x.quantity),h('td',null,money(row.receipt_cost?x.unit_cost:x.unit_price,state.settings.currency)),h('td',null,money(x.total,state.settings.currency)))))),
          row.lines?.length>0&&h('ul',{className:'erp-item-detail'},row.lines.map((x,i)=>h('li',{key:i},`${x.account} ${x.account_name} · Debit ${money(x.debit)} · Credit ${money(x.credit)}`))),
          row.receipt_cost==='percentage'&&h('p',null,`Base ${money(row.subtotal,state.settings.currency)} · ${row.cost_percent}% landed-cost charge ${money(row.surcharge_total,state.settings.currency)}`),
          (row.total!=null||row.amount!=null)&&h('p',{className:'erp-total'},`Total ${money(row.total??row.amount,state.settings.currency)}`),
          preferences.barcode!==false&&row.barcode&&h(Barcode,{value:row.barcode}),
          template.footer&&h('p',{className:'erp-print-foot'},template.footer),
          h('p',{className:'erp-print-foot'},'Al Batra · Demonstration document'))));
  }
  function Detail({feature,state,row,repository,close,edit,print,onChanged}) {
    const [error,setError]=useState('');
    const [confirm,setConfirm]=useState(false);
    const archiveLabel=feature.master?'Archive record':'Remove draft';
    const modify=restore=>{
      try {
        if(restore) repository.restore(feature,row.id);
        else repository.archive(feature,row.id);
        onChanged(restore?'Record restored.':feature.master?'Record archived.':'Draft removed. You can restore it from Archived.');
      }catch(err){setError(err.message);setConfirm(false);}
    };
    const perform=action=>{
      try{repository.action(feature,row.id,action);setError('');}
      catch(err){setError(err.message);}
    };
    const output=(f,value)=>find(state,f.type,value)?.name||numberOf(find(state,f.type,value))||value;
    const linkedInvoice=row.invoice_id && find(state,'invoices',row.invoice_id);
    return h(Modal,{heading:numberOf(row)||feature.label,onClose:close,drawer:true},
      h('div',{className:'erp-dialog-body erp-space'},
        feature.proposed&&h('p',{className:'erp-notice'},'Proposed workflow · Requires client validation'),
        h('p',{className:'erp-status','data-tone':statusTone(displayStatus(row.status||'Active'))},displayStatus(row.status||'Active')),
        row.origin==='demo-example'&&h('p',{className:'text-xs text-muted-foreground'},'Demo example'),
        h('dl',{className:'erp-details'},feature.fields.filter(f=>row[f.key]!=null&&row[f.key]!=='').map(f=>h('div',{key:f.key},h('dt',null,f.label),h('dd',{dir:f.type==='arabic'?'rtl':undefined},f.type==='money'?money(row[f.key],state.settings.currency):f.type==='percent'?`${row[f.key]}%`:output(f,row[f.key]))))),
        row.items?.length>0&&(feature.purchaseStatistics?h('table',{className:'erp-table'},
          h('thead',null,h('tr',null,['Item','Ordered','Received','Outstanding'].map(label=>h('th',{key:label,scope:'col'},label)))),
          h('tbody',null,row.items.map((item,index)=>{
            const progress=purchaseLineProgress(item,row.status);
            return h('tr',{key:index},h('td',null,item.sku||item.name),h('td',null,progress.ordered),h('td',null,progress.received),h('td',null,progress.outstanding));
          }))):h('ul',{className:'erp-item-detail'},row.items.map((x,i)=>h('li',{key:i},`${x.sku||''} ${x.name||''} × ${x.quantity} · ${money(x.total,state.settings.currency)}`)))),
        row.receipt_cost==='percentage'&&h('p',null,`Base ${money(row.subtotal,state.settings.currency)} · Landed-cost charge ${money(row.surcharge_total,state.settings.currency)}`),
        row.total!=null&&h('p',null,h('strong',null,`Total ${money(row.total,state.settings.currency)}`)),
        !feature.master&&feature.entity==='invoices'&&h('p',null,`Outstanding ${money(invoiceBalance(row),state.settings.currency)}`),
        feature.entity==='purchases'&&h('p',null,`Supplier outstanding ${money(purchaseBalance(row),state.settings.currency)}`),
        feature.entity==='products'&&h('div',{className:'erp-space'},h('h3',null,'Branch quantities'),state.branches.map(x=>h('p',{key:x.id},`${x.name} · ${knownStock(state,row.id,x.id)}`)),row.origin==='client-sample'&&h('p',null,'Workbook supplied no opening-stock fields.')),
        linkedInvoice&&link(`Open ${numberOf(linkedInvoice)}`,`${routeFor('sales-invoices')}?record=${encodeURIComponent(linkedInvoice.id)}`,{onClick:close}),
        flash(error),
        h('div',{className:'erp-actions'},
          canEdit(feature,row)&&btn('Edit',edit),
          isArchived(row)&&btn('Restore record',()=>modify(true)),
          !confirm&&canArchive(feature,row)&&btn(archiveLabel,()=>setConfirm(true)),
          btn('Print preview',print),
          feature.entity==='purchases'&&['approved','sent','ordered','partially_received'].includes(row.status)&&link('Receive outstanding items',`${routeFor('purchase-receipts')}?new=1&source=${encodeURIComponent(row.id)}`,{onClick:close}),
          permittedActions(feature,row).map(([value,label])=>primary(label,()=>perform(value),{key:value})),
          feature.entity==='products'&&[['Item transactions','item-transactions'],['Cost change history','costs'],['Pricing history','prices']].map(([label,key])=>
            link(label,`${routeFor(key)}?item=${encodeURIComponent(row.id)}`,{key,onClick:close}))),
        confirm&&h('div',{className:'erp-notice'},h('p',null,'This entry will move to Archived and can be restored.'),h('div',{className:'erp-actions'},btn('Cancel',()=>setConfirm(false)),btn(`Confirm ${archiveLabel.toLowerCase()}`,()=>modify(false))))));
  }

  function matchedRows(state,feature) {
    return (state[feature.entity]||[]).filter(row=>{
      if(feature.customerSegment&&row.customer_segment!==feature.customerSegment)return false;
      if(feature.remarks&&!String(row.notes||row.remarks||'').trim())return false;
      if(feature.variant && (row.variant|| (row.source_id?'linked':'general'))!==feature.variant)return false;
      if(feature.show==='work'&&['cancelled','received','converted'].includes(row.status))return false;
      if(feature.show==='approval'&&!['sent','prepared','under_review','accepted'].includes(row.status))return false;
      if(feature.show==='conversion'&&!(feature.entity==='quotations'?['accepted','converted']:['delivered','invoiced']).includes(row.status))return false;
      return feature.show!=='customer'||Boolean(row.customer_id);
    });
  }
  function toRow(state,row,entity) {
    if(entity==='activity')return {id:row.id,record:row,number:numberOf(row),name:row.name,actor:row.actor||'—',account:row.branch_id?branchName(state,row.branch_id):'—',branch_id:row.branch_id,date:row.timestamp||row.date,status:displayStatus(row.status),entity};
    return {id:row.id,record:row,number:numberOf(row),name:row.product_name||row.name||row.notes||row.recipient||row.account||'',account:row.customer_name||row.supplier_name||find(state,'customers',row.customer_id)?.name||find(state,'suppliers',row.supplier_id)?.name||find(state,'products',row.product_id)?.name||(row.branch_id?branchName(state,row.branch_id):row.city||row.description_ar||''),branch_id:row.branch_id,date:entityDate(row),status:displayStatus(row.status||'active'),total:row.total??row.amount??row.selling_price??row.quantity??'',entity};
  }
  function reportRows(state,mode,selectedBranch='all',from='',through='') {
    const view=(entries,entity)=>entries.map(row=>toRow(state,row,entity));
    const inScope=x=>(selectedBranch==='all'||x.branch_id===selectedBranch)&&withinDates(entityDate(x),from,through);
    const posted=rows=>rows.filter(x=>x.status==='posted');
    const scopedPosted=rows=>posted(rows).filter(inScope);
    const priced=(rows,kind)=>view(rows,kind).map(x=>({...x,total:x.record.amount??x.record.total??0}));
    const history=()=>view(state.activity,'activity');
    const stock=()=>state.products.filter(p=>!isArchived(p)).flatMap(p=>[...state.branches.filter(b=>!isArchived(b)),...(knownStock(state,p.id,'IN-TRANSIT')?[{id:'IN-TRANSIT',name:'In transit'}]:[])].map(b=>({id:`${p.id}|${b.id}`,record:p,number:p.sku,name:p.name,account:b.name,branch_id:b.id,date:'',status:knownStock(state,p.id,b.id)>asPositive(p.reorder_level)?'Available':'Low / zero',total:knownStock(state,p.id,b.id),entity:'products'})));
    const invoices=state.invoices.filter(x=>!['draft','cancelled','archived'].includes(x.status));
    const purchases=state.purchases.filter(x=>!['draft','cancelled','archived'].includes(x.status));
    switch(mode) {
      case 'stock':return stock();
      case 'movements':return view(state.movements,'movements');
      case 'journal':return view(posted(state.journal),'journal');
      case 'banks': {
        const bankAccounts=bankLedgerAccounts(state);
        if(!bankAccounts.size&&state.demoAccounts.some(account=>account.id==='1010'&&!isArchived(account)))bankAccounts.add('1010');
        return scopedPosted(state.journal).flatMap(entry=>(entry.lines||[]).flatMap((line,index)=>{
          if(!bankAccounts.has(line.account))return [];
          return [{...toRow(state,entry,'journal'),id:entry.id+'|'+index,account:line.account_name,total:line.debit-line.credit}];
        }));
      }
      case 'supersessions':return view(state.products.filter(x=>x.supersede_id||x.supersede_number),'products').map(x=>({...x,total:numberOf(find(state,'products',x.record.supersede_id))||x.record.supersede_number,status:'Superseded'}));
      case 'sales': {
        const ordersById=new Map(state.orders.map(order=>[order.id,order]));
        const employeeByName=new Map();
        for(const employee of state.demoUsers) {
          const name=searchText(employee.name);
          employeeByName.set(name,employeeByName.has(name)?null:employee.id);
        }
        return priced(invoices,'invoices').map(row=>{
          const order=ordersById.get(row.record.order_id);
          const isPOS=row.record.sales_channel==='pos'||(order?.customer_name==='Walk-in customer'&&Boolean(order.salesperson));
          const salesperson=row.record.salesperson||order?.salesperson||'';
          const salespersonId=row.record.salesperson_id||order?.salesperson_id||
            (salesperson&&(employeeByName.get(searchText(salesperson))||'name:'+searchText(salesperson)));
          return {...row,branch:branchName(state,row.branch_id),channel:isPOS?'POS':'Sales',salesperson,salespersonId};
        });
      }
      case 'purchases':return priced(purchases,'purchases');
      case 'receivables':return view(invoices.filter(x=>invoiceBalance(x)>0),'invoices').map(x=>({...x,total:invoiceBalance(x.record)}));
      case 'payables':return view(purchases.filter(x=>purchaseBalance(x)>0),'purchases').map(x=>({...x,total:purchaseBalance(x.record)}));
      case 'financial': {
        const measures=[
          ['Invoiced sales',invoices.filter(inScope).reduce((s,r)=>s+Number(r.total||0),0)],
          ['Current balance on included invoices',invoices.filter(inScope).reduce((s,r)=>s+invoiceBalance(r),0)],
          ['Current balance on included purchases',purchases.filter(inScope).reduce((s,r)=>s+purchaseBalance(r),0)],
          ['Customer receipt vouchers',scopedPosted(state.customerPayments).reduce((s,r)=>s+Number(r.amount||0),0)],
          ['Supplier payment vouchers',scopedPosted(state.supplierPayments).reduce((s,r)=>s+Number(r.amount||0),0)],
          ['Expense vouchers',scopedPosted(state.expenses).reduce((s,r)=>s+Number(r.amount||0),0)],
          ['Income vouchers',scopedPosted(state.income).reduce((s,r)=>s+Number(r.amount||0),0)],
        ];
        return measures.map(([name,total],i)=>({id:String(i),record:{name,total},number:'',name,account:selectedBranch==='all'?'All branches':branchName(state,selectedBranch),status:'Derived',date:'',total,entity:'summary'}));
      }
      case 'customerStatement':case 'customerHistory':return [...priced(invoices,'invoices'),...priced(posted(state.customerPayments),'customerPayments'),...priced(posted(state.customerCredits),'customerCredits'),...priced(posted(state.salesReturns),'salesReturns')];
      case 'supplierHistory':return [...priced(purchases,'purchases'),...priced(posted(state.supplierPayments),'supplierPayments'),...priced(posted(state.supplierReceipts),'supplierReceipts'),...priced(posted(state.supplierDebitNotes),'supplierDebitNotes'),...priced(posted(state.purchaseReturns),'purchaseReturns')];
      case 'priorDeliveries':return pendingDeliveriesForYear(state,Number(today().slice(0,4))-1).map(row=>toRow(state,row,row.queueEntity));
      case 'invoicedDeliveries':return view(state.deliveries.filter(x=>x.status==='invoiced'),'deliveries');
      default:return history();
    }
  }
  const dateField=(label,value,setValue,limit={})=>h('label',{className:'erp-field'},label,
    h('input',{type:'date',value,onChange:event=>setValue(event.target.value),...limit}));
  function StatementReports() {
    const {data}=useDemo();
    const [statement,setStatement]=useState('trial-balance');
    const [from,setFrom]=useState('');
    const [through,setThrough]=useState('');
    const [sort,setSort]=useState(['number',1]);
    const branch=data.profile.branch_id||'all';
    const columns=[['number','Account code'],['name','Account'],['account','Type'],
      ...(statement==='trial-balance'?[['debit','Debits posted'],['credit','Credits posted']]:[]),
      ['total',statement==='trial-balance'?'Net debit / credit':'Amount']];
    const valid=!from||!through||from<=through||statement!=='profit-loss';
    const balances=valid?postedAccountBalances(data,branch,statement==='profit-loss'?from:'',through):[];
    const rows=balances.length?sortRows(statementRows(balances,statement),sort):[];
    const numeric=new Set(['debit','credit','total']);
    const totals=balances.reduce(([debit,credit],row)=>[debit+Math.round(row.debit*100),credit+Math.round(row.credit*100)],[0,0]);
    const csv=()=>downloadCSV(statement+'.csv',[columns.map(([,label])=>label),...rows.map(row=>columns.map(([key])=>row[key]))]);
    return h('div',{className:'erp-space erp-record-page'},
      title('Account Statements',`Posted demo journal · ${branch==='all'?'All branches':branchName(data,branch)}`,btn('Export CSV',csv,{disabled:!rows.length}),'Reports and Analysis'),
      panel(h('div',{className:'erp-preference-options'},
        h('label',{className:'erp-field'},'Statement',h('select',{value:statement,onChange:event=>{setStatement(event.target.value);setSort(['number',1]);}},
          h('option',{value:'trial-balance'},'Trial balance'),h('option',{value:'profit-loss'},'Profit and loss'),h('option',{value:'balance-sheet'},'Balance sheet'))),
        statement==='profit-loss'&&dateField('From',from,setFrom,{max:through||undefined}),
        dateField(statement==='profit-loss'?'Through':'As of',through,setThrough,{min:statement==='profit-loss'&&from||undefined}))),
      !valid&&flash('The end date must be on or after the start date.'),
      h('p',null,'Figures include posted demo entries only. Opening balances and cost-of-sales completeness require validation.'),
      statement==='trial-balance'&&balances.length>0&&h('p',{role:'status'},`Posted debits ${money(totals[0]/100,data.settings.currency)} · Posted credits ${money(totals[1]/100,data.settings.currency)}${totals[0]===totals[1]?'':' · Imbalance'}`),
      h('div',{className:'erp-table-wrap'},h('table',{className:'erp-table'},
        h('thead',null,h('tr',null,columns.map(column=>sortHeader(column,sort,setSort)))),
        h('tbody',null,rows.length?rows.map(row=>h('tr',{key:row.id},columns.map(([key])=>h('td',{key},numeric.has(key)&&row[key]!=null?money(row[key],data.settings.currency):row[key]||'—')))):
          h('tr',null,h('td',{colSpan:columns.length},'No posted entries for this selection.'))))));
  }
  function CustomReports() {
    const sources={sales:'Sales',purchases:'Purchases',stock:'Inventory on hand',movements:'Stock movements',journal:'General ledger',banks:'Bank ledger',history:'Activity'};
    const {data,repository}=useDemo();
    const saved=data.profile.customReport||{};
    const [mode,setMode]=useState(Object.hasOwn(sources,saved.mode)?saved.mode:'sales');
    const [query,setQuery]=useState(saved.query||'');
    const [from,setFrom]=useState(saved.from||'');
    const [through,setThrough]=useState(saved.through||'');
    const [sort,setSort]=useState(Array.isArray(saved.sort)?saved.sort:['number',1]);
    const [selected,setSelected]=useState(()=>ordinaryColumns.map(([key])=>key).filter(key=>!Array.isArray(saved.columns)||saved.columns.includes(key)));
    const [message,setMessage]=useState(null);
    const columns=ordinaryColumns.filter(([key])=>selected.includes(key));
    const scope=data.profile.branch_id||'all';
    const dated=mode!=='stock';
    const valid=!dated||!from||!through||from<=through;
    const rows=useMemo(()=>valid?sortRows(reportRows(data,mode,scope,dated?from:'',dated?through:'').filter(row=>
      (scope==='all'||row.branch_id===scope)&&(!dated||withinDates(row.date,from,through))&&
      (!query||ordinaryColumns.some(([key])=>searchText(row[key]).includes(searchText(query))))),sort):[],
    [data,mode,scope,query,dated,valid,from,through,sort]);
    const save=()=>{
      try {repository.profile({customReport:{mode,query,from,through,sort,columns:selected}});setMessage({text:'Report saved.',error:false});}
      catch(error) {setMessage({text:error.message,error:true});}
    };
    const csv=()=>downloadCSV(mode+'-custom-report.csv',[columns.map(([,label])=>label),...rows.map(row=>columns.map(([key])=>row[key]))]);
    const filters=panel(h(React.Fragment,null,h('div',{className:'erp-preference-options'},
      h('label',{className:'erp-field'},'Data source',h('select',{value:mode,onChange:event=>setMode(event.target.value)},Object.entries(sources).map(([key,label])=>h('option',{key,value:key},label)))),
      h('label',{className:'erp-field'},'Search results',h('input',{value:query,onChange:event=>setQuery(event.target.value)})),
      dated&&dateField('From',from,setFrom,{max:through||undefined}),dated&&dateField('Through',through,setThrough,{min:from||undefined})),
      h('fieldset',{className:'erp-actions'},h('legend',null,'Columns'),ordinaryColumns.map(([key,label])=>h('label',{key},
        h('input',{type:'checkbox',checked:selected.includes(key),onChange:event=>setSelected(event.target.checked?[...selected,key]:selected.filter(value=>value!==key))}),' '+label)))));
    const previewRows=rows.slice(0,25).map(row=>h('tr',{key:row.id},columns.map(([key])=>h('td',{key},row[key]??''))));
    const preview=h('div',{className:'erp-table-wrap'},h('table',{className:'erp-table'},
      h('caption',null,`Showing ${previewRows.length} of ${rows.length} records`),
      h('thead',null,h('tr',null,columns.map(column=>sortHeader(column,sort,setSort)))),
      h('tbody',null,previewRows.length?previewRows:h('tr',null,h('td',{colSpan:columns.length},'No records match these filters.')))));
    return h('div',{className:'erp-space'},
      title('Custom Reports','Use the workspace branch to filter results.',h('div',{className:'erp-actions'},btn('Save report',save,{disabled:!columns.length}),btn('Export CSV',csv,{disabled:!columns.length||!rows.length})),'Reports and Analysis'),
      message&&flash(message.text,message.error),
      !valid&&flash('The end date must be on or after the start date.'),
      filters,columns.length>0&&preview);
  }
  const asPositive=value=>Number(value)||0;
  const moneyContext=(feature,row)=>row.entity!=='movements'&&row.entity!=='products'&&row.entity!=='activity'&&row.entity!=='branches'&&typeof row.total==='number'&&feature.report!=='stock';
  function Records({feature}) {
    const {data,repository}=useDemo();
    const location=useLocation();
    const navigate=useNavigate();
    const search=new URLSearchParams(location.search);
    const salesReport=feature.report==='sales';
    const [initialFrom,initialThrough]=salesReport&&search.get('period')==='month'?salesMonthRange(today().slice(0,7)):['',''];
    const [query,setQuery]=useState('');
    const [status,setStatus]=useState('');
    const [channel,setChannel]=useState(()=>salesReport&&search.get('channel')==='POS'?'POS':'');
    const [salesperson,setSalesperson]=useState(()=>salesReport?search.get('salesperson')||'':'');
    const [account,setAccount]=useState('');
    const [scope,setScope]=useState('workspace');
    const [from,setFrom]=useState(initialFrom);
    const [through,setThrough]=useState(initialThrough);
    const [pagination,setPagination]=useState(1);
    const [sort,setSort]=useState(()=>feature.entity==='products'?['number',1]:['date',-1]);
    const [mode,setMode]=useState('');
    const [selected,setSelected]=useState(null);
    const [prefillSource,setPrefillSource]=useState('');
    const [message,setMessage]=useState('');
    const itemParam=search.get('item');
    const recentSales=feature.report==='sales'&&search.get('period')==='7';
    const periodEnd=today();
    const periodStart=recentSales?new Date(Date.parse(periodEnd)-6*86400000).toISOString().slice(0,10):'';
    const detailParam=search.get('record');
    const pooledBankReport=feature.report==='banks'&&!bankLedgerAccounts(data).size;
    useEffect(()=>{if(detailParam){setSelected(detailParam);setMode('detail');}},[detailParam]);
    const newParam=search.get('new');
    const sourceParam=search.get('source')||'';
    useEffect(()=>{
      if(newParam==='1'&&!feature.report){
        setSelected(null);setPrefillSource(sourceParam);setMode('form');
      }
    },[location.key,newParam,sourceParam,feature.report]);
    useEffect(()=>{setPagination(1);},[query,status,channel,salesperson,account,scope,from,through,sort,data.profile.branch_id]);
    useEffect(()=>{
      if(feature.report) return;
      const onKey=event=>{if(event.key==='F2'&&!mode){event.preventDefault();setSelected(null);setMode('form');}};
      document.addEventListener('keydown',onKey);return()=>document.removeEventListener('keydown',onKey);
    },[mode,feature]);
    const branch=scope==='workspace'?data.profile.branch_id||'all':scope;
    const columns=recordColumns(feature);
    const dated=Boolean(feature.report&&!['stock','supersessions'].includes(feature.report));
    const valid=!from||!through||from<=through;
    const rows=useMemo(()=>{
      if(feature.report)return reportRows(data,feature.report,branch,from,through);
      return matchedRows(data,feature).map(row=>{
        const display=toRow(data,row,feature.entity);
        if(feature.entity==='products')return {...display,manufacturer:row.part_number||row.oem_number,classification:[row.category,row.vehicle_make].filter(Boolean).join(' / '),quantity:branch==='all'?Number(row.on_hand??row.available??0):knownStock(data,row.id,branch)};
        if(row.to_branch_id)return {...display,account:branchName(data,row.branch_id)+' → '+branchName(data,row.to_branch_id)};
        return display;
      });
    },[data,feature,branch,from,through]);
    const filtered=valid?sortRows(rows.filter(row=>{
      const branchMatches=branch==='all'||row.branch_id===branch||
        (!row.branch_id&&(!feature.report||['financial','supersessions'].includes(feature.report)));
      const dateMatches=(!recentSales||withinDates(row.date,periodStart,periodEnd))&&
        (!dated||feature.report==='financial'||withinDates(row.date,from,through));
      const queryMatches=!query||Object.values(row).some(x=>typeof x!=='object'&&searchText(x).includes(searchText(query)))||
        searchText(`${row.record.sku||''} ${row.record.part_number||''} ${row.record.description_ar||''}`).includes(searchText(query));
      return branchMatches&&dateMatches&&queryMatches&&(!channel||row.channel===channel)&&(!salesperson||row.salespersonId===salesperson)&&(status?row.status===status:!isArchived(row.record))&&
        (!account||[row.record.customer_id,row.record.supplier_id].includes(account))&&
        (!itemParam||row.record.product_id===itemParam||row.record.items?.some(x=>x.product_id===itemParam));
    }),sort):[];
    const pages=Math.max(1,Math.ceil(filtered.length/20)),page=Math.min(pages,pagination);
    const record=feature.report?rows.find(x=>x.id===selected)?.record:find(data,feature.entity,selected);
    const close=()=>{
      setMode('');setSelected(null);setPrefillSource('');
      if(newParam==='1'){
        search.delete('new');search.delete('source');
        navigate({pathname:location.pathname,search:search.toString()},{replace:true});
      }
    };
    const create=()=>{setSelected(null);setMode('form');};
    const hasFilters=Boolean(query||status||channel||salesperson||account||scope!=='workspace'||recentSales||from||through);
    const clearFilters=()=>{
      setQuery('');setStatus('');setChannel('');setSalesperson('');setAccount('');setScope('workspace');setFrom('');setThrough('');
      if(salesReport&&['period','channel','salesperson'].some(key=>search.has(key))){
        for(const key of ['period','channel','salesperson'])search.delete(key);
        navigate({pathname:location.pathname,search:search.toString()},{replace:true});
      }
    };
    const salespeople=salesReport?new Map([
      ...data.demoUsers.filter(user=>user.pos_enabled||user.id===salesperson).map(user=>[user.id,user.name]),
      ...rows.filter(row=>row.salespersonId).map(row=>[row.salespersonId,row.salesperson]),
    ]):null;
    const salesMonth=salesReport&&from.endsWith('-01')&&salesMonthRange(from.slice(0,7))[1]===through?from.slice(0,7):'';
    const changeSalesMonth=value=>{
      const [start,end]=value?salesMonthRange(value):['',''];
      setFrom(start);setThrough(end);
    };
    const download=()=>downloadCSV(feature.key+'.csv',[columns.map(([,name])=>name),...filtered.map(row=>columns.map(([key])=>row[key]))]);
    const partyTable=['customerHistory','customerStatement'].includes(feature.report)?'customers':feature.report==='supplierHistory'?'suppliers':null;
    const destination=rows.find(x=>x.id===selected)?.entity;
    const source=entrySources[feature.report];
    const stats=feature.purchaseStatistics&&purchaseStatistics(filtered.map(row=>row.record));
    const salesTotals=salesReport&&filtered.reduce((total,row)=>({
      invoiced:total.invoiced+Math.round(Number(row.total||0)*100),
      open:total.open+Math.round(invoiceBalance(row.record)*100),
    }),{invoiced:0,open:0});
    const linkedInvoice=feature.report==='invoicedDeliveries'&&find(data,'invoices',record?.invoice_id);
    const sourceKey=({invoices:'sales-invoices',purchases:'purchase-orders',deliveries:'deliveries',journal:'journal-entries',customerPayments:'customer-receipt-vouchers',supplierPayments:'supplier-payment-vouchers',products:'items'})[destination];
    return h('div',{className:'erp-space erp-record-page'},
      title(feature.label,feature.report==='priorDeliveries'?`Calendar year ${Number(today().slice(0,4))-1} · Awaiting delivery or invoice · Requires client validation`:feature.proposed?'Proposed workflow · Requires client validation':recentSales?'Invoices from the last seven days.':pooledBankReport?'Showing the demo Cash and bank ledger. Link a ledger account in Banks to report on a specific account.':undefined,
        feature.report?h('div',{className:'erp-actions'},
          feature.report==='financial'&&link('Trial balance, P&L and balance sheet',routeFor('account-statements')),
          feature.key==='inventory-report'&&link('Stock movements',routeFor('movement-report')),
          source&&link(source[1],routeFor(source[0])+'?new=1'),btn('Export CSV',download,{disabled:!filtered.length})):
        primary('New entry',create,{title:'F2','aria-label':'New entry',className:'erp-button erp-primary erp-new-entry'}),feature.group),
      message&&flash(message,false),
      !valid&&flash('The end date must be on or after the start date.'),
      salesTotals&&panel(h('div',null,h('h2',null,'Filtered sales totals'),h('dl',{className:'erp-details'},
        [['Invoices',filtered.length],['Invoiced amount',money(salesTotals.invoiced/100,data.settings.currency)],
          ['Outstanding balance',money(salesTotals.open/100,data.settings.currency)]].map(([label,value])=>
          h('div',{key:label},h('dt',null,label),h('dd',null,value)))))),
      stats&&panel(h('div',null,h('h2',null,'Filtered purchase statistics'),h('dl',{className:'erp-details'},
        [['Open purchase orders',stats.openOrders],['Fully received orders',stats.receivedOrders],['Outstanding lines',stats.openLines],['Outstanding order value',money(stats.outstandingValue,data.settings.currency)]].map(([label,value])=>
          h('div',{key:label},h('dt',null,label),h('dd',null,value)))))),
      h('section',{className:'erp-record-surface','aria-label':feature.label+' records'},
        h('div',{className:'erp-toolbar erp-record-filters'},
        h('label',{className:'erp-record-search'},h('input',{value:query,onChange:e=>setQuery(e.target.value),placeholder:'Search records…','aria-label':'Search records'})),
        h('select',{value:scope,onChange:e=>setScope(e.target.value),'aria-label':'Filter records by branch'},h('option',{value:'workspace'},'Workspace branch'),h('option',{value:'all'},'All branches'),data.branches.filter(x=>!isArchived(x)).map(x=>h('option',{key:x.id,value:x.id},x.name)),['stock','movements'].includes(feature.report)&&h('option',{value:'IN-TRANSIT'},'In transit')),
        h('select',{value:status,onChange:e=>setStatus(e.target.value),'aria-label':'Filter by status'},h('option',{value:''},'Active records'),[...new Set(rows.map(x=>x.status))].sort().map(x=>h('option',{key:x,value:x},x))),
        salesReport&&h('select',{value:channel,onChange:e=>setChannel(e.target.value),'aria-label':'Filter by sales channel'},
          h('option',{value:''},'All sales channels'),h('option',null,'Sales'),h('option',null,'POS')),
        salesReport&&h('select',{value:salesperson,onChange:e=>setSalesperson(e.target.value),'aria-label':'Filter by salesperson'},
          h('option',{value:''},'All salespeople'),[...salespeople].map(([id,name])=>h('option',{key:id,value:id},name))),
        partyTable&&h('select',{value:account,onChange:e=>setAccount(e.target.value),'aria-label':'Filter by account'},h('option',{value:''},'All accounts'),data[partyTable].map(x=>h('option',{key:x.id,value:x.id},x.name))),
        hasFilters&&btn('Clear filters',clearFilters,{className:'erp-button erp-clear-filters'})),
      dated&&h('div',{className:'erp-toolbar erp-report-dates'},
        salesReport&&h('label',{className:'erp-field'},'Sales month',h('input',{type:'month',value:salesMonth,onChange:event=>changeSalesMonth(event.target.value)})),
        dateField('From',from,setFrom,{max:through||undefined}),dateField('Through',through,setThrough,{min:from||undefined})),
      h('div',{className:'erp-table-wrap'},h('table',{className:'erp-table'},
        h('thead',null,h('tr',null,columns.map(column=>sortHeader(column,sort,setSort)),!feature.report&&h('th',{scope:'col'},'Actions'))),
        h('tbody',null,filtered.slice((page-1)*20,page*20).map(row=>{
          const display=row.number||row.name;
          const view=()=>{setSelected(row.id);setMode('detail');};
          const edit=()=>{setSelected(row.id);setMode('form');};
          const cells=columns.map(([key])=>{
            let value;
            if(key==='number') value=h(React.Fragment,null,btn(display||'View details',view,{className:'erp-record-link'}),row.record.origin==='demo-example'&&h('span',{className:'erp-example-label'},'Demo'));
            else if(key==='status')value=h('span',{className:'erp-status','data-tone':statusTone(row.status)},row.status);
            else if(key==='total'&&moneyContext(feature,row))value=money(row.total,data.settings.currency);
            else value=String(row[key]??'')||'—';
            return h('td',{key,className:'erp-col-'+key},value);
          });
          if(!feature.report)cells.push(h('td',{key:'actions'},h('div',{className:'erp-actions'},
            btn('View',view,{'aria-label':`View ${display}`}),canEdit(feature,row.record)&&btn('Edit',edit,{'aria-label':`Edit ${display}`}))));
          return h('tr',{key:row.id},cells);
        }),
          !filtered.length&&h('tr',null,h('td',{colSpan:columns.length+(feature.report?0:1)},feature.report?'No records match these filters.':'No records match. Create a demo record or clear your filters.'))))),
      h('div',{className:'erp-toolbar erp-pagination'},h('span',null,`${filtered.length} ${filtered.length===1?'record':'records'}`),h('div',{className:'erp-actions'},btn('Previous',()=>setPagination(page-1),{disabled:page===1}),h('span',null,`Page ${page} of ${pages}`),btn('Next',()=>setPagination(page+1),{disabled:page===pages})))),
      mode==='form'&&h(RecordForm,{feature,state:data,record,sourceId:prefillSource,repository,onClose:close,onSaved:id=>{setSelected(id);setMode('detail');setMessage('Saved in this demo.');}}),
      mode==='detail'&&record&&!feature.report&&h(Detail,{feature,state:data,row:record,repository,close,edit:()=>setMode('form'),print:()=>setMode('print'),onChanged:text=>{close();setMessage(text);}}),
      mode==='detail'&&record&&feature.report&&h(Modal,{heading:numberOf(record)||record.name||feature.label,onClose:close,drawer:true},
        h('div',{className:'erp-dialog-body erp-space'},h('dl',{className:'erp-details'},Object.entries(record).filter(([k,v])=>v!=null&&typeof v!=='object'&&k!=='id').map(([key,value])=>h('div',{key},h('dt',null,key.replaceAll('_',' ')),h('dd',null,String(value))))),record.lines?.length>0&&h('ul',{className:'erp-item-detail'},record.lines.map((x,i)=>h('li',{key:i},`${x.account} ${x.account_name} · Debit ${money(x.debit)} · Credit ${money(x.credit)}`))),h('div',{className:'erp-actions'},btn('Print preview',()=>setMode('print')),
        destination==='products'&&link('Open Item Master',`${routeFor('items')}?record=${encodeURIComponent(record.id)}`,{onClick:close}),
        sourceKey&&destination!=='products'&&link('Open source',`${routeFor(sourceKey)}?record=${encodeURIComponent(record.id)}`,{onClick:close}),
        feature.report==='priorDeliveries'&&destination==='orders'&&link('Create delivery for remaining items',`${routeFor('deliveries')}?new=1&source=${encodeURIComponent(record.id)}`,{onClick:close}),
        feature.report==='priorDeliveries'&&destination==='deliveries'&&link('Open delivery to generate invoice',`${routeFor('delivery-invoices')}?record=${encodeURIComponent(record.id)}`,{onClick:close}),
        linkedInvoice&&link(`Open invoice ${numberOf(linkedInvoice)}`,`${routeFor('sales-invoices')}?record=${encodeURIComponent(linkedInvoice.id)}`,{onClick:close})),
        feature.report==='priorDeliveries'&&h('ul',{className:'erp-item-detail'},record.items.map((item,index)=>h('li',{key:index},`${item.sku||''} ${item.name||''} × ${item.quantity}`))))),
      mode==='print'&&record&&h(PrintView,{feature,row:record,state:data,onClose:()=>setMode('detail')}));
  }

  function ImportScreen() {
    const {data,repository}=useDemo();
    const [sheets,setSheets]=useState([]);
    const [filename,setFilename]=useState('');
    const [sheetIndex,setSheetIndex]=useState(0);
    const [mapping,setMapping]=useState({});
    const [feedback,setFeedback]=useState('');
    const [error,setError]=useState('');
    const [busy,setBusy]=useState(false);
    const [confirm,setConfirm]=useState('');
    const [history,setHistory]=useState(null);
    const preview=useMemo(()=>previewWorkbook(sheets,mapping,data.products),[sheets,mapping,data.products]);
    const sheet=sheets[sheetIndex],header=sheet&&sheetHeaders(sheet);
    const issues=items=>downloadCSV('al-batra-import-errors.csv',[['Sheet','Row','Item code','Issue'],...items.map(x=>[x.sheet,x.row,x.sku,x.reason])]);
    const load=async file=>{
      if(!file) return;
      setBusy(true);setError('');setFeedback('');setSheets([]);
      try{setSheets(await readWorkbook(file));setFilename(file.name);setSheetIndex(0);setMapping({});}catch(e){setError(e.message);}finally{setBusy(false);}
    };
    return h('div',{className:'erp-space'},title('Excel Import & Reset','Import item master rows and supplier references into this browser.',btn('Reset demo',()=>setConfirm('reset')),'Administration'),
      flash(error),flash(feedback,false),
      panel(h('div',{className:'erp-space'},h('h2',null,'Upload catalogue'),h('p',null,'XLSX or CSV. Original item identifiers are preserved. Opening stock and financial history are outside this importer.'),
        h('input',{type:'file',accept:'.xlsx,.csv',disabled:busy,'aria-label':'Upload catalogue workbook',onChange:e=>load(e.target.files[0])}),busy&&h('p',{role:'status'},'Reading workbook…'))),
      sheet&&panel(h('div',{className:'erp-space'},
        h('h2',null,'Column mapping'),
        h('label',{className:'erp-field'},'Worksheet',h('select',{value:sheetIndex,onChange:e=>setSheetIndex(Number(e.target.value))},sheets.map((x,i)=>h('option',{key:i,value:i},x.name)))),
        h('div',{className:'erp-fields'},mappingFields.map(key=>h('label',{key,className:'erp-field'},key.replaceAll('_',' '),h('select',{value:mapping[sheet.name]?.[key]??header.mapping[key]??-1,onChange:e=>setMapping({...mapping,[sheet.name]:{...mapping[sheet.name],[key]:Number(e.target.value)}})},h('option',{value:-1},'Skip'),header.columns.map((x,i)=>h('option',{key:i,value:i},x||`Column ${i+1}`)))))),
        h('h2',null,'Import preview'),h('p',null,`${preview.rows.length} valid · ${preview.errors.length} issues across ${sheets.length} sheet(s)`),
        h('ul',null,preview.sheets.map(x=>h('li',{key:x.name},`${x.name}: ${x.accepted} accepted, ${x.rejected} rejected`))),
        h('ul',null,preview.rows.slice(0,6).map(row=>h('li',{key:row.id},`${row.sku} · ${row.part_number} · ${row.name}`))),
        preview.errors.slice(0,5).map(x=>h('p',{key:`${x.sheet}:${x.row}`},`${x.sheet} row ${x.row}: ${x.reason}`)),
        h('div',{className:'erp-actions'},btn('Download errors',()=>issues(preview.errors),{disabled:!preview.errors.length}),primary('Import valid rows',()=>setConfirm('import'),{disabled:!preview.rows.length})))),
      panel(h('div',{className:'erp-space'},h('h2',null,'Import history'),data.imports.map(x=>h('div',{key:x.id,className:'erp-toolbar'},btn(x.name,()=>setHistory(x)),h('span',null,`${x.date} · ${x.accepted} imported · ${x.rejected} rejected`))))),
      history&&h(Modal,{heading:history.name,onClose:()=>setHistory(null)},h('div',{className:'erp-dialog-body erp-space'},h('p',null,`${history.accepted} imported · ${history.rejected} rejected`),history.sheets?.map(x=>h('p',{key:x.name},`${x.name}: ${x.accepted} imported, ${x.rejected} rejected`)),btn('Download error report',()=>issues(history.issues||[])))),
      confirm&&h(Modal,{heading:confirm==='reset'?'Reset demo data?':'Confirm catalogue import',onClose:()=>setConfirm('')},h('div',{className:'erp-dialog-body erp-space'},
        h('p',null,confirm==='reset'?'Demo edits and documents in this browser will be discarded. The bundled sample catalogue will be restored.':`Add ${preview.rows.length} validated items. Existing items stay intact.`),
        h('div',{className:'erp-actions'},btn('Cancel',()=>setConfirm('')),primary(confirm==='reset'?'Restore sample dataset':'Confirm import',()=>{try{if(confirm==='reset'){repository.reset();setFeedback('Sample dataset restored.');}else{repository.import(preview,filename);setFeedback(`Imported ${preview.rows.length} items.`);}setSheets([]);setConfirm('');setError('');}catch(e){setError(e.message);setConfirm('');}})))));
  }

  const legacyFeature=entity=>features[({products:'items',customers:'customers',suppliers:'suppliers',invoices:'sales-invoices',quotations:'quotes',purchases:'purchase-orders'})[entity]]||{entity,key:entity,label:entity,master:false};
  const legacyCanEdit=(entity,row)=>canEdit(legacyFeature(entity),row);
  function LegacyRowActions({entity,record,onEdit}) {
    const {data,repository}=useDemo();
    const [confirm,setConfirm]=useState(false);
    const [error,setError]=useState('');
    const feature=legacyFeature(entity),row=find(data,entity,record.id);
    if(!row)return null;
    const restore=isArchived(row);
    const label=feature.master?'Archive record':'Remove draft';
    const change=()=>{
      try {if(restore)repository.restore(feature,row.id);else repository.archive(feature,row.id);}
      catch(e){setError(e.message);setConfirm(false);}
    };
    return h('div',{className:'erp-actions',onClick:event=>event.stopPropagation()},
      legacyCanEdit(entity,row)&&btn('Edit',onEdit,{'aria-label':`Edit ${numberOf(row)}`}),
      restore&&btn('Restore',change,{'aria-label':`Restore ${numberOf(row)}`}),
      !confirm&&canArchive(feature,row)&&btn(label,()=>setConfirm(true)),
      confirm&&h(React.Fragment,null,btn('Cancel',()=>setConfirm(false)),btn('Confirm '+label.toLowerCase(),change)),flash(error));
  }

  function Operations({featureKey}={}) {
    const {feature:routeKey}=useParams();
    const key=featureKey||routeKey;
    const catalogFeature=features[key];
    const display=workspaceLabels.get(key);
    const feature=useMemo(()=>catalogFeature&&display?{...catalogFeature,label:display.label,group:display.group}:catalogFeature,[catalogFeature,display]);
    const navigate=useNavigate();
    useEffect(()=>{if(feature?.special==='settings')navigate('/demo/settings',{replace:true});},[feature,navigate]);
    if(key==='app-settings')return h(AppSettings);
    if(key==='print-settings'||key==='document-templates')return h(PrintPreferences,{key,templates:key==='document-templates'});
    if(key==='custom-reports')return h(CustomReports);
    if(customScreens.includes(key))return h(LinkedWorkspace,{screen:key});
    if(!feature)return h('div',{className:'erp-space'},title('Function unavailable','Choose a function from the workspace navigation.'),link('Return to Dashboard','/demo'));
    if(feature.special==='settings')return null;
    if(feature.special==='import')return h(ImportScreen);
    if(feature.special==='statements')return h(StatementReports);
    return h(Records,{key,feature});
  }
  const titleFor=pathname=>{
    const workspace=workspaceMenu.find(entry=>routeFor(entry.key)===pathname);
    if(workspace)return workspace.label;
    const direct=routeEntries.find(([path])=>pathname===`/demo/${path}`)?.[1];
    const alias=pathname.match(/^\/demo\/operations\/([^/]+)$/)?.[1];
    return workspaceLabels.get(direct||alias)?.label||features[direct||alias]?.label;
  };
  return {Login,Operations,TopBar,SidebarFunctions,WorkspaceGrid,DashboardHero,DashboardLayout,DashboardMetrics,DashboardOverview,dashboardSnapshot,ContextActions,LegacyRowActions,legacyCanEdit,POSShiftGate,routeEntries,titleFor};
}
