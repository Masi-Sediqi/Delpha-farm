export function companySalesGroups(rows, period, showBatchNumbers = false) {
  const groups = new Map();
  for (const row of rows) {
    const company = String(row.company || 'بدون کمپنی').trim() || 'بدون کمپنی';
    const currency = String(row.billCurrency || row.currency || 'AFN');
    const key = JSON.stringify([company,currency]);
    if (!groups.has(key)) groups.set(key,{company,currency,products:new Map()});
    const group = groups.get(key);
    const name = row.productNameDari || row.product || '-';
    const productKey = showBatchNumbers ? row.id : String(row.productId || name);
    if (!group.products.has(productKey)) group.products.set(productKey,{name,quantity:0,amount:0,batchNumber:row.saleBatchNumbers?.join(", ") || "-"});
    const item = group.products.get(productKey);
    item.quantity += Number(row.quantity)||0;
    item.amount += Number(row.totalPrice ?? row.amount)||0;
  }
  return [...groups.values()].sort((a,b)=>a.company.localeCompare(b.company,'fa')||a.currency.localeCompare(b.currency)).map(group=>{
    const rows = [...group.products.values()].sort((a,b)=>a.name.localeCompare(b.name,'fa')).map((p,i)=>[i+1,p.name,p.quantity,p.quantity ? p.amount/p.quantity : 0,p.amount,...(showBatchNumbers ? [p.batchNumber] : [])]);
    return {company:group.company,currency:group.currency,title:`جدول فروشات کمپنی ${group.company} ${period} (${group.currency})`,rows,total:rows.reduce((s,r)=>s+r[4],0)};
  });
}
export async function companySalesWorkbook(ExcelJS, groups, showBatchNumbers = false) {
  const wb=new ExcelJS.Workbook(); wb.creator='APG Medicine Management';
  const headers=['#','اسم ادویه','مقدار','نرخ','مبلغ',...(showBatchNumbers ? ['بچ نمبر'] : [])];
  const lastColumn = showBatchNumbers ? 'F' : 'E';
  const border=Object.fromEntries(['top','bottom','left','right'].map(k=>[k,{style:'thin',color:{argb:'FF000000'}}]));
  const fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFD9D9D9'}};
  for (const [i,g] of (groups.length?groups:[{title:'جدول فروشات – بدون ریکارد',rows:[],total:0}]).entries()) {
    const ws=wb.addWorksheet(`Report ${i+1}`,{views:[{rightToLeft:true,state:'frozen',ySplit:2}]});
    ws.columns=[6,48,16,16,20,...(showBatchNumbers ? [26] : [])].map(width => ({width}));
    ws.pageSetup={paperSize:9,orientation:'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:2'};
    ws.mergeCells(`A1:${lastColumn}1`); ws.getCell('A1').value=g.title; ws.getRow(1).height=36;
    ws.getCell('A1').font={name:'Arial',size:15,bold:true,color:{argb:'FF15345B'}};
    ws.getCell('A1').alignment={horizontal:'center',vertical:'middle',wrapText:true};
    ws.addRow(headers).height=30;
    for (const row of g.rows) ws.addRow(row).height=24;
    for(let r=2;r<=g.rows.length+2;r++) for(let c=1;c<=headers.length;c++){
      const cell=ws.getCell(r,c);cell.border=border;cell.font={name:'Arial',size:12,bold:true,color:{argb:'FF15345B'}};
      cell.alignment={horizontal:c===2&&r>2?'right':'center',vertical:'middle',wrapText:true,readingOrder:c===2?'rtl':'ltr'};
      if(r===2)cell.fill=fill; else if(c>=3 && c<=5)cell.numFmt=c===3?'0.###':c===4?'0.000':'0.00';
    }
    const last=g.rows.length+3;ws.mergeCells(last,1,last,4);ws.getCell(last,1).value='مبلغ مجموعی فروشات';
    ws.getCell(last,5).value=g.rows.length?{formula:`SUM(E3:E${last-1})`,result:g.total}:0;
    ws.getCell(last,5).numFmt='#,##0.00';ws.getCell(last,5).fill=fill;
    for(const c of [1,5]){const cell=ws.getCell(last,c);cell.font={name:'Arial',size:14,bold:true,color:{argb:'FF15345B'}};cell.alignment={horizontal:'center',vertical:'middle'};}
    ws.getCell(last,5).border={bottom:{style:'double',color:{argb:'FF000000'}}};ws.getRow(last).height=32;ws.pageSetup.printArea=`A1:${lastColumn}${last}`;
  }
  return wb.xlsx.writeBuffer();
}
