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
  res.status(503).send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>'+name[+en]+'</title><main><h1>'+name[+en]+'</h1><p>'+
    (en?'Production storage and reviewer access have not been connected. No data was saved.':'운영 저장소와 사업장별 검토 권한이 연결되지 않았습니다. 저장된 자료는 없습니다.')+
    '</p><a href="/dashboard/?lang='+(en?'en':'ko')+'#biomass">'+(en?'Back to biomass dashboard':'바이오매스 대시보드로 돌아가기')+'</a></main>');
};
