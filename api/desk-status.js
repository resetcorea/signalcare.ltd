const desks = {
  mes: ['MES 자료 검토', 'MES review'],
  eligibility: ['등록 적격성 검토', 'Registration eligibility'],
  workflow: ['ICSM 업무', 'ICSM workflow']
};

module.exports = (req, res) => {
  const name = Object.hasOwn(desks, req.query.desk) && desks[req.query.desk];
  res.setHeader('Cache-Control', 'private, no-store');
  if (!name) return res.status(404).end();
  const en = req.query.lang === 'en';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const t=(ko,eng)=>en?eng:ko, lang=en?'en':'ko';
  const nav=Object.entries(desks).map(([k,v])=>'<a href="/'+k+'?lang='+lang+'">'+v[+en]+'</a>').join(' ');
  const mes='<p>'+t('순송전량 CSV 또는 Excel 첫 시트 · 최대 1 MB · 5,000행','Net export CSV or first Excel sheet · maximum 1 MB and 5,000 rows')+'</p><code>meter, start, end, value, unit</code><p><input id="file" type="file" accept=".csv,.xlsx"></p><button id="check">'+t('파일 검증','Validate file')+'</button>';
  const fields=[t('EPC 계약 서명일','EPC signature date'),t('사전통지 제출일','Prior notice date'),t('사전통지 증빙 확인','Prior notice evidence reviewed'),t('탄소권 및 REC 검토','Carbon rights and REC reviewed')];
  const review=fields.map((v,i)=>'<label><input id="f'+i+'" type="'+(i<2?'date':'checkbox')+'"> '+v+'</label>').join('');
  const workflow=req.query.desk==='workflow';
  const reviewForm=workflow?'<form id="review">'+review.replaceAll('type="date"', 'type="date" required')+'<button type="submit">'+t('결과 보기','View result')+'</button></form>':review;
  const note=t('사전 검토 전용 · 파일과 결과는 저장하지 않으며, 기관 승인 또는 발행 판정이 아닙니다.','Preflight only · files and results are not stored. Not an approval or issuance decision.');
  res.status(200).send(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${name[+en]}</title>
  <style>body{background:#101620;color:#edf4f0;font:16px/1.55 system-ui;margin:0}main{max-width:820px;margin:auto;padding:32px 18px}nav{display:flex;flex-wrap:wrap;gap:18px;border-bottom:1px solid #47525b;padding:12px 0}a{color:#92ddcb}label{display:block;margin:14px 0}button,input{font:inherit}output{display:block;white-space:pre-wrap;margin:20px 0}</style>
  <main><a href="/dashboard/?lang=${lang}#biomass">SignalCare · ${t('대시보드','Dashboard')}</a><nav>${nav}</nav><h1>${name[+en]}</h1><p>${note}</p>
  ${req.query.desk==='mes'?mes:reviewForm}<output aria-live="polite"></output></main>
  <script>
  const out=document.querySelector('output'),check=document.querySelector('#check');
  if(check)check.onclick=async()=>{const f=document.querySelector('#file').files[0];if(!f||f.size>1048576){out.textContent='${t('1 MB 이하 파일을 선택하세요.','Select a file up to 1 MB.')}';return}check.disabled=true;try{
  const r=await fetch('/api/mes-check',{method:'POST',headers:{'X-File-Type':f.name.split('.').pop().toLowerCase()},body:f});
  if(!r.ok||r.redirected)throw Error();const x=await r.json();
  out.textContent=['${t('유효 행','Valid rows')}: '+x.validRows,'MWh: '+(x.netMWh??'—'),...x.issues.map(i=>'#'+i.row+' '+i.reason)].join('\\n')
  }catch{out.textContent='${t('파일 형식·열 이름 또는 로그인 상태를 확인하세요.','Check the file, headers and sign-in status.')}'}finally{check.disabled=false}};
  else {const inputs=[...document.querySelectorAll('input')];function update(){
  const [a,b,c,d]=inputs;out.textContent=!a.value||!b.value?'${t('다음 작업: EPC·사전통지 날짜 확인','Next: confirm EPC and prior notice dates')}':b.value>=a.value?'${t('다음 작업: 사전통지 시점 기관 확인','Next: verify notice timing with the registry')}':!c.checked?'${t('다음 작업: 사전통지 증빙 확인','Next: review prior notice evidence')}':!d.checked?'${t('다음 작업: 탄소권·REC 확인','Next: review rights and REC')}':'${t('다음 작업: 방법론·추가성 독립 검토','Next: independent methodology and additionality review')}'}
  const form=document.querySelector('#review');
  if(form){
    const button=form.querySelector('button');
    let reviewed=false;
    form.onsubmit=e=>{e.preventDefault();update();reviewed=true;button.textContent='${t('결과 업데이트','Update result')}';};
    form.oninput=()=>{if(reviewed)out.textContent='${t('입력이 변경되었습니다. 결과를 업데이트하세요.','Inputs changed. Update the result.')}';};
  }else{inputs.forEach(i=>i.oninput=update);update()}}
  </script></html>`);
};
