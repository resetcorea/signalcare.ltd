// Read-only comparison of two exports from one scale in the same period.
(() => {
  function records(raw, json) {
    const s = raw.replace(/^\uFEFF/, '');
    if (json) {
      const rows = JSON.parse(s);
      if (!Array.isArray(rows) || !rows.length || !rows.every(r => r && typeof r === 'object' && !Array.isArray(r))) throw Error();
      return rows;
    }
    const table = [];
    let row = [], field = '', quoted = false, closed = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quoted) {
        if (c !== '"') field += c;
        else if (s[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (c === ',' || c === '\r' || c === '\n') {
        row.push(field); field = ''; closed = false;
        if (c !== ',') {
          if (c === '\r' && s[i + 1] === '\n') i++;
          table.push(row); row = [];
        }
      } else if (!closed && !field && c === '"') quoted = true;
      else if (closed || c === '"') throw Error();
      else field += c;
    }
    if (quoted) throw Error();
    if (row.length || field || closed) table.push([...row, field]);
    const [headers, ...rows] = table;
    if (!headers || headers.some(x => !x.trim()) || new Set(headers).size !== headers.length ||
        !rows.length || rows.some(r => r.length !== headers.length)) throw Error();
    return rows.map(r => Object.fromEntries(headers.map((h,i) => [h,r[i]])));
  }
  function grams(v) {
    if (!['string','number'].includes(typeof v) || !/^\d{1,12}(\.\d{1,3})?$/.test(String(v))) return null;
    const [kg,g=''] = String(v).split('.');
    return BigInt(kg)*1000n + BigInt(g.padEnd(3,'0'));
  }
  if (typeof module !== 'undefined') module.exports = {records, grams};
  if (typeof customElements === 'undefined') return;
  customElements.define('sc-intake-check', class extends HTMLElement {
    connectedCallback() {
      const t = (ko,en) => this.lang === 'ko' ? ko : en;
      this.replaceChildren();
      const el = (tag, txt, parent=this) => {
        const n=document.createElement(tag); n.textContent=txt; parent.append(n); return n;
      };
      el('h3',t('청도 반입 · 원본 대조','Cheongdo intake · source comparison'));
      const req=el('details','');
      el('summary',t('현장 자료 요청문','Field data request'),req);
      el('p',t('같은 계근대·기간의 원천 계근표와 SignalCare 반입 내보내기를 부탁드립니다. 양쪽 공통 계근번호, 총중량·공차중량·순중량의 단위와 원료 LOT 열을 알려주세요. 개인정보는 제외해 주세요. 기존 열 이름 그대로 UTF-8 CSV 또는 JSON 행 배열로 보내주세요.',
        'Please provide scale tickets and SignalCare intake exports for the same scale and period. Identify the shared ticket ID, gross, tare and net weight units, and raw material lot. Exclude personal data. Keep original column names in UTF-8 CSV or JSON row arrays.'),req);
      el('p',t('브라우저 내 대조 · 저장하지 않음 · kg 단위(소수 3자리까지)','Local comparison only · not saved · kg (up to three decimals)'));
      const sides=[], result=document.createElement('div');
      const fields=[[t('계근번호','Ticket ID'),t('총중량','Gross'),t('공차중량','Tare'),t('순중량','Net')],[t('계근번호','Ticket ID'),t('저장 순중량','Stored net'),t('원료 LOT','Raw lot')]];
      for (const [i,labels] of fields.entries()) {
        const section=el('fieldset',''), side={rows:[],selects:[],version:0}; sides.push(side);
        el('legend',i?t('SignalCare 반입 파일','SignalCare intake export'):t('계근대 원본','Scale export'),section);
        const file=el('input','',section); file.type='file'; file.accept='.csv,.json'; file.setAttribute('aria-label',section.firstChild.textContent);
        const mapping=el('div','',section);
        file.onchange=async()=>{
          const version=++side.version;
          mapping.replaceChildren(); result.replaceChildren(); side.rows=[]; side.selects=[];
          try {
            const f=file.files[0]; if (!f) return;
            if(f.size>2000000) throw Error();
            const rows=records(await f.text(),/\.json$/i.test(f.name));
            if(version!==side.version) return;
            const cols=Object.keys(rows[0]);
            side.selects=labels.map(label=>{
              const select=el('select','',el('label',label+' ',mapping));
              select.add(new Option(t('열 선택','Select column'),''));
              cols.forEach(k=>select.add(new Option(k,k)));
              select.onchange=()=>result.replaceChildren(); return select;
            });
            side.rows=rows;
          } catch { if(version===side.version) mapping.textContent=t('형식 오류 또는 2 MB 제한 초과','Invalid format or file exceeds 2 MB'); }
        };
      }
      const id=el('input','',el('label',t('대조할 계근번호 ','Ticket ID to compare ')));
      id.oninput=()=>result.replaceChildren();
      const btn=el('button',t('원본 대조','Compare records')); btn.type='button'; this.append(result);
      result.setAttribute('aria-live','polite');
      btn.onclick=()=>{
        result.replaceChildren();
        if(!id.value.trim() || sides.some((s,i)=>!s.rows.length || new Set(s.selects.map(x=>x.value).filter(Boolean)).size!==fields[i].length)){
          result.textContent=t('두 파일과 각 열, 계근번호를 지정하세요.','Select both files, distinct columns and a ticket ID.'); return;
        }
        const matches=sides.map(s=>s.rows.filter(r=>typeof r[s.selects[0].value]==='string' && r[s.selects[0].value]===id.value));
        if(matches.some(m=>m.length!==1)){
          result.textContent=t('대응 미확인: 원본 / 저장 건수 ','Unconfirmed: source / stored matches ')+matches.map(m=>m.length).join(' / '); return;
        }
        const values=sides.map((s,i)=>s.selects.slice(1).map(x=>matches[i][0][x.value]));
        const [gross,tare,net]=values[0].map(grams), stored=grams(values[1][0]);
        const verdict=(valid,ok)=>!valid?t('비교 불가','Not comparable'):ok?t('일치','Match'):t('차이','Mismatch');
        const safe=v=>typeof v==='string'||typeof v==='number'?String(v):'—';
        el('p',fields[0].slice(1).map((label,i)=>label+': '+safe(values[0][i])).join(' / ')+' kg',result);
        el('p',t('순중량 검산: ','Gross minus tare: ')+verdict([gross,tare,net].every(x=>x!==null),gross!==null&&tare!==null&&gross-tare===net),result);
        el('p',fields[1][1]+': '+safe(values[1][0])+' kg · '+verdict(net!==null&&stored!==null,net===stored),result);
        el('p',fields[1][2]+': '+(safe(values[1][1])||'—'),result);
      };
    }
  });
})();
