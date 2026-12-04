import {features, numberOf} from './catalog.mjs';
import {normalizeDashboardLayout} from './workspace-navigation.mjs';

export const STORAGE_KEY = 'albatra.erp.demo.v2';
const id = () => globalThis.crypto.randomUUID();
const today = () => new Date().toISOString().slice(0, 10);
const copy = value => structuredClone(value);
const norm = value => String(value ?? '').trim().toLowerCase();
const asNumber = value => Number(value || 0);
const money = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const find = (state, entity, key) => state[entity]?.find(row => row.id === key);
const sum = (rows, key) => money(rows.reduce((total,row) => total + asNumber(row[key]), 0));
const fail = reason => { throw new Error(reason); };
const entries = ['prices','costs','stockReceipts','stockAdjustments','salesReturns','commissions','commissionReturns','purchaseQuotes','purchaseReceipts','purchaseReturns','transfers','transferReceipts','storeIssues','deliveries','customerLpos','supplierReceipts','supplierPayments','supplierDebitNotes','customerPaymentsOut','customerPayments','expenses','expenseReturns','income','incomeReturns','customerCredits','movements','activity','imports','numbering','journal'];
const prefixes = {invoices:'INV',quotations:'QT',purchases:'PO',orders:'SO',transfers:'MTN',transferReceipts:'MTR',salesReturns:'SR',purchaseReceipts:'GRN',purchaseReturns:'PR',customerPayments:'CRV',supplierPayments:'SPV',deliveries:'DN',customerLpos:'LPO',commissions:'SCV',commissionReturns:'SCR',stockReceipts:'GR',stockAdjustments:'ADJ',expenses:'EXP',income:'INC'};
const suggestion = row => ({id:row,name:row});
const totalFor = lines => money(lines.reduce((total,line) => total + money(line.quantity * line.unit_price),0));
const stockKey = (product,branch) => `${product}|${branch}`;
const numberField = {invoices:'invoice_number',quotations:'quote_number',purchases:'po_number',orders:'order_number'};
const dateField = {invoices:'invoice_date',quotations:'quote_date',purchases:'order_date',orders:'order_date'};
const isDraft = row => !row?.status || ['draft','new','under_review','prepared','sent'].includes(row.status);
const locked = row => !isDraft(row);
export const isArchived=row=>row?.status==='archived';
export const activePOSShift=state=>(state.posShifts||[]).find(shift=>!shift.closed_at);
export const allowedPOSSalespeople=(state,branch)=>(state.demoUsers||[]).filter(user=>
  user.pos_enabled&&!isArchived(user)&&(!branch||!user.branch_id||user.branch_id===branch));
export function posShiftTotals(state,shift) {
  const sales=state.invoices.filter(invoice=>invoice.pos_shift_id===shift.id);
  const receipts=state.customerPayments.filter(payment=>payment.pos_shift_id===shift.id&&payment.status==='posted');
  const cash=sum(receipts.filter(payment=>payment.method==='cash'),'amount');
  const card=sum(receipts.filter(payment=>payment.method==='card'),'amount');
  const invoiced=sum(sales,'total');
  return {sales:sales.length,invoiced,cash,card,on_account:money(invoiced-cash-card),expected_cash:money(shift.opening_cash+cash)};
}

function initializePOS(state) {
  if(state.posShifts)return;
  state.posShifts=[];
  for(const [index,name] of ['Ahmed Al Mansoori','Jassim Al Thani','Khalid Al Kubaisi'].entries()) {
    const suffix=index+1;
    const email=`pos-sales-${suffix}@example.invalid`;
    if(!state.demoUsers.some(user=>norm(user.email)===email)) {
      state.demoUsers.push({id:`demo:pos:salesperson:${suffix}`,name,email,role:'demo-sales',pos_enabled:true,origin:'demo-example'});
    }
  }
}

function posCashAmount(value,label) {
  const amount=Number(value);
  if(String(value??'').trim()===''||!Number.isFinite(amount)||amount<0) fail(`Enter a valid ${label} amount.`);
  return money(amount);
}
export const canEdit=(feature,row)=>Boolean(row&&!isArchived(row)&&(feature.master||!locked(row)));
export const canArchive=(feature,row)=>Boolean(row&&!isArchived(row)&&(feature.master||!row.status||['draft','new'].includes(row.status)));
const add = (state,entity,row) => { (state[entity] ??= []).unshift(row); };
const linkNames = (state,row) => {
  for (const [table,key] of [['branches','branch'],['customers','customer'],['suppliers','supplier'],['products','product']]) {
    if (row[`${key}_id`]) row[`${key}_name`] = find(state,table,row[`${key}_id`])?.name || row[`${key}_name`] || '';
  }
  return row;
};
function allocate(state,entity) {
  const settings = state.settings;
  const settingKey = {invoices:'invoice',quotations:'quote',purchases:'purchase',orders:'order',customerPayments:'payment'}[entity];
  const config = state.numbering.find(x=>x.document === entity&&!isArchived(x));
  const prefix = config?.prefix || settings[`${settingKey}_prefix`] || prefixes[entity] || entity.toUpperCase().slice(0,5);
  const numbers = (state[entity] || []).map(numberOf);
  let next = Math.max(1,asNumber(config?.next || settings[`next_${settingKey}`]));
  for (const value of numbers) {
    if (value.startsWith(prefix+'-')) next = Math.max(next, asNumber(value.slice(prefix.length+1)) + 1 || 1);
  }
  if (config) config.next = next + 1;
  return `${prefix}-${String(next).padStart(5,'0')}`;
}
function audit(state,feature,row,event) {
  add(state,'activity',{id:id(),date:today(),timestamp:new Date().toISOString(),actor:state.profile.name,name:numberOf(row),status:event,entity:feature.entity,feature:feature.key,product_id:row.product_id,branch_id:row.branch_id,customer_id:row.customer_id,supplier_id:row.supplier_id,items:row.items || [],notes:feature.label});
}
const knownStock = (state,product,branch) => asNumber(state.stock[stockKey(product,branch)]);
function refreshProduct(state,productId) {
  const product = find(state,'products',productId);
  if (product) {
    product.on_hand = state.branches.reduce((sum,branch)=>sum+knownStock(state,productId,branch.id),0);
    product.available = Math.max(0,product.on_hand-asNumber(product.reserved));
  }
}
function move(state,row,lines,branch,direction,kind) {
  if ((!find(state,'branches',branch)||isArchived(find(state,'branches',branch))) && branch !== 'IN-TRANSIT') fail('Select a valid branch.');
  const movements = new Map();
  for (const line of lines) {
    const totals=movements.get(line.product_id)||{quantity:0,receiptValue:0};
    totals.quantity+=direction*line.quantity;
    totals.receiptValue+=Number(line.total)||0;
    movements.set(line.product_id,totals);
  }
  for (const [product,{quantity:qty,receiptValue}] of movements) {
    const key = stockKey(product,branch);
    const next = Math.round((knownStock(state,product,branch)+qty)*1000)/1000;
    if (next < 0) fail(`Insufficient stock: ${find(state,'products',product)?.sku} has ${knownStock(state,product,branch)} at this location.`);
    state.stock[key]=next;
    add(state,'movements',{id:id(),date:row.date || today(),number:numberOf(row),product_id:product,name:find(state,'products',product)?.name,branch_id:branch,quantity:qty,status:kind,source_id:row.id,...(row.receipt_cost?{receipt_value:money(receiptValue),unit_cost:money(receiptValue)/qty}: {})});
    refreshProduct(state,product);
  }
}
function sourceFor(state,row,entity,{looseBranch=false,party}={}) {
  const source = find(state,entity,row.source_id);
  if (!source || ['cancelled','void','archived'].includes(source.status)) fail('Select a valid source document.');
  if (!looseBranch && source.branch_id && row.branch_id !== source.branch_id) fail('The branch must match the source.');
  if (party && source[party] && row[party] !== source[party]) fail('The account must match the source.');
  return source;
}
function assertRemaining(base, used, requested) {
  const quantities = new Map();
  for (const line of base) quantities.set(line.product_id,(quantities.get(line.product_id)||0)+asNumber(line.quantity));
  for (const line of [...used,...requested]) quantities.set(line.product_id,(quantities.get(line.product_id)||0)-asNumber(line.quantity));
  if ([...quantities.values()].some(q=>q < -0.000001)) fail('This quantity exceeds the remaining quantity on the source document.');
}
const postedRows = (state,entity,sourceId) => state[entity].filter(r=>r.source_id === sourceId && r.status === 'posted');
function settle(state,row,entity,kind) {
  const sale = entity === 'invoices';
  const source = sourceFor(state,row,entity,{party:sale?'customer_id':'supplier_id'});
  if (sale && source.status === 'draft') fail('Post the invoice first.');
  if (!sale && !source.bill_number && !['received','partially_received'].includes(source.status)) fail('Receive the purchase before settling it.');
  const total = asNumber(sale ? source.total : (source.bill_total || source.total));
  const paid = asNumber(sale ? source.amount_paid : source.bill_amount_paid);
  const credited = asNumber(source.credit_total);
  if (row.amount > money(total-paid-credited)) fail('Amount exceeds the outstanding balance.');
  if (kind === 'credit') source.credit_total = money(credited+row.amount);
  else if (sale) source.amount_paid = money(paid+row.amount);
  else source.bill_amount_paid = money(paid+row.amount);
  const balance = money(total - asNumber(sale ? source.amount_paid : source.bill_amount_paid) - asNumber(source.credit_total));
  if (sale) { source.balance=balance; source.status=balance===0?'paid':'partial'; }
  else { source.bill_balance=balance; source.bill_status=balance===0?'paid':'partial'; }
  if (sale && source.order_id) {
    const order=find(state,'orders',source.order_id);
    if (order) {order.amount_paid=source.amount_paid;order.payment_status=source.status;}
  }
}
function invoice(state,row,{issueStock=true}={}) {
  const customer = find(state,'customers',row.customer_id);
  const credit = norm(customer?.classification) === 'credit';
  const limit = asNumber(customer?.credit_limit);
  const open = state.invoices.filter(x=>x.id!==row.id && x.customer_id===row.customer_id && !['draft','cancelled','archived'].includes(x.status)).reduce((s,x)=>s+invoiceBalance(x),0);
  if (credit && limit > 0 && money(open+row.total)>limit) fail('This invoice exceeds the customer credit limit.');
  if (issueStock) move(state,row,row.items,row.branch_id,-1,'Sales issue');
  row.amount_paid=0;
  row.balance=row.total;
  row.status='unpaid';
}
export const invoiceBalance = row => Math.max(0,money(asNumber(row.total)-asNumber(row.amount_paid)-asNumber(row.credit_total)));
export const purchaseBalance = row => Math.max(0,money(asNumber(row.bill_total || (['received','partially_received'].includes(row.status)?row.total:0))-asNumber(row.bill_amount_paid)-asNumber(row.credit_total)));

const demoAccounts=[
  ['1010','Cash and bank','Asset'],['1100','Trade receivables','Asset'],['1200','Inventory','Asset'],
  ['2010','Trade payables','Liability'],['2020','Stock receipt clearing','Liability'],['4100','Sales revenue','Income'],
  ['4200','Other income','Income'],['5100','Operating expenses','Expense'],
  ['5200','Commission expense','Expense'],['4300','Sales credits','Income'],
];
const journalRules={
  valuedStockReceipt:['1200','2020'],
  invoice:['1100','4100'],purchaseReceipt:['1200','2010'],purchaseReturn:['2010','1200'],
  customerPayment:['1010','1100'],supplierPayment:['2010','1010'],
  customerCredit:['4300','1100'],supplierDebit:['2010','1200'],
  supplierReceipts:['1010','2010'],customerPaymentsOut:['1100','1010'],
  expenses:['5100','1010'],expenseReturns:['1010','5100'],income:['1010','4200'],
  incomeReturns:['4200','1010'],commissions:['5200','1010'],commissionReturns:['1010','5200'],
};
function journal(state,row,kind,value,description) {
  const sides=journalRules[kind];
  const amount=money(value||0);
  if(!sides||amount<=0) return;
  const number=allocate(state,'journal');
  const lines=sides.map((account,index)=>({account,account_name:state.demoAccounts.find(x=>x.code===account)?.name||account,debit:index===0?amount:0,credit:index===1?amount:0}));
  add(state,'journal',{id:id(),number,name:description,source_id:row.id,source_number:numberOf(row),branch_id:row.branch_id,date:row.date||today(),total:amount,status:'posted',lines});
}
function post(state,feature,row,action) {
  if (action === 'approve') {
    row.status=feature.post==='quote'?'accepted':'approved';
    return;
  }
  if (action === 'convert') {
    if (row.invoice_id || row.converted_invoice_id) fail('This document already has an invoice.');
    if (!row.items?.length) fail('This document has no item lines.');
    const number=allocate(state,'invoices');
    const issued = linkNames(state,{...copy(row),id:id(),number,invoice_number:number,invoice_date:today(),date:today(),source_id:row.id,status:'draft',variant:'',origin:'demo',discount:asNumber(row.discount),total:money(row.total || totalFor(row.items))});
    invoice(state,issued,{issueStock:feature.post!=='delivery'});
    add(state,'invoices',issued);
    journal(state,issued,'invoice',issued.total,'Issued invoice');
    row.invoice_id=issued.id;
    row.converted_invoice_id=issued.id;
    row.status=feature.post==='delivery'?'invoiced':'converted';
    return;
  }
  switch (feature.post) {
    case 'quote': row.status='sent'; return;
    case 'purchaseQuote': row.status='approved'; return;
    case 'purchase': {
      if (row.source_id) {
        const quote=sourceFor(state,row,'purchaseQuotes',{party:'supplier_id'});
        if (quote.status!=='approved') fail('Approve the supplier quotation first.');
        if (quote.purchase_order_id) fail('This supplier quotation already has a purchase order.');
        quote.purchase_order_id=row.id; quote.status='converted';
      }
      row.status='approved'; return;
    }
    case 'invoice': invoice(state,row); journal(state,row,'invoice',row.total,feature.label);return;
    case 'stockIn':
      move(state,row,row.items,row.branch_id,1,feature.receiptCost?feature.label:'Stock receipt');
      if(feature.receiptCost) journal(state,row,'valuedStockReceipt',row.total,feature.label);
      break;
    case 'stockOut': move(state,row,row.items,row.branch_id,-1,'Store issue'); break;
    case 'adjust': move(state,row,row.items,row.branch_id,row.direction==='Decrease'?-1:1,'Stock adjustment'); break;
    case 'transfer':
      if (!row.to_branch_id || row.branch_id===row.to_branch_id) fail('Choose a different destination branch.');
      move(state,row,row.items,row.branch_id,-1,'Transfer dispatch');
      move(state,row,row.items,'IN-TRANSIT',1,'Transfer in transit');
      row.status='dispatched'; return;
    case 'transferReceipt': {
      const transfer=sourceFor(state,row,'transfers',{looseBranch:true});
      if (transfer.to_branch_id!==row.branch_id || !['dispatched','partial'].includes(transfer.status)) fail('Select an outstanding transfer to this destination.');
      const used=postedRows(state,'transferReceipts',transfer.id).flatMap(x=>x.items);
      assertRemaining(transfer.items,used,row.items);
      move(state,row,row.items,'IN-TRANSIT',-1,'Transfer transit release');
      move(state,row,row.items,row.branch_id,1,'Transfer receipt');
      transfer.status=Math.abs([...used,...row.items].reduce((t,x)=>t+x.quantity,0)-transfer.items.reduce((t,x)=>t+x.quantity,0))<0.000001?'received':'partial';
      break;
    }
    case 'purchaseReceipt': {
      const purchase=sourceFor(state,row,'purchases',{party:'supplier_id'});
      if (!['approved','sent','partially_received','ordered'].includes(purchase.status)) fail('Choose an approved purchase with outstanding quantities.');
      const previouslyReceived=(purchase.items||[]).map(x=>({...x,quantity:asNumber(x.received_qty)}));
      assertRemaining(purchase.items,previouslyReceived,row.items);
      move(state,row,row.items,row.branch_id,1,'Purchase receipt');
      const received=new Map();
      for (const line of row.items) received.set(line.product_id,(received.get(line.product_id)||0)+line.quantity);
      for (const line of purchase.items) {
        const quantity=Math.min(Math.max(0,line.quantity-asNumber(line.received_qty)),received.get(line.product_id)||0);
        line.received_qty=asNumber(line.received_qty)+quantity;
        received.set(line.product_id,(received.get(line.product_id)||0)-quantity);
      }
      purchase.status=purchase.items.every(x=>x.received_qty>=x.quantity)?'received':'partially_received';
      purchase.bill_total=money(purchase.items.reduce((s,x)=>s+asNumber(x.received_qty)*asNumber(x.unit_price || x.unit_cost),0));
      purchase.bill_balance=purchaseBalance(purchase);
      break;
    }
    case 'purchaseReturn': {
      const receipt=sourceFor(state,row,'purchaseReceipts',{party:'supplier_id'});
      if (receipt.status!=='posted') fail('Post the source receipt first.');
      assertRemaining(receipt.items,postedRows(state,'purchaseReturns',receipt.id).flatMap(x=>x.items),row.items);
      move(state,row,row.items,row.branch_id,-1,'Purchase return'); break;
    }
    case 'return': {
      if (row.source_id) {
        const original=sourceFor(state,row,'invoices',{party:'customer_id'});
        if (original.status==='draft') fail('Post the original invoice first.');
        assertRemaining(original.items || [],postedRows(state,'salesReturns',original.id).flatMap(x=>x.items),row.items);
      }
      move(state,row,row.items,row.branch_id,1,'Sales return'); break;
    }
    case 'delivery':
      if (row.source_id) {
        const order=sourceFor(state,row,'orders',{party:'customer_id'});
        if (order.invoice_id || ['completed','delivered','invoiced','draft','new','closed','canceled'].includes(order.status)) fail('This order was already fulfilled.');
        const deliveries=state.deliveries.filter(x=>x.source_id===order.id&&['delivered','invoiced'].includes(x.status));
        assertRemaining(order.items,deliveries.flatMap(x=>x.items),row.items);
      }
      move(state,row,row.items,row.branch_id,-1,'Delivery');
      row.status='delivered';return;
    case 'price': if (!row.customer_id) find(state,'products',row.product_id).selling_price=row.selling_price;break;
    case 'cost': find(state,'products',row.product_id).cost_price=row.cost_price;break;
    case 'customerPayment': settle(state,row,'invoices','payment');break;
    case 'supplierPayment': settle(state,row,'purchases','payment');break;
    case 'customerCredit': settle(state,row,'invoices','credit');break;
    case 'supplierDebit': settle(state,row,'purchases','credit');break;
    case 'manualJournal': row.status='posted';return;
    case 'voucher': {
      const sourceType=feature.fields.find(x=>x.key==='source_id')?.type;
      if (sourceType && row.source_id) {
        const source=sourceFor(state,row,sourceType);
        if (['commissionReturns','expenseReturns','incomeReturns'].includes(feature.entity)) {
          if (source.status!=='posted') fail('Post the original voucher first.');
          if (row.amount + sum(postedRows(state,feature.entity,source.id),'amount')>asNumber(source.amount)) fail('Return exceeds the source voucher amount.');
        }
      }
      break;
    }
    default: fail('This document does not support posting.');
  }
  row.status='posted';
  journal(state,row,feature.post==='voucher'?feature.entity:feature.post,row.amount??row.total,feature.label);
}

export function stockReceiptCosts(items, percent) {
  const rate=Number(percent);
  if(String(percent??'').trim()===''||!Number.isFinite(rate)||rate<0||rate>100||!items.length) return null;
  let base=0, surcharge=0;
  const lines=[];
  for(const item of items) {
    const quantity=Number(item.quantity), unitCost=Number(item.unit_price);
    if(!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(unitCost)||unitCost<0||String(item.unit_price??'').trim()==='') return null;
    const baseTotal=money(quantity*money(unitCost));
    base=money(base+baseTotal);
    const charge=money(money(base*rate/100)-surcharge);
    surcharge=money(surcharge+charge);
    const total=money(baseTotal+charge);
    lines.push({...item,base_total:baseTotal,landed_charge:charge,unit_cost:total/quantity,total});
  }
  return {lines,base,surcharge,total:money(base+surcharge)};
}

export function purchaseLineProgress(line, orderStatus) {
  const ordered=asNumber(line.quantity);
  const received=Math.min(ordered,Math.max(0,asNumber(line.received_qty??(orderStatus==='received'?ordered:0))));
  return {ordered,received,outstanding:Math.max(0,ordered-received)};
}

export function purchaseStatistics(orders) {
  const totals={openOrders:0,receivedOrders:0,openLines:0,outstandingValue:0};
  for(const order of orders) {
    if(order.status==='received') totals.receivedOrders++;
    if(!['approved','sent','ordered','partially_received'].includes(order.status)) continue;
    const open=order.items?.filter(line=>purchaseLineProgress(line,order.status).outstanding>0)||[];
    if(open.length) totals.openOrders++;
    totals.openLines+=open.length;
    for(const line of open) {
      totals.outstandingValue+=money(purchaseLineProgress(line,order.status).outstanding*asNumber(line.unit_price??line.unit_cost??(Number(line.total)/line.quantity||0)));
    }
  }
  totals.outstandingValue=money(totals.outstandingValue);
  return totals;
}

export function pendingDeliveriesForYear(state, year) {
  const inYear=row=>String(row.date||row.order_date||'').startsWith(year+'-');
  const fulfilled=state.deliveries.filter(row=>['delivered','invoiced'].includes(row.status));
  const deliveredByOrder=new Map();
  for(const delivery of fulfilled) {
    const used=deliveredByOrder.get(delivery.source_id)||new Map();
    for(const item of delivery.items||[]) used.set(item.product_id,(used.get(item.product_id)||0)+asNumber(item.quantity));
    deliveredByOrder.set(delivery.source_id,used);
  }
  const rows=[];
  for(const order of state.orders) {
    if(!inYear(order)||order.invoice_id||['draft','new','cancelled','canceled','void','archived','closed','completed','delivered','invoiced'].includes(order.status)) continue;
    const used=deliveredByOrder.get(order.id)||new Map();
    const items=[];
    for(const line of order.items||[]) {
      const delivered=Math.min(asNumber(line.quantity),used.get(line.product_id)||0);
      used.set(line.product_id,(used.get(line.product_id)||0)-delivered);
      const quantity=asNumber(line.quantity)-delivered;
      const unit_price=line.unit_price??(Number(line.total)/line.quantity||0);
      if(quantity>0) items.push({...line,quantity,unit_price,total:money(quantity*unit_price)});
    }
    if(items.length) rows.push({...order,items,total:totalFor(items),status:'Awaiting delivery',queueEntity:'orders'});
  }
  for(const delivery of fulfilled) {
    if(inYear(delivery)&&delivery.status==='delivered'&&!delivery.invoice_id) rows.push({...delivery,status:'Awaiting invoice',queueEntity:'deliveries'});
  }
  return rows;
}

export function validate(state,feature,row) {
  for (const f of feature.fields) {
    const v=row[f.key];
    if (f.required && !String(v ?? '').trim()) fail(`${f.label} is required.`);
    if (v != null && v !== '' && ['money','quantity','cost','percent'].includes(f.type)) {
      if (!Number.isFinite(Number(v)) || Number(v)<0) fail(`${f.label} must be a non-negative number.`);
      row[f.key]=f.type==='money'?money(v):Number(v);
    }
    if (f.type==='email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) fail('Enter a valid email address.');
    if (Array.isArray(state[f.type]) && v && (!find(state,f.type,v)||isArchived(find(state,f.type,v)))) fail(`Select an active ${f.label.toLowerCase()}.`);
  }
  if (feature.entity==='numbering'&&(!Number.isInteger(row.next)||row.next<1||!prefixes[row.document]&&!numberField[row.document]&&!entries.includes(row.document))) fail('Choose an existing document type and a positive sequence number.');
  if (feature.entity==='products'&&row.barcode&&state.products.some(x=>x.id!==row.id&&norm(x.barcode)===norm(row.barcode))) fail('This barcode is already assigned to another item.');
  if (feature.entity==='fiscalPeriods') {
    if(row.start_date>row.end_date) fail('End date must be on or after the start date.');
    if((state.fiscalPeriods||[]).some(period=>period.id!==row.id&&!isArchived(period)&&period.start_date<=row.end_date&&period.end_date>=row.start_date)) fail('This period overlaps an existing period.');
  }
  if (feature.entity==='bankAccounts'&&row.account_last_four&&!/^\d{4}$/.test(row.account_last_four)) fail('Enter only the last four digits of the account.');
  if (feature.entity==='refundDrafts') {
    const receipt=find(state,'customerPayments',row.source_id);
    if(!receipt||receipt.status!=='posted'||receipt.branch_id!==row.branch_id||receipt.customer_id!==row.customer_id) fail('Select a posted receipt for this customer and branch.');
    if (asNumber(row.amount)>asNumber(receipt.amount)) fail('Amount cannot exceed the original receipt.');
  }
  if (row.amount != null && asNumber(row.amount)<=0) fail('Amount must be greater than zero.');
  if (feature.lines) {
    if (!row.items?.length) fail('Add at least one item.');
    row.items=row.items.map(line=>{
      const product=find(state,'products',line.product_id);
      const quantity=Number(line.quantity),price=Number(line.unit_price || 0);
      if(feature.receiptCost&&String(line.unit_price??'').trim()==='') fail('Enter the unit cost for every receipt line.');
      if (!product || isArchived(product) || !Number.isFinite(quantity) || quantity<=0 || !Number.isFinite(price) || price<0) fail('Each line needs an item, a positive quantity and a valid price.');
      return {...line,name:product.name,sku:product.sku,quantity,unit_price:money(price),total:money(quantity*price)};
    });
    row.subtotal=totalFor(row.items);
    if (asNumber(row.discount)>row.subtotal) fail('Discount cannot exceed the subtotal.');
    if (asNumber(row.discount)>asNumber(find(state,'roles',state.profile.role)?.discount_limit)) fail('The discount exceeds the current demo role limit.');
    row.total=money(row.subtotal-asNumber(row.discount));
    if(feature.receiptCost) {
      const cost=stockReceiptCosts(row.items,feature.receiptCost==='percentage'?row.cost_percent:0);
      if(!cost) fail('Enter a receipt cost for each line and a percentage from 0 to 100.');
      row.receipt_cost=feature.receiptCost;
      row.items=cost.lines;
      row.surcharge_total=cost.surcharge;
      row.total=cost.total;
    }
  }
  if (feature.journal) {
    if (!Array.isArray(row.lines) || row.lines.length<2) fail('Add at least two journal lines.');
    row.lines=row.lines.map(line=>{
      const account=find(state,'demoAccounts',line.account),debit=Number(line.debit||0),credit=Number(line.credit||0);
      if(!account||isArchived(account)||!Number.isFinite(debit)||!Number.isFinite(credit)||debit<0||credit<0||(money(debit)>0)===(money(credit)>0)) fail('Each journal line needs an active account and either a debit or a credit.');
      return {account:account.id,account_name:account.name,debit:money(debit),credit:money(credit)};
    });
    const debit=sum(row.lines,'debit'),credit=sum(row.lines,'credit');
    if(debit!==credit) fail('Total debits must equal total credits.');
    row.total=debit;
  }
  const uniqueness=({products:'sku',branches:'code',numbering:'document',demoUsers:'email',demoAccounts:'code'})[feature.entity] || (['categories','brands','units','paymentTypes','roles'].includes(feature.entity)?'name':null);
  if (uniqueness && row[uniqueness] && state[feature.entity].some(x=>x.id!==row.id&&norm(x[uniqueness])===norm(row[uniqueness]))) fail(`${uniqueness} is already in use.`);
  if (feature.entity==='products' && row.supersede_id) {
    const visited=new Set([row.id]);
    for(let next=row.supersede_id;next;next=find(state,'products',next)?.supersede_id) {
      if(visited.has(next)) fail('Supersession cannot form a cycle.');
      visited.add(next);
    }
  }
}
export function permittedActions(feature,row) {
  if(!row || feature.master || !feature.post) return [];
  if(feature.post==='quote') {
    if(row.status==='accepted' && !row.invoice_id && !row.converted_invoice_id) return [['convert','Generate invoice']];
    if(['sent','prepared','under_review'].includes(row.status)) return [['approve','Approve quotation']];
    if(isDraft(row)) return [['post','Submit quotation']];
    return [];
  }
  if(feature.post==='delivery'&&row.status==='delivered') return [['convert','Generate invoice']];
  if(isDraft(row)) return [['post',({transfer:'Dispatch transfer',transferReceipt:'Receive stock',purchaseReceipt:'Post receipt',purchase:'Approve purchase order',invoice:'Post invoice'})[feature.post] || 'Post document']];
  return [];
}

const EXAMPLES_VERSION=1;
const legacyVersion=()=> 'oracle-menu-1:'+(Number(today().slice(0,4))-1);

function addLegacyExamples(state) {
  const version=legacyVersion();
  if(state.legacyExampleVersion===version) return;
  const year=Number(today().slice(0,4))-1;
  const branch_id=state.branches.find(row=>!isArchived(row))?.id;
  const item=state.products.find(row=>row.id==='demo:walkthrough:filter'&&!isArchived(row))||state.products.find(row=>row.origin==='demo-example'&&!isArchived(row));
  const customer_id=state.customers.find(row=>row.id==='demo:walkthrough:customer'&&!isArchived(row))?.id;
  if(!branch_id||!item||!customer_id) {
    state.legacyExampleVersion=version;
    return;
  }
  const product_id=item.id;
  const supplier_id=state.suppliers.find(row=>row.id==='demo:walkthrough:supplier'&&!isArchived(row))?.id;
  const common={branch_id,origin:'demo-example'};
  const orderId='demo:oracle:prior-order:'+year;
  const examples=[
    ['srv-variable-cost','DEMO-SRV-VARIABLE',{reference:'DEMO-COST-01',supplier_id,date:today(),items:[{product_id,quantity:6,unit_price:18.75},{product_id,quantity:4,unit_price:21.5}]}],
    ['srv-percentage','DEMO-SRV-PERCENT',{reference:'DEMO-COST-02',supplier_id,date:today(),cost_percent:7.5,items:[{product_id,quantity:5,unit_price:20}]}],
    ['deliveries','DEMO-DN-PRIOR-'+year,{date:year+'-12-15',customer_id,source_id:orderId,items:[{product_id,quantity:1,unit_price:45}]}],
  ];
  if(!find(state,'orders',orderId)) {
    add(state,'orders',linkNames(state,{...common,id:orderId,customer_id,order_date:year+'-12-14',order_number:'DEMO-SO-PRIOR-'+year,status:'ready',items:[{product_id,sku:item.sku,name:item.name,quantity:3,unit_price:45,total:135}],total:135}));
  }
  for(const [key,number,fields] of examples) {
    const feature=features[key];
    const recordId='demo:oracle:'+number;
    if(find(state,feature.entity,recordId)) continue;
    const row=linkNames(state,{...common,...fields,id:recordId,number,status:'draft',variant:feature.variant||'',notes:'Oracle menu demo example'});
    validate(state,feature,row);
    add(state,feature.entity,row);
    post(state,feature,row,'post');
    audit(state,feature,row,'post');
  }
  state.legacyExampleVersion=version;
}

function addWalkthroughExamples(state) {
  if(state.examplesVersion===EXAMPLES_VERSION || !state.branches.length) return;
  const existingLengths=Object.fromEntries(Object.entries(state).filter(([,rows])=>Array.isArray(rows)).map(([key,rows])=>[key,rows.length]));
  const branch_id=state.branches[0].id;
  const destination=state.branches[1]?.id;
  const date=today();
  const method=state.paymentTypes.find(row=>row.id==='Cash')?.id||state.paymentTypes[0]?.id;
  if(!method) return;
  const base={branch_id,date,origin:'demo-example'};
  const numbering=state.numbering;
  state.numbering=[];
  const master=(table,key,fields)=>{
    const record={...fields,id:`demo:walkthrough:${key}`,origin:'demo-example'};
    add(state,table,record);
    return record.id;
  };
  const supplier_id=master('suppliers','supplier',{name:'Demo Parts Supply',code:'DEMO-SUP',payment_terms:'30 days'});
  const customer_id=master('customers','customer',{name:'Demo Workshop',code:'DEMO-CUS',classification:'Credit',credit_limit:2000});
  const product_id=master('products','filter',{sku:'DEMO-FLT',part_number:'DEMO-001',name:'Demo Oil Filter',category:state.categories[0]?.id,unit:state.units[0]?.id,supplier_id,cost_price:20,selling_price:45,reorder_level:6,on_hand:0,available:0});
  master('products','old-filter',{sku:'DEMO-FLT-OLD',part_number:'DEMO-000',name:'Demo Oil Filter (previous part)',supersede_id:product_id,on_hand:0,available:0});
  master('demoUsers','operator',{name:'Demo Warehouse Operator',email:'warehouse@example.invalid',role:state.roles[0]?.id,branch_id});
  const lines=(quantity,unit_price=45)=>[{product_id,quantity,unit_price}];
  let sequence=0;
  function document(key,fields,action='post') {
    const feature=features[key];
    const number=`DEMO-${prefixes[feature.entity]||feature.entity.toUpperCase().slice(0,5)}-${String(++sequence).padStart(3,'0')}`;
    const row=linkNames(state,{...base,notes:'Demo walkthrough example',...fields,id:`demo:walkthrough:document:${sequence}`,number,variant:feature.variant||'',status:'draft'});
    if(numberField[feature.entity])row[numberField[feature.entity]]=number;
    if(dateField[feature.entity])row[dateField[feature.entity]]=date;
    if(feature.entity==='purchases')row.expected_date=date;
    validate(state,feature,row);
    add(state,feature.entity,row);
    if(action)post(state,feature,row,action);
    audit(state,feature,row,action||'draft');
    return row;
  }
  const customer={customer_id},supplier={supplier_id};
  document('stock-receipts',{items:lines(24,20)});
  document('stock-adjustments',{items:lines(2,20),direction:'Increase'});
  document('prices',{product_id,selling_price:45});
  document('customer-pricing',{product_id,...customer,selling_price:42});
  document('costs',{product_id,cost_price:21});
  const purchaseQuote=document('purchase-quotes',{...supplier,items:lines(15,20)});
  const purchase=document('purchase-orders',{...supplier,source_id:purchaseQuote.id,items:lines(15,20)});
  const receipt=document('purchase-receipts',{...supplier,source_id:purchase.id,items:lines(10,20)});
  document('purchase-returns',{...supplier,source_id:receipt.id,items:lines(1,20)});
  document('supplier-payments',{...supplier,source_id:purchase.id,amount:60,method});
  document('supplier-debits',{...supplier,source_id:purchase.id,amount:20});
  document('supplier-receipts',{...supplier,amount:10,method});
  const quote=document('online-quotes',{...customer,items:lines(5,42)});
  post(state,features.quotes,quote,'approve');
  post(state,features.quotes,quote,'convert');
  document('quotes',{...customer,items:lines(3,42)});
  document('quote-approvals',{...customer,items:lines(2,42)},'approve');
  const invoice=find(state,'invoices',quote.invoice_id);
  document('invoice-part-payments',{...customer,source_id:invoice.id,amount:50,method});
  document('credit-notes',{...customer,source_id:invoice.id,amount:15});
  document('invoice-returns',{...customer,source_id:invoice.id,items:lines(1,42)});
  document('sales-returns',{...customer,items:lines(1,42)});
  const commission=document('commission-vouchers',{salesperson:'Demo Sales Operator',source_id:invoice.id,amount:10});
  document('commission-returns',{source_id:commission.id,amount:2});
  document('customer-payment-vouchers',{...customer,amount:12,method});
  document('customer-lpos',{...customer,external_number:'DEMO-LPO-1001',items:lines(4,42)});
  document('store-issues',{recipient:'Demo service counter',items:lines(1,20)});
  if(destination) {
    const transfer=document('transfers',{to_branch_id:destination,items:lines(8,20)});
    document('online-transfer-receipts',{branch_id:destination,source_id:transfer.id,items:lines(3,20)});
  }
  const orderLine={...lines(4,42)[0],name:'Demo Oil Filter',sku:'DEMO-FLT',total:168};
  const order=linkNames(state,{...base,...customer,id:'demo:walkthrough:order',order_number:'DEMO-SO-001',order_date:date,salesperson:'Demo Sales Operator',items:[orderLine],total:168,status:'ready'});
  add(state,'orders',order);
  const delivery=document('deliveries',{...customer,source_id:order.id,items:lines(2,42)});
  post(state,features.deliveries,delivery,'convert');
  document('deliveries',{...customer,source_id:order.id,items:lines(1,42)});
  const expense=document('expenses',{account:'Demo packaging',amount:30,method});
  document('expense-returns',{source_id:expense.id,amount:5});
  const income=document('income',{account:'Demo service income',amount:40,method});
  document('income-returns',{source_id:income.id,amount:8});
  master('notifications','notification',{title:'Demo purchase partially received',message:'The walkthrough purchase still has an outstanding quantity.',type:'info',status:'unread',created_at:date});
  state.numbering=numbering;
  if(!state.numbering.some(row=>row.document==='invoices')) master('numbering','sequence',{document:'invoices',prefix:'INV',next:Math.max(1,asNumber(state.settings.next_invoice))});
  for(const [key,count] of Object.entries(existingLengths)) {
    const rows=state[key];
    if(key!=='numbering') for(const row of rows.slice(0,rows.length-count)) row.origin='demo-example';
  }
  state.examplesVersion=EXAMPLES_VERSION;
}

function seedState(original, imported) {
  const state=copy(original);
  Object.assign(state,Object.fromEntries(entries.map(k=>[k,[]])));
  state.categories=[...new Set([...state.products.map(x=>x.category),'Imported catalogue'].filter(Boolean))].map(suggestion);
  state.brands=['Toyota','Nissan','Other'].map(suggestion);
  state.units=['Each','Set','Pack','Litre'].map(suggestion);
  state.paymentTypes=['Cash','Card','Bank transfer','Cheque','Credit'].map(suggestion);
  state.roles=[{id:'demo-admin',name:'Demo Administrator',discount_limit:500},{id:'demo-sales',name:'Demo Sales',discount_limit:50}];
  state.demoUsers=[];
  state.demoAccounts=demoAccounts.map(([code,name,account_type])=>({id:code,code,name,account_type}));
  state.profile={name:'Demo Operator',role:'demo-admin',branch_id:'all'};
  state.stock={};
  for (const entity of ['orders','quotations','invoices','purchases']) {
    for (const row of state[entity]) {
      if (!row.customer_id && row.customer_name) row.customer_id=state.customers.find(x=>norm(x.name)===norm(row.customer_name))?.id;
      if (!row.supplier_id && row.supplier_name) row.supplier_id=state.suppliers.find(x=>norm(x.name)===norm(row.supplier_name))?.id;
    }
  }
  for(const p of state.products) {
    p.part_number ||= p.oem_number || p.sku;
    if(p.vehicle_make && !find(state,'brands',p.vehicle_make)) state.brands.push(suggestion(p.vehicle_make));
    // The recovered fixture supplies aggregate stock only.
    state.stock[stockKey(p.id,state.branches[0].id)]=asNumber(p.on_hand ?? (asNumber(p.available)+asNumber(p.reserved)));
  }
  if(imported?.rows?.length) applyImport(state,imported,'Bundled client workbook');
  return state;
}

export function applyImport(state,preview,filename) {
  for (const candidate of preview.rows) {
    const conflict=state.products.some(x=>norm(x.sku)===norm(candidate.sku));
    if(conflict) fail(`Catalogue changed: duplicate ${candidate.sku}. Preview again.`);
    const row={...candidate};
    if(row.supplier_reference) {
      let existing=state.suppliers.find(x=>norm(x.name)===norm(row.supplier_reference));
      if(!existing) {existing={id:id(),name:row.supplier_reference,origin:'client-sample'};add(state,'suppliers',existing);}
      row.supplier_id=existing.id;
    }
    if(row.vehicle_make && !find(state,'brands',row.vehicle_make)) state.brands.push(suggestion(row.vehicle_make));
    add(state,'products',row);
  }
  add(state,'imports',{id:id(),date:today(),name:filename,accepted:preview.rows.length,rejected:preview.errors.length,issues:preview.errors,sheets:preview.sheets});
}
export function createDemoRepository(original, imported, storage=globalThis.localStorage, {examples=false}={}) {
  const initial=()=>{
    const fresh=seedState(original(),imported);
    if(examples) {addWalkthroughExamples(fresh);addLegacyExamples(fresh);}
    initializePOS(fresh);
    return fresh;
  };
  let state;
  let startupError='';
  try {
    const raw=storage?.getItem(STORAGE_KEY);
    state=raw?JSON.parse(raw):initial();
    if(!raw&&examples) { try {storage?.setItem(STORAGE_KEY,JSON.stringify(state));} catch {startupError='Demo examples are available, but browser storage is blocked.';} }
    state.journal??=[];
    state.demoAccounts??=demoAccounts.map(([code,name,account_type])=>({id:code,code,name,account_type}));
    if(!state.demoAccounts.some(row=>row.code==='2020')) {
      const [code,name,account_type]=demoAccounts.find(row=>row[0]==='2020');
      state.demoAccounts.push({id:code,code,name,account_type});
    }
    if(!Array.isArray(state.products)||!state.stock||!state.profile) fail('Invalid saved demo data.');
    initializePOS(state);
  } catch { state=initial();startupError='Saved demo data was unavailable. The sample dataset was opened.'; }
  if(examples&&(state.examplesVersion!==EXAMPLES_VERSION||state.legacyExampleVersion!==legacyVersion())) {
    try {
      const next=copy(state);
      addWalkthroughExamples(next);
      addLegacyExamples(next);
      storage?.setItem(STORAGE_KEY,JSON.stringify(next));
      state=next;
    } catch { startupError='The walkthrough examples could not be added. Existing demo records were kept.'; }
  }
  const listeners=new Set();
  const commit = (make,replace=false)=>{
    const next=replace?make():copy(state);
    const result=replace?undefined:make(next);
    try { storage?.setItem(STORAGE_KEY,JSON.stringify(next)); }
    catch { fail('Demo storage is full or blocked. This change was not saved.'); }
    state=next;
    listeners.forEach(fn=>fn());
    return result;
  };
  const api={
    get:()=>state,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);},startupError,
    add:(entity,row)=>commit(s=>{
      if(entity==='products' && s.products.some(x=>norm(x.sku)===norm(row.sku))) fail('Item code already exists.');
      add(s,entity,row);
      if(entity==='products' && asNumber(row.on_hand??row.available)>0) move(s,{...row,number:row.sku},[{product_id:row.id,quantity:asNumber(row.on_hand??row.available)}],s.branches[0].id,1,'Demo opening stock');
    }),
    update:(entity,key,patch)=>commit(s=>{
      const row=find(s,entity,key);
      if(!row) return;
      if(entity==='products' && patch.sku && s.products.some(x=>x.id!==key&&norm(x.sku)===norm(patch.sku))) fail('Item code already exists.');
      if(entity==='products' && 'available' in patch) {
        const difference=asNumber(patch.available)-asNumber(row.available);
        if(difference) move(s,{...row,number:row.sku},[{product_id:key,quantity:Math.abs(difference)}],s.branches[0].id,Math.sign(difference),'Catalogue adjustment');
        const {available,on_hand,...rest}=patch;
        Object.assign(row,rest);
      } else Object.assign(row,patch);
    }),
    updateSettings:patch=>commit(s=>Object.assign(s.settings,patch)),
    reset:()=>commit(initial,true),
    profile:patch=>commit(s=>Object.assign(s.profile,patch)),
    saveDashboard:(branch,layout)=>commit(s=>{
      if(branch!=='all'&&!s.branches.some(row=>row.id===branch&&!isArchived(row))) fail('Choose an active shop.');
      s.profile.dashboardLayouts={...s.profile.dashboardLayouts,[branch]:normalizeDashboardLayout(layout,branch==='all'?'owner':'shop')};
    }),
    save:(feature,values,recordId)=>commit(s=>{
      const current=find(s,feature.entity,recordId);
      if(recordId&&!current) fail('Record no longer exists.');
      if(current&&!canEdit(feature,current)) fail('This record is locked.');
      const row=linkNames(s,{...current,...copy(values),id:current?.id||id()});
      if(feature.customerSegment) row.customer_segment=feature.customerSegment;
      if(!feature.master) {
        row.date ||= today();row.status ||= 'draft';row.variant ||= feature.variant || '';
        row.number ||= current ? numberOf(current) : allocate(s,feature.entity);
        if(numberField[feature.entity]) row[numberField[feature.entity]]=row.number;
        if(dateField[feature.entity]) row[dateField[feature.entity]]=row.date;
      }
      validate(s,feature,row);
      if(current) s[feature.entity][s[feature.entity].indexOf(current)]=row;
      else add(s,feature.entity,row);
      audit(s,feature,row,current?'Edited':'Created');
      return row.id;
    }),
    archive:(feature,key)=>commit(s=>{
      const row=find(s,feature.entity,key);
      if(!canArchive(feature,row)) fail('Only active master records or unposted drafts can be archived.');
      if(feature.entity==='products'&&(asNumber(row.reserved)>0||[...s.branches.map(b=>b.id),'IN-TRANSIT'].some(branch=>knownStock(s,key,branch)!==0))) fail('Clear the item’s stock and reservations before archiving it.');
      if(feature.entity==='branches') {
        if(s.branches.filter(branch=>!isArchived(branch)).length<2) fail('Keep at least one active branch.');
        if(Object.entries(s).some(([entity,rows])=>entity!=='branches'&&Array.isArray(rows)&&rows.some(record=>!isArchived(record)&&(record.branch_id===key||record.to_branch_id===key)))||s.products.some(item=>knownStock(s,item.id,key)!==0)) fail('A branch with stock or linked records must stay active.');
        if(s.profile.branch_id===key) s.profile.branch_id='all';
      }
      if(feature.entity==='roles'&&s.profile.role===key) fail('Choose another demo role before archiving this one.');
      row.archived_from=row.status||null;
      row.status='archived';
      audit(s,feature,row,feature.master?'Archived':'Draft removed');
    }),
    restore:(feature,key)=>commit(s=>{
      const row=find(s,feature.entity,key);
      if(!isArchived(row)) fail('This record is not archived.');
      if(row.archived_from) row.status=row.archived_from;
      else delete row.status;
      delete row.archived_from;
      audit(s,feature,row,'Restored');
    }),
    action:(feature,key,action)=>commit(s=>{
      const row=find(s,feature.entity,key);
      if(!permittedActions(feature,row).some(([value])=>value===action)) fail('The action is no longer available.');
      validate(s,feature,row);
      post(s,feature,row,action);
      audit(s,feature,row,action);
    }),
    import:(preview,filename)=>commit(s=>applyImport(s,preview,filename)),
    setPOSPermission:(userId,enabled)=>commit(s=>{
      if(s.profile.role!=='demo-admin') fail('Use the Demo Administrator profile to manage POS access.');
      const user=find(s,'demoUsers',userId);
      if(!user||isArchived(user)) fail('Choose an active employee.');
      user.pos_enabled=Boolean(enabled);
      audit(s,features.users,user,enabled?'POS access granted':'POS access removed');
    }),
    openPOSShift:({userId,branch,openingCash})=>commit(s=>{
      if(activePOSShift(s)) fail('Close the open POS shift before starting another.');
      const shop=find(s,'branches',branch);
      if(!shop||isArchived(shop)) fail('Select an active branch.');
      const user=allowedPOSSalespeople(s,branch).find(employee=>employee.id===userId);
      if(!user) fail('Choose a salesperson with POS access for this branch.');
      const shift={id:id(),salesperson_id:user.id,salesperson:user.name,branch_id:branch,
        branch_name:shop.name,opened_at:new Date().toISOString(),opening_cash:posCashAmount(openingCash,'opening cash')};
      add(s,'posShifts',shift);
      audit(s,features['sales-invoices'],{...shift,number:shift.salesperson},'POS shift opened');
      return shift.id;
    }),
    closePOSShift:({shiftId,countedCash})=>commit(s=>{
      const shift=activePOSShift(s);
      if(!shift||shift.id!==shiftId) fail('This POS shift is already closed.');
      const totals=posShiftTotals(s,shift);
      const counted=String(countedCash??'').trim()===''?null:posCashAmount(countedCash,'counted cash');
      Object.assign(shift,totals,{closed_at:new Date().toISOString(),counted_cash:counted,
        cash_difference:counted===null?null:money(counted-totals.expected_cash)});
      audit(s,features['sales-invoices'],{...shift,number:shift.salesperson},'POS shift closed');
      return shift.id;
    }),
    pos:({shiftId,lines,method,tendered})=>commit(s=>{
      const feature=features['sales-invoices'];
      const shift=activePOSShift(s);
      if(!shift||shift.id!==shiftId) fail('Log in to POS to complete a sale.');
      const {salesperson:seller,salesperson_id,branch_id:branch}=shift;
      if(!allowedPOSSalespeople(s,branch).some(user=>user.id===salesperson_id)) fail('The salesperson no longer has POS access. Log out and choose another salesperson.');
      if(!['cash','card','credit'].includes(method)) fail('Choose a payment method.');
      if(!Array.isArray(lines)||!lines.length) fail('Add at least one item.');
      const sale={items:lines};
      validate(s,{...feature,fields:[]},sale);
      const {items:saleLines,total}=sale;
      const received=method==='credit'?0:String(tendered??'').trim()===''?total:posCashAmount(tendered,'tendered');
      const paid=money(Math.min(received,total));
      const orderNumber=allocate(s,'orders'),invoiceNumber=allocate(s,'invoices');
      const attribution={salesperson:seller,salesperson_id,pos_shift_id:shift.id};
      const order={id:id(),order_number:orderNumber,branch_id:branch,...attribution,customer_name:'Walk-in customer',order_date:today(),items:saleLines,total,status:'completed',amount_paid:paid,payment_status:paid===total?'paid':paid?'partial':'unpaid'};
      const row=linkNames(s,{id:id(),invoice_number:invoiceNumber,order_id:order.id,branch_id:branch,customer_name:order.customer_name,...attribution,sales_channel:'pos',payment_method:method,invoice_date:today(),date:today(),items:saleLines,total,status:order.payment_status,amount_paid:paid,balance:money(total-paid)});
      move(s,row,saleLines,branch,-1,'POS sale');
      order.invoice_id=row.id;
      add(s,'orders',order);add(s,'invoices',row);
      if(paid)add(s,'customerPayments',{id:id(),number:allocate(s,'customerPayments'),source_id:row.id,branch_id:branch,date:today(),amount:paid,method,status:'posted',customer_name:order.customer_name,pos_shift_id:shift.id});
      journal(s,row,'invoice',total,'POS invoice');
      if(paid) journal(s,row,'customerPayment',paid,'POS receipt');
      audit(s,feature,row,'POS checkout');
      return {orderNumber,invoiceNumber,invoiceId:row.id,seller,total,paid,change:method==='cash'?money(Math.max(0,received-total)):0,branch:row.branch_name};
    }),
  };
  return api;
}
export function dashboardSnapshot(state) {
  const activeBranches=state.branches.filter(branch=>!isArchived(branch));
  const scope=activeBranches.find(branch=>branch.id===state.profile?.branch_id)?.id;
  const branches=scope?activeBranches.filter(branch=>branch.id===scope):activeBranches;
  const products=state.products.filter(product=>product.status!=='archived');
  const visible=row=>!isArchived(row)&&(!scope||row.branch_id===scope);
  const scoped={
    ...state,branches,products:products.map(product=>{
      const onHand=branches.reduce((quantity,branch)=>quantity+knownStock(state,product.id,branch.id),0);
      const reserved=(!scope||scope===state.branches[0]?.id)?asNumber(product.reserved):0;
      return {...product,on_hand:onHand,available:Math.max(0,onHand-reserved)};
    }),
  };
  for(const key of ['invoices','orders','quotations','purchases']) scoped[key]=state[key].filter(visible);
  const branchRows=branches.map(branch=>{
    const invoices=state.invoices.filter(row=>row.branch_id===branch.id&&!['draft','cancelled','archived'].includes(row.status));
    const purchases=state.purchases.filter(row=>row.branch_id===branch.id&&!['draft','cancelled','archived'].includes(row.status));
    return {
      id:branch.id,name:branch.name,
      stockedItems:products.filter(product=>knownStock(state,product.id,branch.id)>0).length,
      invoiceCount:invoices.length,invoiced:sum(invoices,'total'),
      receivables:money(invoices.reduce((total,row)=>total+invoiceBalance(row),0)),
      payables:money(purchases.reduce((total,row)=>total+purchaseBalance(row),0)),
      incomingTransfers:state.transfers.filter(row=>row.to_branch_id===branch.id&&['dispatched','partial'].includes(row.status)).length,
    };
  });
  return {data:scoped,branches:branchRows,scope,clientItems:products.filter(product=>product.origin==='client-sample').length};
}

export function historicalPrice(state,productId,customerId,branchId) {
  const override=state.prices.find(r=>r.product_id===productId && r.customer_id===customerId && r.status==='posted');
  const related=[...state.invoices].filter(r=>!['draft','cancelled','archived'].includes(r.status)&&r.customer_id===customerId&&(!branchId||r.branch_id===branchId)).sort((a,b)=>String(b.invoice_date||b.date).localeCompare(String(a.invoice_date||a.date)));
  const prior=related.flatMap(r=>r.items||[]).find(r=>r.product_id===productId);
  return override?.selling_price ?? prior?.unit_price ?? find(state,'products',productId)?.selling_price ?? 0;
}
export {today,find,numberOf,locked,knownStock};
