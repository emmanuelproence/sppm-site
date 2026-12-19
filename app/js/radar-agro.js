// Radar Agro — plataforma do projeto de extensão UFC/DENA + DNOCS.
// Estações de baixo custo (ESP32), pluviômetro de báscula e tensiômetro digital.
// Séries de sensores são SIMULAÇÃO realista até o hardware ser instalado;
// clima de apoio é real (Open-Meteo). Módulo isolado do SPPM.
(function () {
  const ESTACOES = [
    { id: 'jaguaruana-01', nome: 'Jaguaruana · DNOCS', lat: -4.83, lon: -37.78, cultura: 'Feijão-caupi', solo: 'Neossolo Flúvico', fw: 'v0.9.2', cal: 'CAL-2026-014' },
    { id: 'curu-01', nome: 'Pentecoste · Vale do Curu', lat: -3.79, lon: -39.27, cultura: 'Milho', solo: 'Argissolo Vermelho-Amarelo', fw: 'v0.9.2', cal: 'CAL-2026-015' },
    { id: 'pici-01', nome: 'Pici · DENA/UFC (referência)', lat: -3.74, lon: -38.57, cultura: 'Área experimental', solo: 'Argissolo', fw: 'v1.0.0', cal: 'CAL-2026-001' }
  ];
  let atual = ESTACOES[0], chart = null, serie = [], clima = null, iniciado = false;
  const $ = id => document.getElementById(id);
  const fmt = (v, d = 1) => (v == null || isNaN(v)) ? '—' : Number(v).toFixed(d).replace('.', ',');

  function simular(est) {
    let seed = [...est.id].reduce((a, c) => a + c.charCodeAt(0), 0);
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const agora = new Date(); agora.setMinutes(Math.floor(agora.getMinutes() / 10) * 10, 0, 0);
    const pts = []; let tensao = 28 + rnd() * 20;
    for (let i = 143; i >= 0; i--) {
      const t = new Date(agora - i * 600000), h = t.getHours() + t.getMinutes() / 60;
      const chuva = (h > 15 && h < 17.5 && rnd() > 0.55) ? +(rnd() * 2.4).toFixed(2) : 0;
      tensao += (h > 9 && h < 16 ? 0.55 : 0.08) - chuva * 6 + (rnd() - 0.5) * 0.7;
      tensao = Math.max(8, Math.min(85, tensao));
      pts.push({ t, chuva, tensao: +tensao.toFixed(1),
        temp: +(26 + 5 * Math.sin((h - 9) / 24 * 2 * Math.PI) + rnd()).toFixed(1),
        ur: Math.round(78 - 22 * Math.sin((h - 9) / 24 * 2 * Math.PI) + rnd() * 4),
        bateria: +(12.4 - i * 0.001 + (h > 8 && h < 17 ? 0.5 : 0)).toFixed(2),
        rssi: Math.round(-72 - rnd() * 14) });
    }
    return pts;
  }

  function decisao(ult, eto, chuvaPrev) {
    if (ult.tensao >= 60) return ['bad', 'Irrigar agora', 'Solo seco: ' + fmt(ult.tensao, 0) + ' kPa. Repor lâmina de ' + fmt(Math.max(2, eto - chuvaPrev), 1) + ' mm.'];
    if (ult.tensao >= 40) return ['', 'Janela ideal hoje', 'Tensão em ' + fmt(ult.tensao, 0) + ' kPa e ETo de ' + fmt(eto, 1) + ' mm: irrigar ' + fmt(Math.max(0, eto - chuvaPrev), 1) + ' mm no fim da tarde.'];
    return ['ok', 'Aguardar', 'Umidade confortável (' + fmt(ult.tensao, 0) + ' kPa). Sem irrigação hoje; reavaliar amanhã.'];
  }

  function render() {
    const root = $('radar-agro-root'); if (!root) return;
    serie = simular(atual);
    const ult = serie[serie.length - 1];
    const chuva24 = serie.reduce((a, p) => a + p.chuva, 0);
    const eto = clima?.eto ?? 5.2, chuvaPrev = clima?.chuvaPrev ?? 0;
    const [cls, titulo, texto] = decisao(ult, eto, chuvaPrev);
    const sensor = (nome, valor, sub, badge) =>
      '<div class="panel ra-kpi"><span class="ra-kpi-label">' + nome + '</span><strong>' + valor + '</strong><small>' + sub + '</small>' +
      (badge ? '<span class="ra-badge ' + badge[1] + '">' + badge[0] + '</span>' : '') + '</div>';
    root.innerHTML =
      '<div class="ra-head"><div><h2 style="color:var(--text-white);margin:0">Radar Agro</h2>' +
      '<p class="ra-note">Sistema Digital para Gestão de Dados Meteorológicos de Perímetros Irrigados no Ceará — DENA/UFC + DNOCS. Sensores em <b>simulação realista</b> até a instalação do hardware; clima de apoio real via Open-Meteo.</p></div>' +
      '<select id="ra-estacao" class="ra-select">' + ESTACOES.map(e => '<option value="' + e.id + '"' + (e.id === atual.id ? ' selected' : '') + '>' + e.nome + '</option>').join('') + '</select></div>' +
      '<div class="panel ra-semaforo"><div class="ra-light ' + cls + '"></div><div><div class="panel-title">Decisão de irrigação — ' + atual.cultura + '</div>' +
      '<div style="font-size:1.25rem;font-weight:800;color:var(--text-white)">' + titulo + '</div><p class="ra-note">' + texto + '</p></div></div>' +
      '<div class="ra-grid">' +
        sensor('Tensiômetro digital', fmt(ult.tensao, 0) + ' kPa', 'potencial matricial · cápsula cerâmica', ult.tensao >= 60 ? ['seco', 'ra-bad'] : ult.tensao >= 40 ? ['atenção', 'ra-warn'] : ['confortável', 'ra-ok']) +
        sensor('Pluviômetro de báscula', fmt(chuva24, 1) + ' mm', 'acumulado 24h · resolução 0,2 mm', ['operando', 'ra-ok']) +
        sensor('ETo do dia', fmt(eto, 1) + ' mm', 'evapotranspiração de referência (FAO)', null) +
        sensor('Temperatura / UR', fmt(ult.temp, 1) + ' °C · ' + ult.ur + '%', 'sensor abrigado na estação', null) +
        sensor('Bateria / solar', fmt(ult.bateria, 1) + ' V', 'painel + bateria estacionária', ult.bateria > 11.8 ? ['ok', 'ra-ok'] : ['baixa', 'ra-bad']) +
        sensor('Enlace ESP32', ult.rssi + ' dBm', 'Wi-Fi/MQTT · firmware ' + atual.fw, ['online', 'ra-ok']) +
      '</div>' +
      '<div class="panel" style="padding:16px;margin-bottom:16px"><div class="panel-header"><span class="panel-title">Últimas 24h — tensão do solo (kPa) e chuva (mm/10 min)</span>' +
      '<button class="btn btn-outline" id="ra-csv" type="button">Exportar CSV</button></div>' +
      '<div style="height:280px"><canvas id="ra-chart"></canvas></div>' +
      '<p class="ra-note">Amostragem a cada 10 min (144 registros/dia), buffer em microSD com RTC e sincronização MQTT quando houver rede. Solo: ' + atual.solo + ' · calibração vigente ' + atual.cal + '.</p></div>' +
      '<div class="ra-tools">' +
        '<div class="panel ra-tool"><span class="panel-title">Calibração vs. referência DENA</span>' +
        '<p class="ra-note">Pares referência,protótipo (um por linha). R², RMSE, MAE, Willmott (d), confiança (c = r × d) e bias.</p>' +
        '<textarea id="ra-cal" rows="5">10,9.6\n20,19.1\n30,29.4\n40,38.2\n50,49.0</textarea>' +
        '<button class="btn btn-outline" id="ra-cal-btn" type="button">Calcular métricas</button><div class="ra-out" id="ra-cal-out"></div></div>' +
        '<div class="panel ra-tool"><span class="panel-title">Custo-benefício</span>' +
        '<p class="ra-note">Sistema de baixo custo vs. estações comerciais de R$ 15–80 mil.</p>' +
        '<label class="ra-note">Nº de estações<input id="ra-qtd" type="number" value="10" min="1"></label>' +
        '<label class="ra-note">Custo montado/estação (R$)<input id="ra-custo" type="number" value="1800" min="0"></label>' +
        '<button class="btn btn-outline" id="ra-custo-btn" type="button">Comparar</button><div class="ra-out" id="ra-custo-out"></div></div>' +
        '<div class="panel ra-tool"><span class="panel-title">Tópicos MQTT da estação</span>' +
        '<div class="ra-out">Telemetria: <b>ufc/dena/' + atual.id + '/{sensor}/v1</b><br>Comandos: <b>ufc/dena/' + atual.id + '/cmd/v1</b><br>OTA: <b>ufc/dena/' + atual.id + '/ota/v1</b> · Saúde: <b>ufc/dena/' + atual.id + '/health/v1</b></div>' +
        '<p class="ra-note" style="margin-top:8px">Glossário: <b>kPa</b> = força com que o solo segura a água · <b>ETo</b> = água que o clima pede por dia · <b>Willmott</b> = concordância com a referência (0–1).</p></div>' +
      '</div>' +
      '<div class="panel" style="padding:16px"><div class="panel-header"><span class="panel-title">Roteiro do projeto</span></div>' +
      ['1 · Protótipos: pluviômetro de báscula (impressão 3D) e tensiômetro digital (ESP32)',
       '2 · Calibração contra instrumentos de referência do DENA/UFC',
       '3 · Validação em campo: Jaguaruana/DNOCS e Vale do Curu, quadras chuvosa e seca',
       '4 · Plataforma de decisão: ETo, lâmina de irrigação e janela de pulverização',
       '5 · Guia técnico de replicação e meta de −20% no consumo de água'].map(s =>
        '<div class="ra-row"><span>' + s + '</span></div>').join('') + '</div>';
    $('ra-estacao').onchange = e => { atual = ESTACOES.find(x => x.id === e.target.value); clima = null; render(); buscarClima(); };
    $('ra-csv').onclick = exportar;
    ligarFerramentas();
    desenhar();
  }

  function desenhar() {
    const cv = $('ra-chart'); if (!cv || typeof Chart === 'undefined') return;
    if (chart) chart.destroy();
    chart = new Chart(cv, { data: { labels: serie.map(p => p.t.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })),
      datasets: [
        { type: 'line', label: 'Tensão (kPa)', data: serie.map(p => p.tensao), borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,.15)', fill: true, pointRadius: 0, tension: .3, yAxisID: 'y' },
        { type: 'bar', label: 'Chuva (mm/10min)', data: serie.map(p => p.chuva), backgroundColor: 'rgba(36,155,255,.7)', yAxisID: 'y1' }] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        scales: { x: { ticks: { maxTicksLimit: 12, color: '#94a3b8' }, grid: { display: false } },
          y: { title: { display: true, text: 'kPa', color: '#f59e0b' }, ticks: { color: '#94a3b8' } },
          y1: { position: 'right', title: { display: true, text: 'mm', color: '#249bff' }, ticks: { color: '#94a3b8' }, grid: { display: false } } },
        plugins: { legend: { labels: { color: '#cbd5e1' } } } } });
  }

  function exportar() {
    const csv = 'timestamp;chuva_mm;tensao_kpa;temperatura_c;ur_pct;bateria_v;rssi_dbm\n' +
      serie.map(p => [p.t.toISOString(), p.chuva, p.tensao, p.temp, p.ur, p.bateria, p.rssi].join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'radar-agro-' + atual.id + '.csv'; a.click(); URL.revokeObjectURL(a.href);
  }

  function ligarFerramentas() {
    $('ra-cal-btn').onclick = () => {
      const pares = $('ra-cal').value.trim().split(/\n+/).map(l => l.split(/[;,\t ]+/).map(Number)).filter(p => p.length >= 2 && isFinite(p[0]) && isFinite(p[1]));
      if (pares.length < 3) { $('ra-cal-out').textContent = 'Cole pelo menos 3 pares.'; return; }
      const n = pares.length, mo = pares.reduce((a, p) => a + p[0], 0) / n, mp = pares.reduce((a, p) => a + p[1], 0) / n;
      let sxy = 0, sxx = 0, syy = 0, se = 0, ae = 0, den = 0;
      pares.forEach(([o, p]) => { sxy += (o - mo) * (p - mp); sxx += (o - mo) ** 2; syy += (p - mp) ** 2; se += (p - o) ** 2; ae += Math.abs(p - o); den += (Math.abs(p - mo) + Math.abs(o - mo)) ** 2; });
      const r = sxy / Math.sqrt(sxx * syy), d = 1 - se / den;
      $('ra-cal-out').innerHTML = 'R² = <b>' + fmt(r * r, 4) + '</b> · RMSE = <b>' + fmt(Math.sqrt(se / n), 3) + '</b> · MAE = <b>' + fmt(ae / n, 3) + '</b><br>Willmott d = <b>' + fmt(d, 4) + '</b> · c = <b>' + fmt(r * d, 4) + '</b> · bias = <b>' + fmt(mp - mo, 3) + '</b>';
    };
    $('ra-custo-btn').onclick = () => {
      const q = Math.max(1, +$('ra-qtd').value || 1), c = Math.max(0, +$('ra-custo').value || 0);
      const brl = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
      $('ra-custo-out').innerHTML = q + ' estação(ões): nosso <b>' + brl(q * c) + '</b> vs. comercial <b>' + brl(q * 15000) + '–' + brl(q * 80000) + '</b>.<br>Economia: <b>' + brl(q * 15000 - q * c) + ' a ' + brl(q * 80000 - q * c) + '</b>.';
    };
  }

  async function buscarClima() {
    try {
      const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + atual.lat + '&longitude=' + atual.lon +
        '&daily=et0_fao_evapotranspiration,precipitation_sum&timezone=America%2FFortaleza&forecast_days=1';
      const j = await (await fetch(u)).json();
      clima = { eto: j.daily.et0_fao_evapotranspiration[0], chuvaPrev: j.daily.precipitation_sum[0] };
      render();
    } catch (e) { /* mantém ETo de referência */ }
  }

  document.addEventListener('click', e => {
    if (e.target.closest && e.target.closest('[data-target="view-radar-agro"]')) {
      setTimeout(() => { render(); if (!iniciado) { iniciado = true; buscarClima(); } }, 60);
    }
  });
})();
