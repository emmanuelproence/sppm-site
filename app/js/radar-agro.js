// Radar Agro — módulo isolado de sensoriamento remoto e irrigação.
// Não altera nenhuma função do SPPM: só inicializa quando a aba é aberta.
(function () {
  const AREAS = {
    jaguaruana: { nome: 'Jaguaruana · Perímetro DNOCS', lat: -4.83, lon: -37.78 },
    pentecoste: { nome: 'Pentecoste · Fazenda Vale do Curu (UFC)', lat: -3.79, lon: -39.27 },
    pici: { nome: 'Fortaleza · Campus do Pici (DENA/UFC)', lat: -3.74, lon: -38.57 },
    curu: { nome: 'São Luís do Curu · Vale do Curu', lat: -3.67, lon: -39.24 }
  };
  let started = false, map = null, marker = null, chart = null, lastData = null, lastArea = null;
  const $ = id => document.getElementById(id);
  const fmt = (v, d = 1) => (v == null || isNaN(v)) ? '—' : Number(v).toFixed(d).replace('.', ',');

  function sprayClass(t, rh, wind) {
    if (wind > 15 || t > 32 || rh < 45) return ['Evitar pulverizar', 'ra-bad'];
    if (wind > 10 || t > 30 || rh < 55) return ['Pulverizar com cautela', 'ra-warn'];
    return ['Janela favorável', 'ra-ok'];
  }

  async function load(key) {
    const a = AREAS[key]; lastArea = a;
    $('ra-status').textContent = 'Buscando dados reais de ' + a.nome + '…';
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + a.lat + '&longitude=' + a.lon +
      '&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_gusts_10m,surface_pressure' +
      '&hourly=precipitation,precipitation_probability,et0_fao_evapotranspiration,soil_temperature_6cm,soil_moisture_3_to_9cm' +
      '&daily=precipitation_sum,et0_fao_evapotranspiration_sum&forecast_days=7&timezone=America%2FFortaleza';
    try {
      const r = await fetch(url); if (!r.ok) throw new Error(r.status);
      const d = await r.json(); lastData = d;
      const c = d.current, h = d.hourly, day = d.daily;
      const nowIdx = Math.max(0, h.time.findIndex(t => t >= c.time));
      const soil = h.soil_moisture_3_to_9cm[nowIdx];
      const soilTemp = h.soil_temperature_6cm[nowIdx];
      const etoHoje = day.et0_fao_evapotranspiration_sum[0];
      const chuvaHoje = day.precipitation_sum[0];
      const lamina = Math.max(0, etoHoje - chuvaHoje);
      // Tensiômetro do protótipo: estimado a partir da umidade do solo (modelo, não sensor instalado)
      const tensao = soil == null ? null : Math.max(5, Math.min(90, 95 - soil * 260));
      const [sprayTxt, sprayCls] = sprayClass(c.temperature_2m, c.relative_humidity_2m, c.wind_speed_10m);

      $('ra-temp').textContent = fmt(c.temperature_2m) + ' °C';
      $('ra-temp-sub').textContent = 'Umidade do ar ' + fmt(c.relative_humidity_2m, 0) + '% · pressão ' + fmt(c.surface_pressure, 0) + ' hPa';
      $('ra-eto').textContent = fmt(etoHoje, 2) + ' mm';
      $('ra-eto-sub').textContent = 'Chuva prevista hoje: ' + fmt(chuvaHoje) + ' mm';
      $('ra-lamina').textContent = fmt(lamina, 2) + ' mm';
      $('ra-lamina-sub').textContent = lamina > 0 ? 'Repor a diferença ETo − chuva' : 'Chuva cobre a demanda de hoje';
      $('ra-soil').textContent = soil == null ? '—' : fmt(soil * 100, 0) + '%';
      $('ra-soil-sub').textContent = 'Solo a 6 cm: ' + fmt(soilTemp) + ' °C';
      $('ra-tensao').textContent = tensao == null ? '—' : fmt(tensao, 0) + ' kPa';
      $('ra-tensao-sub').textContent = tensao > 60 ? 'Solo seco — irrigar' : tensao > 35 ? 'Atenção à umidade' : 'Umidade confortável';
      $('ra-spray').innerHTML = '<span class="ra-badge ' + sprayCls + '">' + sprayTxt + '</span>';
      $('ra-spray-sub').textContent = 'Vento ' + fmt(c.wind_speed_10m, 0) + ' km/h · rajadas ' + fmt(c.wind_gusts_10m, 0) + ' km/h';
      const light=$('ra-light'), stxt=$('ra-semaforo-txt');
      if (light && stxt) { const cls = tensao>60?'bad':(lamina>1?'':'ok'); light.className='ra-light '+cls;
        stxt.textContent = tensao>60 ? 'Irrigar — solo seco ('+fmt(tensao,0)+' kPa)' : lamina>1 ? 'Janela ideal — repor '+fmt(lamina,1)+' mm hoje' : 'Aguardar — umidade confortável'; }
      $('ra-status').textContent = 'Clima e solo: Open-Meteo em tempo real · Tensão do solo: modelo do protótipo (tensiômetro digital ainda não instalado)';

      if (map) { map.setView([a.lat, a.lon], 12); if (marker) marker.setLatLng([a.lat, a.lon]).bindPopup(a.nome); }
      drawChart(d, nowIdx);
    } catch (e) {
      $('ra-status').textContent = 'Não consegui buscar os dados agora. Tente atualizar em instantes.';
    }
  }

  function drawChart(d, start) {
    const ctx = $('ra-chart'); if (!ctx || typeof Chart === 'undefined') return;
    const labels = [], chuva = [], eto = [];
    for (let i = start; i < Math.min(start + 48, d.hourly.time.length); i += 3) {
      labels.push(d.hourly.time[i].slice(11, 16));
      chuva.push(d.hourly.precipitation[i] || 0);
      eto.push(d.hourly.et0_fao_evapotranspiration[i] || 0);
    }
    if (chart) chart.destroy();
    chart = new Chart(ctx, { type: 'bar', data: { labels, datasets: [
      { label: 'Chuva (mm)', data: chuva, backgroundColor: 'rgba(56,189,248,.7)' },
      { label: 'ETo (mm/h)', data: eto, type: 'line', borderColor: '#4ade80', backgroundColor: '#4ade80', tension: .35 }
    ] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: '#cbd5e1' } } },
      scales: { x: { ticks: { color: '#94a3b8' } }, y: { ticks: { color: '#94a3b8' } } } } });
  }

  function exportCsv() {
    if (!lastData) return;
    const h = lastData.hourly;
    let csv = 'data_hora;chuva_mm;prob_chuva_pct;eto_mm;temp_solo_6cm;umidade_solo_m3m3\n';
    h.time.forEach((t, i) => { csv += [t, h.precipitation[i], h.precipitation_probability[i], h.et0_fao_evapotranspiration[i], h.soil_temperature_6cm[i], h.soil_moisture_3_to_9cm[i]].join(';') + '\n'; });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'radar-agro-' + lastArea.nome.split(' ')[0].toLowerCase() + '.csv'; a.click();
    URL.revokeObjectURL(a.href);
  }

  function init() {
    if (started) return; started = true;
    if (typeof L !== 'undefined') {
      map = L.map('ra-map').setView([AREAS.jaguaruana.lat, AREAS.jaguaruana.lon], 12);
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { attribution: 'Imagens © Esri' }).addTo(map);
      marker = L.marker([AREAS.jaguaruana.lat, AREAS.jaguaruana.lon]).addTo(map).bindPopup(AREAS.jaguaruana.nome);
      setTimeout(() => map.invalidateSize(), 300);
    }
    $('ra-area').addEventListener('change', e => load(e.target.value));
    $('ra-refresh').addEventListener('click', () => load($('ra-area').value));
    $('ra-csv').addEventListener('click', exportCsv);
    load('jaguaruana');
  }


  const FRENTES = ['Ingestão e telemetria','Metrologia e validação','Decisão agrometeorológica','UX e impacto social','Artigos e governança'];
  const ITENS = [
   'Broker MQTT multi-tenant, autenticação por dispositivo e tópicos versionados ufc/dena/{estacao}/{sensor}/v1',
   'Buffer offline RTC + microSD com fila de sincronização e marcação de dados recuperados',
   'Detecção de drift do RTC comparando timestamp do nó com NTP/servidor',
   'Quarentena Bronze/Prata/Ouro sem sobrescrever a leitura bruta',
   'QC de sanidade física: spikes, cavitação do tensiômetro e pulsos fantasmas',
   'Saúde do hardware: RSSI/SNR, bateria, temperatura da caixa, falhas I²C/ADC e uptime',
   'Janelas de amostragem remotas (10 min padrão, alta frequência em eventos)',
   'Intervenções de campo georreferenciadas (funil, cápsula, manutenção DNOCS)',
   'Simulador de falhas e replay de séries históricas',
   'Versões de firmware e calibração por estação, com curva vigente por data',
   'API REST + WebSocket documentada (OpenAPI) para PPGEA e instituições',
   'Repositório de curvas de calibração com IC 95%, bias e validade',
   'Módulo pareado vs. referência DENA: R², RMSE, MAE, Willmott e confiança',
   'Intensidade de chuva da báscula vs. bureta (2–100 mm/h) e correção de sub-medição',
   'Diagnóstico do tensiômetro: perda de coluna, resposta lenta e curva de Richards',
   'Incerteza propagada exibida junto ao valor na interface',
   'Comparador multi-campanha (invernosa vs. seca) com ANOVA',
   'Deriva sazonal e biofouling de sensores de baixo custo',
   'Rastreabilidade: lote 3D PLA/PETG, área do funil e unidade física',
   'Auditoria de reprodutibilidade em cada exportação',
   'Certificado de calibração PDF/JSON por estação',
   'Modo Benchmark de Artigo com tabelas estatísticas prontas',
   'ETo automatizada com transparência do que foi medido vs. estimado',
   'Balanço hídrico por talhão: kPa, chuva efetiva e turno de rega',
   'Recomendação de lâmina e momento em linguagem operacional',
   'Semáforo de pulverização: vento, temperatura, umidade e evaporação',
   'Estresse térmico e janelas de semeadura/colheita do semiárido',
   'Simulador de economia hídrica vs. turno fixo (meta ≥20%)',
   'Camada geoespacial de perímetros, estações e microbacias',
   'Previsão curta ancorada em dados locais + boletins oficiais',
   'Diário agronômico do produtor (fenologia, pragas, salinidade, foto/áudio)',
   'Notificações WhatsApp/SMS/push/e-mail com anti-spam e severidade',
   'Semáforo de 3 Segundos para decisão rápida no celular',
   'Design de alto contraste para sol forte e alvos de toque grandes',
   'PWA instalável com último snapshot offline',
   'Glossário visual de kPa, mm/h, ETo e Willmott',
   'Hub Open Hardware: CAD/STL, BOM, esquemáticos e guia de replicação',
   'Calculadora de custo-benefício vs. estações de R$ 15–80 mil',
   'Trilha de formação STEM e equidade de gênero com microcertificados',
   'Portal de co-criação com associações e escolas técnicas',
   'Modo apresentação/banca com narrativa guiada',
   'Acessibilidade WCAG, leitor de tela, teclado e terminologia local',
   'Feedback de usabilidade: tempo até a decisão e adoção',
   'Painel executivo de ODS e extensão',
   'Exportador de gráficos vetoriais SVG/PDF para publicação',
   'Pacotes FAIR prontos para DOI/Zenodo com metadados',
   'Notebooks Python/R reprodutíveis vinculados ao recorte exibido',
   'Anomalias como casos de estudo para notas técnicas',
   'Linha do tempo de pesquisa ligada ao SIGAA/PIBIC',
   'Autoria e contribuições CRediT',
   'RBAC granular: público, produtor, bolsista, DNOCS, docente, admin',
   'Audit log, backup com retenção e teste de restauração',
   'Custo de nuvem por estação (ingestão, storage, compute)',
   'Página pública de impacto e transparência',
   'Dossiê automático de prestação de contas e premiação'];
  const PRONTO = new Set([13,22,23,25,26,33,36,38]);
  const PROXIMO = new Set([1,5,9,14,15,24,28,29,34,37,41]);
  function renderItems(filtro) {
    const box = $('ra-items'); if (!box) return;
    box.innerHTML = ITENS.map((t,i)=>{
      const frente = FRENTES[Math.floor(i/11)];
      if (filtro && frente !== filtro) return '';
      const st = PRONTO.has(i+1) ? ['protótipo rodando','ra-ok'] : PROXIMO.has(i+1) ? ['próxima etapa','ra-warn'] : ['backend/infraestrutura','ra-bad'];
      return '<div class="panel ra-item"><b>'+(i+1)+'. '+frente+'</b><br>'+t+'<br><span class="ra-badge '+st[1]+'">'+st[0]+'</span></div>';
    }).join('');
  }
  function initTools() {
    const f = $('ra-filters');
    if (f && !f.children.length) {
      ['Todas',...FRENTES].forEach((nome,i)=>{
        const b=document.createElement('button'); b.className='btn btn-outline'; b.type='button'; b.textContent=nome;
        b.onclick=()=>renderItems(i===0?null:nome); f.appendChild(b);
      });
      renderItems(null);
    }
    const cal=$('ra-cal-btn');
    if (cal && !cal.dataset.on) { cal.dataset.on=1; cal.onclick=()=>{
      const pares=$('ra-cal').value.trim().split(/\n+/).map(l=>l.split(/[;,\t ]+/).map(Number)).filter(p=>p.length>=2&&isFinite(p[0])&&isFinite(p[1]));
      if (pares.length<3){$('ra-cal-out').textContent='Cole pelo menos 3 pares.';return;}
      const n=pares.length, mo=pares.reduce((a,p)=>a+p[0],0)/n, mp=pares.reduce((a,p)=>a+p[1],0)/n;
      let sxy=0,sxx=0,syy=0,se=0,ae=0,num=0,den=0;
      pares.forEach(([o,p])=>{sxy+=(o-mo)*(p-mp);sxx+=(o-mo)**2;syy+=(p-mp)**2;se+=(p-o)**2;ae+=Math.abs(p-o);num+=(p-o)**2;den+=(Math.abs(p-mo)+Math.abs(o-mo))**2;});
      const r=sxy/Math.sqrt(sxx*syy), d=1-num/den;
      $('ra-cal-out').innerHTML='R² = <b>'+fmt(r*r,4)+'</b> · RMSE = <b>'+fmt(Math.sqrt(se/n),3)+'</b> · MAE = <b>'+fmt(ae/n,3)+'</b><br>Willmott d = <b>'+fmt(d,4)+'</b> · confiança c = r×d = <b>'+fmt(r*d,4)+'</b> · bias = <b>'+fmt(mp-mo,3)+'</b>';
    }; }
    const cu=$('ra-custo-btn');
    if (cu && !cu.dataset.on) { cu.dataset.on=1; cu.onclick=()=>{
      const q=Math.max(1,+$('ra-qtd').value||1), c=Math.max(0,+$('ra-custo').value||0);
      const nosso=q*c, min=q*15000, max=q*80000, brl=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0});
      $('ra-custo-out').innerHTML=q+' estação(ões): nosso sistema <b>'+brl(nosso)+'</b> vs. comercial <b>'+brl(min)+'–'+brl(max)+'</b>.<br>Economia estimada: <b>'+brl(min-nosso)+' a '+brl(max-nosso)+'</b>.';
    }; }
    const mq=$('ra-mqtt-btn');
    if (mq && !mq.dataset.on) { mq.dataset.on=1; mq.onclick=()=>{
      const e=($('ra-est').value||'estacao').trim(), sn=($('ra-sen').value||'sensor').trim();
      $('ra-mqtt-out').innerHTML='Telemetria: <b>ufc/dena/'+e+'/'+sn+'/v1</b><br>Comandos: <b>ufc/dena/'+e+'/cmd/v1</b> · OTA: <b>ufc/dena/'+e+'/ota/v1</b><br>Saúde: <b>ufc/dena/'+e+'/health/v1</b>';
    }; }
  }

  document.addEventListener('click', e => {
    const item = e.target.closest && e.target.closest('[data-target="view-radar-agro"]');
    if (item) setTimeout(()=>{init();initTools();}, 60);
  });
})();
