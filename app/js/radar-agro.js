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

  document.addEventListener('click', e => {
    const item = e.target.closest && e.target.closest('[data-target="view-radar-agro"]');
    if (item) setTimeout(init, 60);
  });
})();
