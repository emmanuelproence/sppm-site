// app/js/ui.js
import { DB, getDB, setDB } from './firebase.js';
import { syncAPI, getScopedStations, getWeather, exportCSV } from './telemetry.js';
import { currentUser } from './auth.js';

// Escape para qualquer texto vindo dos dados antes de usar innerHTML.
function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
let uiInitialized = false;

let mapInstance = null;
let mapInstanceFS = null; 
let charts = {};
let editingStationId = null;

// ====================================================
// SETUP PRINCIPAL DO SISTEMA
// ====================================================
window.setupUI = function() {
    if (uiInitialized) { renderDashboard(); renderTables(); return; }
    uiInitialized = true;
    injectCustomCSS();
    injectLiveClock();
    setupConfigTab(); 
    injectMobileResponsiveness();
    setupNavigation();
    setupModals();
    setupDashboard(); 
    renderTables(); 
    setupSmartFilters(); // ATIVA O MOTOR DE BUSCA NAS TABELAS
};

// ====================================================
// INJEÇÃO DE ESTILOS (DARK/LIGHT MODE & VERDE PADRÃO)
// ====================================================
function injectCustomCSS() {
    if(!document.getElementById('premium-ui-css')) {
        const style = document.createElement('style');
        style.id = 'premium-ui-css';
        style.innerHTML = `
            :root {
                --theme-color: #249bff; 
            }
            @keyframes pulse-red { 0% { box-shadow: 0 0 0 0 rgba(255, 51, 102, 0.7); } 70% { box-shadow: 0 0 0 15px rgba(255, 51, 102, 0); } 100% { box-shadow: 0 0 0 0 rgba(255, 51, 102, 0); } }
            .marker-critical { animation: pulse-red 1.5s infinite; border: 2px solid white; }
            .marker-normal { box-shadow: 0 0 10px var(--theme-color); border: 2px solid white; }
            .marker-alert { box-shadow: 0 0 15px #f59e0b; border: 2px solid white; }
            
            .kpi-card { background: linear-gradient(145deg, rgba(9,15,26,0.9), rgba(2,5,10,0.9)); border-left: 4px solid var(--theme-color); border-radius: 8px; padding: 20px; box-shadow: 0 10px 20px rgba(0,0,0,0.5); display: flex; flex-direction: column; justify-content: center; transition: all 0.3s ease; cursor: pointer; }
            .kpi-card:hover { transform: translateY(-5px); box-shadow: 0 15px 30px rgba(0,0,0,0.7); border-left-color: #fff;}
            .kpi-title { font-size: 0.75rem; color: #64748b; text-transform: uppercase; font-weight: 800; letter-spacing: 1px; margin-bottom: 5px; }
            .kpi-value { font-size: 2rem; font-weight: 900; color: #fff; display: flex; align-items: baseline; gap: 5px;}
            .kpi-value span { font-size: 0.9rem; color: var(--theme-color); font-weight: 500;}

            .hud-overlay { position: absolute; z-index: 5; pointer-events: none; width: 100%; height: 100%; background: linear-gradient(rgba(36,155,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(36,155,255,0.05) 1px, transparent 1px); background-size: 20px 20px; opacity: 0.3;}

            body.light-mode { background-color: #f1f5f9 !important; color: #0f172a !important; }
            body.light-mode .sidebar, body.light-mode .topbar { background-color: #ffffff !important; border-color: #cbd5e1 !important; }
            body.light-mode .panel, body.light-mode .kpi-card, body.light-mode .os-card { background: #ffffff !important; border-color: #cbd5e1 !important; box-shadow: 0 4px 6px rgba(0,0,0,0.05) !important; }
            body.light-mode .kpi-value, body.light-mode h4, body.light-mode .panel-title { color: #0f172a !important; }
            body.light-mode table th, body.light-mode table td { border-color: #cbd5e1 !important; color: #0f172a !important; }
            body.light-mode .nav-item { color: #475569 !important; }
            body.light-mode .nav-item.active { background-color: rgba(36, 155, 255, 0.15) !important; color: #059669 !important; border-color: #059669 !important; }
        `;
        document.head.appendChild(style);
    }
}

function injectLiveClock() {
    const topbarRight = document.querySelector('.topbar > div:last-child') || document.querySelector('.topbar');
    if (topbarRight && !document.getElementById('live-clock')) {
        const clockDiv = document.createElement('div');
        clockDiv.id = 'live-clock';
        clockDiv.style = 'margin-left: auto; font-family: monospace; color: var(--theme-color); font-size: 0.85rem; background: rgba(36,155,255,0.05); padding: 6px 12px; border-radius: 8px; border: 1px solid rgba(36,155,255,0.2); display: flex; align-items: center; gap: 8px; letter-spacing: 1px;';
        topbarRight.appendChild(clockDiv);
        
        setInterval(() => {
            const now = new Date();
            clockDiv.innerHTML = `<span class="dot" style="background: var(--theme-color); animation: blink 1s infinite; width: 6px; height: 6px; margin:0; box-shadow: 0 0 5px var(--theme-color);"></span> <b>${now.toLocaleDateString('pt-BR')}</b> | ${now.toLocaleTimeString('pt-BR')}`;
        }, 1000);
    }
}

function setupConfigTab() {
    const configSection = document.querySelector('.view-section[id*="config"]');
    
    if(configSection && !document.getElementById('theme-toggle-container')) {
        const toggleContainer = document.createElement('div');
        toggleContainer.id = 'theme-toggle-container';
        toggleContainer.className = 'panel';
        toggleContainer.style.marginTop = '20px';
        toggleContainer.innerHTML = `
            <div class="panel-header">
                <h3 class="panel-title"><i class="ph ph-moon"></i> Aparência do Sistema</h3>
            </div>
            <div style="display: flex; align-items: center; justify-content: space-between; padding: 10px 0;">
                <div>
                    <strong style="display: block; margin-bottom: 5px;">Modo de Visualização</strong>
                    <span style="font-size: 0.8rem; color: var(--text-muted);">Alterne entre o Dark Mode (Padrão) e o Light Mode.</span>
                </div>
                <button id="btn-toggle-theme" class="btn btn-outline" style="width: 150px;">
                    <i class="ph ph-sun"></i> Modo Claro
                </button>
            </div>
        `;
        configSection.appendChild(toggleContainer);

        const btnToggle = document.getElementById('btn-toggle-theme');
        btnToggle.addEventListener('click', () => {
            document.body.classList.toggle('light-mode');
            if(document.body.classList.contains('light-mode')) {
                btnToggle.innerHTML = '<i class="ph ph-moon"></i> Modo Escuro';
                btnToggle.classList.replace('btn-outline', 'btn-primary');
            } else {
                btnToggle.innerHTML = '<i class="ph ph-sun"></i> Modo Claro';
                btnToggle.classList.replace('btn-primary', 'btn-outline');
            }
        });
    }
}

// ====================================================
// MOTOR DE FILTROS INTELIGENTE (SMART FILTERS)
// ====================================================
function setupSmartFilters() {
    if (setupSmartFilters.done) return; setupSmartFilters.done = true;
    document.addEventListener('input', (e) => {
        // Se o usuário digitar em qualquer campo de texto na tela...
        if(e.target.tagName === 'INPUT' && (e.target.type === 'text' || e.target.type === 'search')) {
            const section = e.target.closest('.view-section');
            if(section) {
                const table = section.querySelector('table tbody');
                if(table) {
                    const term = e.target.value.toLowerCase();
                    const rows = table.querySelectorAll('tr');
                    rows.forEach(row => {
                        // Esconde a linha da tabela se não tiver a palavra pesquisada
                        row.style.display = row.innerText.toLowerCase().includes(term) ? '' : 'none';
                    });
                }
            }
        }
    });
}

// ====================================================
// 1. MODELO OPERACIONAL + DASHBOARD
// Nível/cancela/bateria/sinal vêm do modelo operacional de simulação local.
// O clima exibido é real (Open-Meteo, telemetry.js) e seu histórico é salvo
// no Firebase; o modelo operacional não é gravado como telemetria real.
// ====================================================
const ALERT_LEVEL_CM = 50;
const BLOCK_LEVEL_CM = 90;
const MAX_LEVEL_CM = 130;
const sim = {
    scenario: 'normal',
    running: true,
    timer: null,
    tick: 0,
    states: new Map(),
    events: [],
    levelHistory: [],
    selectedId: null,
    lastMarkerSignature: ''
};
const SCENARIO_LABELS = { normal: 'Normal', chuva: 'Chuva forte', interdicao: 'Interdição', recuperacao: 'Recuperação' };

function pilotStation(stations) {
    return stations.find(s => /morrinhos|piloto/i.test(String(s.name))) || stations[0] || null;
}
function baseLevel(index) { return 14 + ((index * 7) % 22); }
function ensureSimStates(stations) {
    stations.forEach((st, index) => {
        const key = String(st.id);
        if (!sim.states.has(key)) {
            const level = baseLevel(index);
            sim.states.set(key, {
                level, trend: 0, gate: 'Aberta', gateTicks: 0,
                battery: 76 + ((index * 5) % 20),
                signal: -68 - ((index * 3) % 14),
                status: statusForLevel(level),
                updatedAt: new Date()
            });
        }
    });
    if (stations.length && !stations.some(st => String(st.id) === String(sim.selectedId))) sim.selectedId = String(pilotStation(stations).id);
}
function statusForLevel(level) {
    if (level >= BLOCK_LEVEL_CM) return 'Interditado';
    if (level >= ALERT_LEVEL_CM) return 'Alerta';
    return 'Normal';
}
function simState(st) { return sim.states.get(String(st.id)); }
function formatDateTime(date = new Date()) {
    const pad = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
function addSimEvent(station, status, event, level) {
    const weather = getWeather(station);
    sim.events.unshift({
        id: `sim-${Date.now()}-${sim.events.length}`,
        date: formatDateTime(), station: station.name, status, event,
        level: Math.round(level), precip: weather ? weather.precip : '',
        source: 'Modelo operacional (sessão)'
    });
    if (sim.events.length > 200) sim.events.length = 200;
}
function scenarioTarget(st, index, pilot) {
    const isPilot = pilot && String(st.id) === String(pilot.id);
    const base = baseLevel(index);
    if (sim.scenario === 'chuva') return isPilot ? 72 : Math.min(64, base + 16 + (index % 3) * 4);
    if (sim.scenario === 'interdicao') return isPilot ? 118 : Math.min(78, base + 28 + (index % 4) * 5);
    if (sim.scenario === 'recuperacao') return isPilot ? 26 : base + 4;
    return base;
}
function setScenario(name) {
    if (!SCENARIO_LABELS[name]) return;
    sim.scenario = name;
    sim.running = true;
    document.querySelectorAll('.sim-scenario').forEach(btn => btn.classList.toggle('active', btn.dataset.scenario === name));
    updateSimToggle();
    const stations = getScopedStations();
    ensureSimStates(stations);
    const pilot = pilotStation(stations);
    if (pilot) addSimEvent(pilot, simState(pilot).status, `Cenário de operação iniciado: ${SCENARIO_LABELS[name]}`, simState(pilot).level);
    simTick();
}
function updateSimToggle() {
    const btn = document.getElementById('btn-sim-toggle');
    if (btn) btn.innerHTML = sim.running ? '<i class="ph ph-pause"></i> Pausar cenário' : '<i class="ph ph-play"></i> Retomar cenário';
}
function simTick() {
    const stations = getScopedStations();
    ensureSimStates(stations);
    const pilot = pilotStation(stations);
    sim.tick += 1;
    let statusChanged = false;

    stations.forEach((st, index) => {
        const state = simState(st);
        const isPilot = pilot && String(st.id) === String(pilot.id);
        const target = scenarioTarget(st, index, pilot);
        const maxStep = isPilot ? (sim.scenario === 'recuperacao' ? 7 : 6) : 2;
        const delta = Math.max(-maxStep, Math.min(maxStep, target - state.level));
        state.level = Math.max(0, Math.min(MAX_LEVEL_CM, state.level + delta));
        state.trend = delta;
        state.battery = Math.max(35, Math.min(100, state.battery + (sim.tick % 12 === 0 ? -0.2 : 0.02)));
        state.signal = -68 - ((index * 3 + Math.floor(sim.tick / 4)) % 14);
        state.updatedAt = new Date();

        const newStatus = statusForLevel(state.level);
        if (newStatus !== state.status) {
            const previous = state.status;
            state.status = newStatus;
            statusChanged = true;
            const messages = {
                Alerta: `Nível do modelo atingiu ${Math.round(state.level)} cm — alerta preventivo`,
                Interditado: `Nível do modelo atingiu ${Math.round(state.level)} cm — interdição acionada`,
                Normal: previous === 'Interditado' ? 'Nível do modelo recuou para faixa segura' : 'Nível do modelo voltou ao normal'
            };
            addSimEvent(st, newStatus, messages[newStatus], state.level);
        }

        if (state.level >= BLOCK_LEVEL_CM && state.gate === 'Aberta') {
            state.gate = 'Fechando'; state.gateTicks = 0;
            addSimEvent(st, state.status, 'Cancela fechando (modelo operacional)', state.level);
        } else if (state.gate === 'Fechando') {
            state.gate = 'Fechada';
            addSimEvent(st, state.status, 'Cancela fechada — travessia bloqueada (modelo operacional)', state.level);
        } else if (state.level < 45 && state.gate === 'Fechada') {
            state.gate = 'Abrindo';
            addSimEvent(st, state.status, 'Cancela abrindo após recuo seguro (modelo operacional)', state.level);
        } else if (state.gate === 'Abrindo') {
            state.gate = 'Aberta';
            addSimEvent(st, state.status, 'Cancela aberta — travessia liberada (modelo operacional)', state.level);
        }
    });

    const selected = stations.find(s => String(s.id) === String(sim.selectedId)) || pilot;
    if (selected) {
        sim.levelHistory.push({ time: new Date(), level: Math.round(simState(selected).level), station: selected.name });
        if (sim.levelHistory.length > 40) sim.levelHistory.shift();
    }
    renderDashboard({ fromTick: true, statusChanged });
}
function startSimulation() {
    if (sim.timer) return;
    sim.timer = setInterval(() => { if (sim.running) simTick(); }, 2000);
}

function setupDashboard() {
    const syncBtn = document.getElementById('btn-sync-api');
    if (syncBtn) syncBtn.addEventListener('click', async () => {
        const original = syncBtn.innerHTML;
        syncBtn.disabled = true;
        syncBtn.innerHTML = '<i class="ph ph-arrows-clockwise"></i> Atualizando clima…';
        try { await syncAPI(); } finally { syncBtn.disabled = false; syncBtn.innerHTML = original; }
    });

    ['btn-windy-open', 'btn-windy-climate'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) btn.addEventListener('click', () => window.openWindyRadar());
    });

    document.querySelectorAll('.sim-scenario').forEach(btn => {
        btn.addEventListener('click', () => setScenario(btn.dataset.scenario));
    });
    const toggle = document.getElementById('btn-sim-toggle');
    if (toggle) toggle.addEventListener('click', () => { sim.running = !sim.running; updateSimToggle(); renderSimStatus(getScopedStations()); });

    const exportBtn = document.getElementById('btn-export-csv');
    if (exportBtn) exportBtn.addEventListener('click', () => exportCSV(sim.events));

    ['filtro-data', 'filtro-estacao', 'filtro-status'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', renderLogs);
    });

    window.addEventListener('telemetryUpdated', () => { renderDashboard(); renderTables(); });
    window.addEventListener('weatherUpdated', () => renderDashboard({ fromTick: true }));
    window.addEventListener('cloudDataUpdated', () => { renderDashboard(); renderTables(); if (document.getElementById('view-mapa')?.classList.contains('active')) renderFullscreenMap(); });

    const stations = getScopedStations();
    ensureSimStates(stations);
    const pilot = pilotStation(stations);
    if (pilot && !sim.events.length) addSimEvent(pilot, simState(pilot).status, 'Operação iniciada — cenário Normal', simState(pilot).level);
    renderDashboard();
    startSimulation();
}

function combinedLogs(stations) {
    const names = new Set(stations.map(s => s.name));
    const stored = getDB(DB.LOGS).filter(l => l && names.has(l.station)).map(l => ({
        date: l.date || '', station: l.station, status: l.status || 'Normal',
        event: l.event || 'Registro armazenado', level: l.level, precip: l.precip,
        source: l.source || 'Registro armazenado'
    }));
    return [...sim.events.filter(l => names.has(l.station)), ...stored];
}
function statusCounts(stations) {
    let op = 0, al = 0, inT = 0;
    stations.forEach(st => {
        const status = simState(st)?.status || 'Normal';
        if (status === 'Alerta') al++; else if (status === 'Interditado') inT++; else op++;
    });
    return { op, al, inT };
}
function navigateTo(targetId) {
    document.querySelector(`.nav-item[data-target="${targetId}"]`)?.click();
}
window.sppmNavigate = navigateTo;

function renderSimStatus(stations) {
    const el = document.getElementById('sim-status');
    if (!el) return;
    const pilot = pilotStation(stations);
    const pilotText = pilot ? ` · Estação piloto: <strong>${esc(pilot.name)}</strong> — ${Math.round(simState(pilot).level)} cm, cancela ${esc(simState(pilot).gate.toLowerCase())}` : '';
    el.innerHTML = `${sim.running ? '▶ Cenário operacional ativo' : '⏸ Cenário pausado'} · Cenário: <strong>${esc(SCENARIO_LABELS[sim.scenario])}</strong>${pilotText} · Clima real atualizado a cada 10 min.`;
}

function renderDashboard(options = {}) {
    const stations = getScopedStations();
    ensureSimStates(stations);
    const { op, al, inT } = statusCounts(stations);
    const maxLevel = stations.length ? Math.max(...stations.map(st => simState(st).level)) : 0;
    const logs = combinedLogs(stations);

    const resumoGrid = document.querySelector('.resumo-grid');
    if (resumoGrid) {
        resumoGrid.innerHTML = `
            <button type="button" class="kpi-card" style="border-left-color: var(--theme-color);text-align:left" onclick="window.sppmNavigate('view-mapa')">
                <span class="kpi-title">Passagens seguras</span>
                <span class="kpi-value">${op} <span>/ ${stations.length}</span></span>
            </button>
            <button type="button" class="kpi-card" style="border-left-color: #ff3366;text-align:left" onclick="window.sppmNavigate('view-alertas')">
                <span class="kpi-title">Interditadas agora</span>
                <span class="kpi-value">${inT} <span>locais</span></span>
            </button>
            <button type="button" class="kpi-card" style="border-left-color: #0ea5e9;text-align:left" onclick="window.sppmNavigate('view-alertas')">
                <span class="kpi-title">Maior nível do modelo</span>
                <span class="kpi-value">${Math.round(maxLevel)} <span>cm</span></span>
            </button>
            <button type="button" class="kpi-card" style="border-left-color: #f59e0b;text-align:left" onclick="window.sppmNavigate('view-alertas')">
                <span class="kpi-title">Em alerta preventivo</span>
                <span class="kpi-value">${al} <span>locais</span></span>
            </button>`;
    }

    renderSidebarStatus(stations, op, al, inT);
    renderStationCards(stations);
    renderClimatePanel(stations);
    renderOpsTicker(stations, op, al, inT);
    renderRecentLogs(logs);
    renderSimStatus(stations);
    if (!options.fromTick) { populateLogStationFilter(stations); renderLogs(); }
    else if (options.statusChanged) renderLogs();

    const signature = stations.map(st => `${st.id}:${simState(st).status}:${simState(st).gate}:${getWeather(st)?.updatedAt?.getTime?.() || ''}`).join('|');
    if (!options.fromTick || signature !== sim.lastMarkerSignature) {
        sim.lastMarkerSignature = signature;
        renderMap(stations);
        if (document.getElementById('view-mapa')?.classList.contains('active')) renderFullscreenMap();
    }
    renderCharts(stations, logs, op, al, inT);
}

function renderSidebarStatus(stations, op, al, inT) {
    const setText = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
    setText('sb-op', op); setText('sb-al', al); setText('sb-in', inT);
    setText('perc-op', stations.length ? `${Math.round((op / stations.length) * 100)}%` : '0%');
    const badge = document.getElementById('badge-alertas');
    if (badge) { badge.textContent = al + inT; badge.style.display = (al + inT) ? '' : 'none'; }
    const ctx = document.getElementById('sidebarChart');
    if (ctx && window.Chart) {
        const data = [op, al, inT];
        if (charts.sidebar) { charts.sidebar.data.datasets[0].data = data; charts.sidebar.update('none'); }
        else charts.sidebar = new Chart(ctx, { type: 'doughnut', data: { labels: ['Seguro', 'Alerta', 'Interditado'], datasets: [{ data, backgroundColor: ['#22c55e', '#f59e0b', '#ff3366'], borderWidth: 2, borderColor: '#02050a' }] }, options: { responsive: true, maintainAspectRatio: false, cutout: '72%', plugins: { legend: { display: false } } } });
    }
}

function trendLabel(trend) {
    if (trend > 0.4) return '↑ subindo';
    if (trend < -0.4) return '↓ baixando';
    return '→ estável';
}
function renderStationCards(stations) {
    const container = document.getElementById('station-cards');
    if (!container) return;
    if (!stations.length) {
        container.innerHTML = '<div class="empty-state">Nenhuma estação autorizada para este perfil.</div>';
        const detail = document.getElementById('station-detail');
        if (detail) detail.textContent = 'Verifique as permissões de estações deste usuário.';
        return;
    }
    // Atualização leve a cada tick: preserva foco/scroll quando os cards já existem.
    const existing = container.querySelectorAll('.station-card');
    if (existing.length === stations.length && existing.length) {
        stations.forEach(st => {
            const card = container.querySelector(`[data-station-card="${CSS.escape(String(st.id))}"]`);
            if (!card) return;
            const state = simState(st); const weather = getWeather(st);
            card.className = `station-card status-${state.status.toLowerCase()}${String(st.id) === String(sim.selectedId) ? ' selected' : ''}`;
            const set = (field, value) => { const el = card.querySelector(`[data-field="${field}"]`); if (el) el.textContent = value; };
            set('status', state.status); set('level', Math.round(state.level)); set('trend', trendLabel(state.trend));
            set('gate', state.gate); set('battery', `${Math.round(state.battery)}%`);
            set('signal', `${state.signal} dBm`);
            set('temp', weather?.temp != null ? `${weather.temp.toFixed(0)}°C` : '—');
            set('windmini', weather?.wind != null ? `${weather.wind.toFixed(0)} km/h ${weather.windCardinal || ''}` : '—');
            set('rain24', weather ? `${Number(weather.rain24h || 0).toFixed(1)} mm` : '—');
            set('updated', state.updatedAt.toLocaleTimeString('pt-BR'));
            const pill = card.querySelector('.status-pill');
            if (pill) pill.className = `status-pill ${state.status.toLowerCase()}`;
            const fill = card.querySelector('.level-fill');
            if (fill) fill.style.width = `${Math.min(100, (state.level / MAX_LEVEL_CM) * 100)}%`;
        });
    } else {
        container.innerHTML = stations.map(st => {
            const state = simState(st); const weather = getWeather(st);
            return `<button type="button" class="station-card status-${state.status.toLowerCase()}${String(st.id) === String(sim.selectedId) ? ' selected' : ''}" data-station-card="${esc(st.id)}" onclick="window.selectStation('${esc(String(st.id).replace(/'/g, "\\'"))}')">
                <span class="station-card-head"><span><span class="station-name">${esc(st.name)}</span><span class="station-region" style="display:block">${esc(st.region || 'Região não informada')}</span></span><span class="status-pill ${state.status.toLowerCase()}" data-field="status">${esc(state.status)}</span></span>
                <span class="level-row"><span class="level-value" data-field="level">${Math.round(state.level)}</span><span class="level-unit">cm · modelo</span><span class="trend" data-field="trend">${trendLabel(state.trend)}</span></span>
                <span class="level-meter" style="display:block"><span class="level-fill" style="display:block;width:${Math.min(100, (state.level / MAX_LEVEL_CM) * 100)}%"></span></span>
                <span class="level-scale"><span>0</span><span>alerta ${ALERT_LEVEL_CM} cm</span><span>bloqueio ${BLOCK_LEVEL_CM} cm</span></span>
                <span class="station-meta">
                    <span>Cancela<br><strong data-field="gate">${esc(state.gate)}</strong></span>
                    <span>Bateria<br><strong data-field="battery">${Math.round(state.battery)}%</strong></span>
                    <span>Sinal<br><strong data-field="signal">${state.signal} dBm</strong></span>
                    <span>Clima real<br><strong data-field="temp">${weather?.temp != null ? `${weather.temp.toFixed(0)}°C` : '—'}</strong></span>
                    <span>Vento<br><strong data-field="windmini">${weather?.wind != null ? `${weather.wind.toFixed(0)} km/h ${esc(weather.windCardinal || '')}` : '—'}</strong></span>
                    <span>Chuva prev. 24h<br><strong data-field="rain24">${weather ? `${Number(weather.rain24h || 0).toFixed(1)} mm` : '—'}</strong></span>
                    <span>Atualizado<br><strong data-field="updated">${state.updatedAt.toLocaleTimeString('pt-BR')}</strong></span>
                </span>
            </button>`;
        }).join('');
    }
    renderStationDetail(stations);
}
window.selectStation = function(id) {
    sim.selectedId = String(id);
    sim.levelHistory = [];
    climateSignature = '';
    renderDashboard();
    const st = getScopedStations().find(s => String(s.id) === String(id));
    if (st && window.mapInstance && Number.isFinite(Number(st.lat))) {
        window.mapInstance.flyTo([Number(st.lat), Number(st.lon)], Math.max(window.mapInstance.getZoom(), 8), { duration: 0.8 });
    }
};
function renderStationDetail(stations) {
    const detail = document.getElementById('station-detail');
    if (!detail) return;
    const st = stations.find(s => String(s.id) === String(sim.selectedId)) || pilotStation(stations);
    if (!st) { detail.textContent = ''; return; }
    const state = simState(st); const weather = getWeather(st);
    const action = state.status === 'Interditado'
        ? 'Travessia bloqueada pelo modelo operacional; aguardar recuo abaixo da faixa segura para reabertura.'
        : state.status === 'Alerta'
            ? 'Equipe deve acompanhar a subida; o bloqueio automático ocorrerá ao atingir o limiar de interdição.'
            : 'Travessia liberada, com monitoramento contínuo das condições do ponto.';
    const risk = operationalRisk(weather, state.level);
    detail.innerHTML = `<strong>${esc(st.name)}</strong> — ${esc(state.status)} · nível do modelo de <strong>${Math.round(state.level)} cm</strong> (${trendLabel(state.trend)}), cancela <strong>${esc(state.gate.toLowerCase())}</strong>, bateria ${Math.round(state.battery)}%, sinal ${state.signal} dBm${weather ? ` · clima real: ${esc(weather.condition || '')}, ${weather.temp?.toFixed(0) ?? '—'}°C, chuva ${Number(weather.precip).toFixed(1)} mm, vento ${weather.wind?.toFixed(0) ?? '—'} km/h ${esc(weather.windCardinal || '')}` : ''} · índice de risco calculado <strong>${risk.score}/100 (${esc(risk.label)})</strong>. ${esc(action)} <span class="detail-actions"><button type="button" class="btn btn-outline" onclick="window.openWindyRadar()"><i class="ph ph-radar"></i> Radar Windy</button><button type="button" class="btn btn-outline" onclick="window.openAICamera('${esc(String(st.id).replace(/'/g, "\\'"))}')">Câmera ilustrativa</button></span>`;
}


// ====================================================
// CENTRO CLIMÁTICO (clima real Open-Meteo) + ÍNDICE DE RISCO
// ====================================================
const fmt1 = v => (v === null || v === undefined || !Number.isFinite(Number(v)) ? '—' : Number(v).toFixed(1));
const fmt0 = v => (v === null || v === undefined || !Number.isFinite(Number(v)) ? '—' : Math.round(Number(v)));

// Índice transparente 0–100: chuva prevista 24h (35) + probabilidade (15)
// + rajadas previstas (20) + nível do modelo operacional (30).
// É um índice calculado para decisão, não uma medição de campo.
function operationalRisk(weather, levelCm) {
    const rain = Math.min(35, ((weather?.rain24h || 0) / 50) * 35);
    const prob = Math.min(15, ((weather?.probMax || 0) / 100) * 15);
    const gust = Math.min(20, ((weather?.gustMax || weather?.gust || 0) / 80) * 20);
    const level = Math.min(30, ((levelCm || 0) / BLOCK_LEVEL_CM) * 30);
    const score = Math.round(rain + prob + gust + level);
    const label = score >= 75 ? 'Crítico' : score >= 50 ? 'Alto' : score >= 25 ? 'Moderado' : 'Baixo';
    return { score, label };
}

let climateSignature = '';
function renderClimatePanel(stations) {
    const content = document.getElementById('climate-content');
    if (!content) return;
    const st = stations.find(s => String(s.id) === String(sim.selectedId)) || pilotStation(stations);
    const title = document.getElementById('climate-station');
    if (title) title.textContent = st ? st.name : 'ponto monitorado';
    if (!st) { content.innerHTML = '<div class="empty-state">Nenhum ponto monitorado no seu escopo.</div>'; return; }
    const state = simState(st);
    const w = getWeather(st);
    const risk = operationalRisk(w, state.level);
    const signature = [st.id, w?.updatedAt?.getTime?.() || 'sem-clima', w?.saveState || '',
        Math.round(state.level / 5), risk.score].join(':');
    if (signature === climateSignature) return;
    climateSignature = signature;

    if (!w) {
        content.innerHTML = `<div class="empty-state">Buscando clima real de <strong>${esc(st.name)}</strong>… Se demorar, use “Atualizar clima”.</div>`;
        return;
    }
    const hourly = (w.hourly || []).slice(0, 12);
    const maxPrecip = Math.max(1, ...hourly.map(h => h.precip || 0));
    const bars = hourly.map(h => `
        <div class="hour-bar" title="${esc(h.label)} · chuva ${fmt1(h.precip)} mm · probabilidade ${fmt0(h.prob)}% · ${fmt0(h.temp)}°C · rajadas ${fmt0(h.gust)} km/h">
            <span class="hour-prob">${h.prob != null ? `${Math.round(h.prob)}%` : ''}</span>
            <span class="hour-fill" style="height:${Math.max(4, ((h.precip || 0) / maxPrecip) * 100)}%"></span>
            <span class="hour-label">${esc(h.label)}</span>
            <span class="hour-temp">${fmt0(h.temp)}°</span>
        </div>`).join('');
    const savedText = w.saveState === 'salvo' && w.savedAt
        ? `Histórico climático salvo às ${w.savedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · janela de 15 min`
        : w.saveState === 'falha ao salvar'
            ? 'Clima atualizado; histórico aguardando nova tentativa de salvamento'
            : 'Clima atualizado; histórico sendo registrado';
    const updatedText = w.updatedAt ? w.updatedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—';

    content.innerHTML = `
    <div class="climate-grid">
        <div class="climate-now">
            <i class="ph ${esc(w.icon || 'ph-cloud-sun')} climate-icon" aria-hidden="true"></i>
            <div>
                <div class="climate-temp">${fmt0(w.temp)}°C</div>
                <div class="climate-condition">${esc(w.condition || 'Condição variável')}</div>
                <div class="climate-feels">Sensação ${fmt0(w.feels)}°C · atualizado às ${updatedText}</div>
            </div>
            <div class="risk-box risk-${risk.score >= 75 ? 'critico' : risk.score >= 50 ? 'alto' : risk.score >= 25 ? 'moderado' : 'baixo'}">
                <span class="risk-score">${risk.score}</span>
                <span class="risk-label">Índice de risco<br><strong>${esc(risk.label)}</strong></span>
                <span class="risk-meter"><span style="width:${risk.score}%"></span></span>
            </div>
        </div>
        <div class="climate-metrics">
            <div class="climate-metric"><i class="ph ph-drop"></i><span>Umidade<strong>${fmt0(w.hum)}%</strong></span></div>
            <div class="climate-metric"><i class="ph ph-wind"></i><span>Vento<strong>${fmt0(w.wind)} km/h ${esc(w.windCardinal || '')}</strong></span></div>
            <div class="climate-metric"><i class="ph ph-tornado"></i><span>Rajadas<strong>${fmt0(w.gust)} km/h</strong></span></div>
            <div class="climate-metric"><i class="ph ph-gauge"></i><span>Pressão<strong>${fmt0(w.pressure)} hPa</strong></span></div>
            <div class="climate-metric"><i class="ph ph-cloud"></i><span>Nuvens<strong>${fmt0(w.cloud)}%</strong></span></div>
            <div class="climate-metric"><i class="ph ph-cloud-rain"></i><span>Chuva agora<strong>${fmt1(w.precip)} mm</strong></span></div>
            <div class="climate-metric highlight"><i class="ph ph-cloud-rain"></i><span>Prevista 6h / 24h<strong>${fmt1(w.rain6h)} / ${fmt1(w.rain24h)} mm</strong></span></div>
            <div class="climate-metric highlight"><i class="ph ph-percent"></i><span>Prob. máx. de chuva<strong>${fmt0(w.probMax)}%</strong></span></div>
        </div>
        <div class="climate-forecast">
            <div class="climate-forecast-head"><span>Próximas 12 horas — chuva prevista e probabilidade</span><span>Rajada máx. prevista ${fmt0(w.gustMax)} km/h</span></div>
            <div class="hour-bars">${bars || '<span class="empty-state">Previsão horária indisponível.</span>'}</div>
        </div>
    </div>
    <p class="source-note">${esc(savedText)} · Clima: Open-Meteo em tempo real · Nível e cancela: modelo operacional de simulação · Índice de risco calculado (chuva prevista + probabilidade + rajadas + nível do modelo), não é medição de campo.</p>`;
}

function renderOpsTicker(stations, op, al, inT) {
    const track = document.getElementById('ops-ticker-track');
    if (!track) return;
    const selected = stations.find(s => String(s.id) === String(sim.selectedId)) || pilotStation(stations);
    const w = selected ? getWeather(selected) : null;
    const items = [
        `Centro de Comando e Monitoramento`,
        `${stations.length} pontos monitorados · ${op} seguros · ${al} em alerta · ${inT} interditados`,
        selected ? `${selected.name}: nível do modelo ${Math.round(simState(selected).level)} cm · cancela ${simState(selected).gate.toLowerCase()}` : '',
        w ? `Clima real: ${w.condition}, ${fmt0(w.temp)}°C, vento ${fmt0(w.wind)} km/h ${w.windCardinal || ''}, chuva prevista 24h ${fmt1(w.rain24h)} mm` : 'Clima real sendo atualizado',
        `Cenário de operação: ${SCENARIO_LABELS[sim.scenario]}`,
        `Histórico climático registrado a cada 15 min`
    ].filter(Boolean);
    const html = items.map(i => `<span>${esc(i)}</span>`).join('<span class="ticker-dot">●</span>');
    track.innerHTML = `<div class="ticker-seq">${html}</div><div class="ticker-seq" aria-hidden="true">${html}</div>`;
}

function renderRecentLogs(logs) {
    const container = document.getElementById('dashboard-alerts');
    if (!container) return;
    const recent = logs.slice(0, 6);
    container.innerHTML = recent.length ? recent.map(l => `
        <div class="alert-item"><span class="dot ${l.status === 'Interditado' ? 'red' : l.status === 'Alerta' ? 'yellow' : 'green'}" style="margin-top:6px"></span>
        <div><strong>${esc(l.station)}</strong> · ${esc(l.status)}<small>${esc(l.event || 'Registro')} — ${esc(l.date)} · ${esc(l.source || '')}</small></div></div>`).join('')
        : '<div class="empty-state">Sem eventos nesta sessão ainda.</div>';
}

function populateLogStationFilter(stations) {
    const select = document.getElementById('filtro-estacao');
    if (!select) return;
    const current = select.value;
    select.innerHTML = '<option value="">Todas as Estações do Escopo</option>' + stations.map(st => `<option value="${esc(st.name)}">${esc(st.name)}</option>`).join('');
    select.value = [...select.options].some(o => o.value === current) ? current : '';
}
function renderLogs() {
    const tbody = document.querySelector('#table-logs tbody');
    if (!tbody) return;
    const stations = getScopedStations();
    populateLogStationFilter(stations);
    const date = document.getElementById('filtro-data')?.value || '';
    const station = document.getElementById('filtro-estacao')?.value || '';
    const status = document.getElementById('filtro-status')?.value || '';
    const rows = combinedLogs(stations).filter(l =>
        (!date || String(l.date).startsWith(date)) &&
        (!station || l.station === station) &&
        (!status || l.status === status));
    tbody.innerHTML = rows.length ? rows.slice(0, 300).map(l => `<tr>
        <td>${esc(l.date)}</td><td><strong>${esc(l.station)}</strong></td>
        <td><span class="status-pill ${esc(String(l.status).toLowerCase())}">${esc(l.status)}</span></td>
        <td>${esc(l.event || 'Registro')}</td>
        <td>${l.level !== undefined && l.level !== '' ? `${esc(l.level)} cm` : '—'}${l.precip !== undefined && l.precip !== '' ? ` · chuva ${esc(l.precip)} mm` : ''}</td>
        <td>${esc(l.source || 'Registro armazenado')}</td></tr>`).join('')
        : '<tr><td colspan="6" class="empty-state">Nenhum registro encontrado com estes filtros.</td></tr>';
}


// ====================================================
// MAPAS E CÂMERA ILUSTRATIVA
// ====================================================
function renderMap(stations) {
    const container = document.getElementById('map-container');
    if (!container || !window.L) return;
    container.style.minHeight = '350px';
    if (!mapInstance) {
        const satelliteMap = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { attribution: 'Tiles &copy; Esri' });
        const darkMap = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { attribution: '&copy; OpenStreetMap &copy; CARTO' });
        mapInstance = L.map('map-container', { center: [-5.2, -39.3], zoom: 7, layers: [satelliteMap] });
        window.mapInstance = mapInstance;
        L.control.layers({ 'Satélite': satelliteMap, 'Mapa': darkMap }).addTo(mapInstance);
        const ClimaControl = L.Control.extend({
            options: { position: 'topleft' },
            onAdd: function () {
                const btn = L.DomUtil.create('button', 'btn btn-primary');
                btn.type = 'button';
                btn.innerHTML = '<i class="ph ph-radar" style="font-size: 1.2rem;"></i> Radar Windy';
                btn.style.marginTop = '60px'; btn.style.marginLeft = '10px';
                btn.onclick = (e) => { e.stopPropagation(); window.openWindyRadar(); };
                return btn;
            }
        });
        mapInstance.addControl(new ClimaControl());
        setTimeout(() => mapInstance.invalidateSize(), 400);
    }
    populateMapData(mapInstance, stations);
}

function renderFullscreenMap() {
    const section = document.getElementById('view-mapa');
    if (!section || !window.L) return;
    let container = document.getElementById('map-fullscreen-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'map-fullscreen-container';
        section.appendChild(container);
    }
    if (!mapInstanceFS) {
        const satMap = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { attribution: 'Tiles &copy; Esri' });
        const darkMap = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { attribution: '&copy; OpenStreetMap &copy; CARTO' });
        mapInstanceFS = L.map('map-fullscreen-container', { center: [-5.2, -39.3], zoom: 8, layers: [satMap] });
        L.control.layers({ 'Satélite': satMap, 'Mapa': darkMap }).addTo(mapInstanceFS);
        const WindyFS = L.Control.extend({
            options: { position: 'topleft' },
            onAdd: function () {
                const btn = L.DomUtil.create('button', 'btn btn-windy');
                btn.type = 'button';
                btn.innerHTML = '<i class="ph ph-radar" style="font-size:1.2rem"></i> Radar Windy';
                btn.style.marginTop = '60px'; btn.style.marginLeft = '10px';
                btn.onclick = (e) => { e.stopPropagation(); window.openWindyRadar(); };
                return btn;
            }
        });
        mapInstanceFS.addControl(new WindyFS());
    }
    populateMapData(mapInstanceFS, getScopedStations());
    setTimeout(() => mapInstanceFS.invalidateSize(), 250);
}

function populateMapData(mapObj, stations) {
    ensureSimStates(stations);
    mapObj.eachLayer((layer) => { if (layer instanceof L.Marker || layer instanceof L.Circle) mapObj.removeLayer(layer); });
    const bounds = [];
    stations.forEach(st => {
        const lat = Number(st.lat), lon = Number(st.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
        bounds.push([lat, lon]);
        const state = simState(st);
        const color = state.status === 'Interditado' ? '#ff3366' : state.status === 'Alerta' ? '#f59e0b' : '#22c55e';
        const cssClass = state.status === 'Interditado' ? 'marker-critical' : state.status === 'Alerta' ? 'marker-alert' : 'marker-normal';
        const icon = L.divIcon({ className: 'custom-div-icon', html: `<div class="${cssClass}" style="background-color:${color};width:20px;height:20px;border-radius:50%"></div>`, iconSize: [20, 20], iconAnchor: [10, 10] });
        const weather = getWeather(st);
        const risk = operationalRisk(weather, state.level);
        const popup = `<div style="text-align:center;color:#111;font-family:Inter,sans-serif;min-width:230px">
            <b style="font-size:1.05rem">${esc(st.name)}</b><br><small>${esc(st.region || '')}</small>
            <div style="margin:10px 0;padding:8px;background:#f8f9fa;border-radius:6px;border:1px solid #ddd">
                <strong style="color:${color};text-transform:uppercase">${esc(state.status)}</strong> · risco calculado <b>${risk.score}/100</b><br>
                Nível do modelo: <b>${Math.round(state.level)} cm</b> · Cancela: <b>${esc(state.gate)}</b><br>
                Bateria ${Math.round(state.battery)}% · Sinal ${state.signal} dBm
                ${weather ? `<br><b>Clima real:</b> ${esc(weather.condition || '')}, ${fmt0(weather.temp)}°C<br>Chuva ${fmt1(weather.precip)} mm · prev. 24h ${fmt1(weather.rain24h)} mm (${fmt0(weather.probMax)}%)<br>Vento ${fmt0(weather.wind)} km/h ${esc(weather.windCardinal || '')} · rajadas ${fmt0(weather.gust)} km/h` : ''}
            </div>
            <button onclick="window.selectStation('${esc(String(st.id).replace(/'/g, "\\'"))}');window.openWindyRadar()" style="background:#f5a623;color:#1a1000;border:none;padding:8px 12px;border-radius:6px;cursor:pointer;width:100%;font-weight:800;margin-bottom:6px">RADAR WINDY NESTE PONTO</button>
            <button onclick="window.openAICamera('${esc(String(st.id).replace(/'/g, "\\'"))}')" style="background:#02050a;color:#7dd3fc;border:1px solid #249bff;padding:8px 12px;border-radius:6px;cursor:pointer;width:100%;font-weight:800">CÂMERA ILUSTRATIVA</button>
        </div>`;
        // Raio de influência operacional: cresce com o nível do modelo.
        L.circle([lat, lon], {
            radius: 5000 + state.level * 140, color, weight: 1.5,
            fillColor: color, fillOpacity: state.status === 'Normal' ? 0.07 : 0.16
        }).addTo(mapObj);
        L.marker([lat, lon], { icon }).addTo(mapObj).bindPopup(popup);
    });
    if (bounds.length && !mapObj._sppmFitted) { mapObj.fitBounds(bounds, { padding: [35, 35] }); mapObj._sppmFitted = true; }
}

window.openAICamera = function(stationId) {
    const stations = getScopedStations();
    const st = stations.find(s => String(s.id) === String(stationId)) || pilotStation(stations);
    const state = st ? simState(st) : null;
    let modal = document.getElementById('ai-modal-dynamic');
    if (!modal) { modal = document.createElement('div'); modal.id = 'ai-modal-dynamic'; modal.className = 'modal-overlay'; document.body.appendChild(modal); }
    modal.innerHTML = `
        <div class="modal-content" style="max-width:800px;padding:20px;background:#02050a;border:1px solid var(--theme-color)">
            <div class="modal-header">
                <h3 class="modal-title" style="color:var(--theme-color)"><i class="ph ph-video-camera"></i> Câmera da passagem — ilustrativa</h3>
                <i class="ph ph-x close-modal" onclick="document.getElementById('ai-modal-dynamic').classList.remove('active')" style="cursor:pointer;color:white"></i>
            </div>
            <p style="color:var(--text-muted);font-size:.85rem;margin-bottom:12px">Imagem ilustrativa da visualização do operador; ainda não há câmera instalada neste ponto.</p>
            <div style="position:relative;width:100%;height:400px;background:#000 url('https://images.unsplash.com/photo-1444312645910-fea9736d71f9?auto=format&fit=crop&w=1000&q=80') center/cover;border-radius:8px;overflow:hidden">
                <div style="position:absolute;top:10px;left:10px;background:rgba(0,0,0,.85);padding:6px 10px;border-radius:4px;font-size:.75rem;color:#fbbf24;font-family:monospace;border:1px solid rgba(245,158,11,.6)">ILUSTRATIVA — SEM CÂMERA INSTALADA</div>
                <div style="position:absolute;top:28%;left:18%;width:56%;height:44%;border:2px dashed var(--theme-color);background:rgba(36,155,255,.08)">
                    <span style="position:absolute;top:-24px;left:-2px;background:var(--theme-color);color:#000;font-size:.72rem;padding:4px 8px;font-weight:800;text-transform:uppercase">Área da passagem (ilustração)</span>
                </div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin-top:14px">
                <div style="background:var(--bg-main);padding:14px;border-radius:8px;border:1px solid var(--border-color)"><p style="font-size:.7rem;color:var(--text-muted)">Estação</p><strong>${esc(st?.name || '—')}</strong></div>
                <div style="background:var(--bg-main);padding:14px;border-radius:8px;border:1px solid var(--border-color)"><p style="font-size:.7rem;color:var(--text-muted)">Status do modelo</p><strong>${esc(state?.status || '—')} · ${state ? Math.round(state.level) : '—'} cm</strong></div>
                <div style="background:var(--bg-main);padding:14px;border-radius:8px;border:1px solid var(--border-color)"><p style="font-size:.7rem;color:var(--text-muted)">Cancela (modelo)</p><strong>${esc(state?.gate || '—')}</strong></div>
            </div>
        </div>`;
    modal.classList.add('active');
};

const WINDY_LAYERS = {
    rain: 'Chuva', wind: 'Vento', temp: 'Temperatura', clouds: 'Nuvens'
};
let windyLayer = 'rain';
window.openWindyRadar = function(layer) {
    if (layer && WINDY_LAYERS[layer]) windyLayer = layer;
    const stations = getScopedStations();
    ensureSimStates(stations);
    const st = stations.find(s => String(s.id) === String(sim.selectedId)) || pilotStation(stations);
    const lat = Number.isFinite(Number(st?.lat)) ? Number(st.lat) : -5.2;
    const lon = Number.isFinite(Number(st?.lon)) ? Number(st.lon) : -39.3;
    const zoom = st ? 8 : 6;
    let modal = document.getElementById('windy-modal');
    if (!modal) { modal = document.createElement('div'); modal.id = 'windy-modal'; modal.className = 'modal-overlay'; document.body.appendChild(modal); }
    const src = `https://embed.windy.com/embed2.html?lat=${lat}&lon=${lon}&detailLat=${lat}&detailLon=${lon}&zoom=${zoom}&level=surface&overlay=${windyLayer}&menu=&message=&marker=true&calendar=&pressure=&type=map&location=coordinates&detail=&metricWind=km%2Fh&metricTemp=%C2%B0C&radarRange=-1`;
    modal.innerHTML = `
        <div class="modal-content windy-modal-content">
            <div class="modal-header" style="margin-bottom:10px">
                <h3 class="modal-title" style="color:var(--theme-color)"><i class="ph ph-radar"></i> Radar Windy${st ? ` · ${esc(st.name)}` : ' · Ceará'}</h3>
                <i class="ph ph-x close-modal" onclick="document.getElementById('windy-modal').classList.remove('active')" style="cursor:pointer;color:white"></i>
            </div>
            <div class="windy-layers" role="group" aria-label="Camadas do Windy">
                ${Object.entries(WINDY_LAYERS).map(([key, label]) =>
                    `<button type="button" class="btn ${key === windyLayer ? 'btn-windy' : 'btn-outline'}" onclick="window.openWindyRadar('${key}')">${label}</button>`).join('')}
            </div>
            <iframe title="Radar Windy — ${esc(WINDY_LAYERS[windyLayer])}" width="100%" height="100%" src="${src}" frameborder="0" class="windy-frame"></iframe>
            <p class="source-note">Camada de ${esc(WINDY_LAYERS[windyLayer].toLowerCase())} do Windy centrada no ponto selecionado. Clima: Open-Meteo em tempo real · Nível e cancela: modelo operacional de simulação.</p>
        </div>`;
    modal.classList.add('active');
};

// ====================================================
// GRÁFICOS
// ====================================================
function upsertChart(key, canvasId, config) {
    const ctx = document.getElementById(canvasId);
    if (!ctx || !window.Chart) return;
    if (charts[key]) {
        charts[key].data = config.data;
        charts[key].options = config.options;
        charts[key].update('none');
    } else charts[key] = new Chart(ctx, config);
}
function renderCharts(stations, logs, op, al, inT) {
    if (!window.Chart) return;
    Chart.defaults.color = '#8b9bb4';
    Chart.defaults.font.family = 'Inter';
    const selected = stations.find(s => String(s.id) === String(sim.selectedId)) || pilotStation(stations);
    const history = sim.levelHistory.length ? sim.levelHistory : (selected ? [{ time: new Date(), level: Math.round(simState(selected).level) }] : []);
    const labels = history.map(h => h.time.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));

    upsertChart('evolucao', 'evolucaoChart', {
        type: 'line',
        data: { labels, datasets: [
            { label: `Nível do modelo — ${selected?.name || 'estação'} (cm)`, data: history.map(h => h.level), borderColor: '#22c55e', backgroundColor: 'rgba(36,155,255,.14)', fill: true, tension: .35, borderWidth: 3, pointRadius: 0 },
            { label: 'Alerta (50 cm)', data: history.map(() => ALERT_LEVEL_CM), borderColor: '#f59e0b', borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0 },
            { label: 'Bloqueio (90 cm)', data: history.map(() => BLOCK_LEVEL_CM), borderColor: '#ff3366', borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0 }
        ] },
        options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { position: 'top', labels: { boxWidth: 12 } } }, scales: { y: { min: 0, suggestedMax: MAX_LEVEL_CM, grid: { color: 'rgba(255,255,255,.05)' } }, x: { ticks: { maxTicksLimit: 6 }, grid: { display: false } } } }
    });

    const eventCounts = { Normal: 0, Alerta: 0, Interditado: 0 };
    logs.forEach(l => { if (eventCounts[l.status] !== undefined) eventCounts[l.status] += 1; });
    upsertChart('historico', 'historicoChart', {
        type: 'bar',
        data: { labels: ['Normal', 'Alerta', 'Interditado'], datasets: [{ label: 'Eventos registrados', data: [eventCounts.Normal, eventCounts.Alerta, eventCounts.Interditado], backgroundColor: ['#22c55e', '#f59e0b', '#ff3366'], borderRadius: 6 }] },
        options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: 'rgba(255,255,255,.05)' } }, x: { grid: { display: false } } } }
    });

    const byRegion = new Map();
    stations.forEach(st => {
        const region = st.region || 'Sem região';
        if (!byRegion.has(region)) byRegion.set(region, { count: 0, worst: 'Normal' });
        const item = byRegion.get(region); item.count += 1;
        const status = simState(st).status;
        if (status === 'Interditado' || (status === 'Alerta' && item.worst === 'Normal')) item.worst = status;
    });
    const regions = [...byRegion.entries()];
    const palette = ['#22c55e', '#0ea5e9', '#f59e0b', '#a78bfa', '#fb7185', '#34d399', '#facc15'];
    upsertChart('regiao', 'regiaoChart', {
        type: 'doughnut',
        data: { labels: regions.map(([r]) => r), datasets: [{ data: regions.map(([, v]) => v.count), backgroundColor: regions.map((_, i) => palette[i % palette.length]), borderWidth: 2, borderColor: '#02050a' }] },
        options: { responsive: true, maintainAspectRatio: false, animation: false, cutout: '68%', plugins: { legend: { display: false } } }
    });
    const legend = document.getElementById('regiao-legend');
    if (legend) legend.innerHTML = regions.length ? regions.map(([region, v], i) => `<div style="display:flex;justify-content:space-between;gap:8px"><span><span class="dot" style="background:${palette[i % palette.length]}"></span>${esc(region)}</span><strong>${v.count} · ${esc(v.worst)}</strong></div>`).join('') : '<span>Sem estações no escopo.</span>';
}


// ====================================================
// TABELAS E ORDENS DE SERVIÇO (com escape de HTML)
// ====================================================
function renderTables() {
    const stations = getScopedStations();
    const isAdmin = ['admin', 'cto'].includes(String(currentUser?.role || '').toLowerCase());
    const tbodyStas = document.querySelector('#table-stations tbody');
    if (tbodyStas) {
        tbodyStas.innerHTML = stations.length ? stations.map(st => `<tr>
            <td>${esc(st.id)}</td><td><strong>${esc(st.name)}</strong></td><td>${esc(st.region || '—')}</td>
            <td style="font-family:monospace;color:#0ea5e9">${esc(st.mac || 'Pendente')}</td>
            <td><span style="background:rgba(255,255,255,.1);padding:4px 8px;border-radius:4px">${esc(st.quota ?? '—')} mm</span></td>
            <td class="admin-only" style="display:${isAdmin ? 'table-cell' : 'none'}"><span style="display:flex;gap:5px">
                <button class="btn btn-outline" style="padding:6px 10px" onclick="editStation('${esc(String(st.id).replace(/'/g, "\\'"))}')" title="Editar"><i class="ph ph-pencil"></i></button>
                <button class="btn btn-danger" style="padding:6px 10px" onclick="deleteStation('${esc(String(st.id).replace(/'/g, "\\'"))}')" title="Excluir"><i class="ph ph-trash"></i></button>
            </span></td></tr>`).join('')
            : '<tr><td colspan="6" class="empty-state">Nenhuma estação no seu escopo.</td></tr>';
    }

    const tbodyUsers = document.querySelector('#table-users tbody');
    if (tbodyUsers) {
        const users = getDB(DB.USRS).filter(u => u && u.email);
        tbodyUsers.innerHTML = users.length ? users.map(u => `<tr>
            <td><strong>${esc(u.name || 'Usuário')}</strong></td><td>${esc(u.email)}</td>
            <td><span style="background:rgba(255,255,255,.1);padding:4px 8px;border-radius:4px;font-size:.75rem">${esc(u.role || 'Operador')}</span></td>
            <td><button class="btn btn-danger" style="padding:6px 10px" onclick="deleteUser('${esc(String(u.id).replace(/'/g, "\\'"))}')" title="Revogar"><i class="ph ph-trash"></i></button></td></tr>`).join('')
            : '<tr><td colspan="4" class="empty-state">Nenhuma permissão cadastrada.</td></tr>';
    }

    const osContainer = document.getElementById('os-container');
    if (osContainer) {
        const names = new Set(stations.map(s => s.name));
        const osList = getDB(DB.OS).filter(os => os && (isAdmin || names.has(os.station)));
        osContainer.innerHTML = osList.length ? osList.map(os => `
            <div class="os-card ${esc(os.severity || 'warning')}" style="box-shadow:0 4px 15px rgba(0,0,0,.5);position:relative">
                <button onclick="deleteOS('${esc(String(os.id).replace(/'/g, "\\'"))}')" class="btn btn-danger" style="position:absolute;top:15px;right:15px;padding:4px 8px" title="Encerrar Ordem de Serviço"><i class="ph ph-check-square-offset"></i> Concluir</button>
                <h4 style="color:var(--text-white);margin:0 0 10px 0;max-width:75%">${esc(os.station)}</h4>
                <p style="font-size:.85rem;color:var(--text-muted);margin-bottom:15px;padding-right:15px">${esc(os.issue)}</p>
                <div style="display:flex;justify-content:space-between;font-size:.75rem;border-top:1px solid var(--border-color);padding-top:10px">
                    <span><i class="ph ph-clock"></i> ${esc(os.date || '')}</span>
                    <strong style="color:${os.severity === 'critical' ? '#ff3366' : '#f59e0b'};text-transform:uppercase">${esc(os.status || 'Aberta')}</strong>
                </div>
            </div>`).join('')
            : '<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--text-muted)"><i class="ph ph-check-circle" style="font-size:3rem;color:var(--theme-color)"></i><br>Nenhuma manutenção pendente.</div>';
    }
    renderLogs();
}


// ====================================================
// AÇÕES GLOBAIS DE EXCLUSÃO E EDIÇÃO
// ====================================================
window.deleteStation = function(id) {
    if(!confirm("Tem certeza que deseja remover esta estação?")) return;
    let stations = getDB(DB.STAS);
    stations = stations.filter(s => String(s.id) !== String(id));
    setDB(DB.STAS, stations).then(() => { renderTables(); renderDashboard(); });
};

window.deleteUser = function(id) {
    if(!confirm("Tem certeza que deseja revogar o acesso?")) return;
    let users = getDB(DB.USRS);
    users = users.filter(u => String(u.id) !== String(id));
    setDB(DB.USRS, users).then(() => renderTables());
};

// NOVA FUNÇÃO: APAGAR ORDEM DE SERVIÇO
window.deleteOS = function(id) {
    if(!confirm("Tem certeza que deseja encerrar e excluir esta Ordem de Serviço?")) return;
    let osList = getDB(DB.OS) || [];
    osList = osList.filter(o => String(o.id) !== String(id));
    setDB(DB.OS, osList).then(() => {
        renderTables(); // Atualiza a tela instantaneamente
    });
};

window.editStation = function(id) {
    editingStationId = id; 
    const stations = getDB(DB.STAS);
    const station = stations.find(s => String(s.id) === String(id));
    
    if(!station) return;

    const globalModal = document.getElementById('global-modal');
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');

    modalTitle.innerText = "Editar Estação";
    const tpl = document.getElementById('tpl-station-form').content.cloneNode(true);
    modalBody.innerHTML = '';
    modalBody.appendChild(tpl);

    document.getElementById('st-name').value = station.name;
    document.getElementById('st-region').value = station.region;
    document.getElementById('st-lat').value = station.lat;
    document.getElementById('st-lon').value = station.lon;
    document.getElementById('st-quota').value = station.quota;
    document.getElementById('st-mac').value = station.mac || '';
    document.getElementById('st-calib').value = station.calib || '';
    document.getElementById('st-cam').value = station.cam || '';

    document.getElementById('form-station-submit').addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = e.target.querySelector('button[type="submit"]');
        
        let stList = getDB(DB.STAS);
        const index = stList.findIndex(s => String(s.id) === String(editingStationId));
        
        if (index !== -1) {
            stList[index] = {
                ...stList[index],
                name: document.getElementById('st-name').value.trim(),
                region: document.getElementById('st-region').value,
                lat: parseFloat(document.getElementById('st-lat').value),
                lon: parseFloat(document.getElementById('st-lon').value),
                quota: parseInt(document.getElementById('st-quota').value),
                mac: document.getElementById('st-mac').value.trim(),
                calib: document.getElementById('st-calib').value.trim(),
                cam: document.getElementById('st-cam').value.trim()
            };
        }

        try {
            if(submitBtn) { submitBtn.disabled = true; submitBtn.innerText = 'Salvando...'; }
            stList = stList.filter(item => item !== null && item !== undefined && item.id);
            await setDB(DB.STAS, stList);
            alert("Estação atualizada com sucesso!");
            globalModal.classList.remove('active');
            editingStationId = null; 
            window.dispatchEvent(new Event('telemetryUpdated'));
        } catch (err) {
            alert("Erro ao salvar a estação.");
            if(submitBtn) { submitBtn.disabled = false; submitBtn.innerText = 'Salvar'; }
        }
    });

    globalModal.classList.add('active');
};

// ====================================================
// O CÉREBRO DE SALVAMENTO (COM VACINA CONTRA DADOS FANTASMAS)
// ====================================================
function setupModals() {
    const globalModal = document.getElementById('global-modal');
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const closeModal = () => globalModal.classList.remove('active');
    const getSubmitButton = (form) => form.querySelector('button[type="submit"]');

    // 1. BOTÃO NOVA ESTAÇÃO
    const btnNewStation = document.getElementById('btn-new-station');
    if(btnNewStation) {
        btnNewStation.addEventListener('click', () => {
            editingStationId = null; 
            modalTitle.innerHTML = "<i class='ph ph-plus-circle'></i> Provisionar Nova Estação IoT";
            const tpl = document.getElementById('tpl-station-form').content.cloneNode(true);
            modalBody.innerHTML = '';
            modalBody.appendChild(tpl);
            globalModal.classList.add('active');

            const form = document.getElementById('form-station-submit');
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                const submitBtn = getSubmitButton(form);
                
                const latVal = document.getElementById('st-lat') ? parseFloat(document.getElementById('st-lat').value) : 0;
                const lonVal = document.getElementById('st-lon') ? parseFloat(document.getElementById('st-lon').value) : 0;
                const quotaVal = document.getElementById('st-quota') ? parseInt(document.getElementById('st-quota').value) : 10;
                
                const novaEstacao = {
                    id: Date.now(),
                    name: (document.getElementById('st-name') ? document.getElementById('st-name').value.trim() : 'Estação Desconhecida'),
                    region: (document.getElementById('st-region') ? document.getElementById('st-region').value : 'Geral'),
                    lat: isNaN(latVal) ? 0 : latVal,
                    lon: isNaN(lonVal) ? 0 : lonVal,
                    quota: isNaN(quotaVal) ? 10 : quotaVal,
                    mac: (document.getElementById('st-mac') ? document.getElementById('st-mac').value.trim() : ''),
                    calib: (document.getElementById('st-calib') ? document.getElementById('st-calib').value.trim() : ''),
                    cam: (document.getElementById('st-cam') ? document.getElementById('st-cam').value.trim() : '')
                };

                try {
                    if(submitBtn) { submitBtn.disabled = true; submitBtn.innerHTML = '<i class="ph ph-spinner" style="animation: spin 1s infinite;"></i> Conectando...'; }
                    
                    let stations = getDB(DB.STAS) || [];
                    stations = stations.filter(item => item !== null && item !== undefined && item.id);
                    stations.push(novaEstacao);

                    await setDB(DB.STAS, stations); 
                    await syncAPI(); 
                    alert("Estação salva. Ela já entra no monitoramento e o clima real do ponto foi atualizado.");
                    closeModal();
                } catch (err) {
                    alert("Falha ao salvar estação. O banco de dados recusou a conexão.");
                    if(submitBtn) { submitBtn.disabled = false; submitBtn.innerText = 'Tentar Novamente'; }
                }
            });
        });
    }

    // 2. BOTÃO NOVO USUÁRIO
    const btnNewUser = document.getElementById('btn-new-user');
    if(btnNewUser) {
        btnNewUser.addEventListener('click', () => {
            modalTitle.innerHTML = "<i class='ph ph-shield-plus'></i> Provisionar Acesso RBAC";
            const tpl = document.getElementById('tpl-user-form').content.cloneNode(true);
            
            const containerStations = tpl.querySelector('#usr-stations-container');
            const stations = getDB(DB.STAS);
            stations.forEach(st => {
                containerStations.innerHTML += `<label class="checkbox-label"><input type="checkbox" value="${esc(st.id)}" class="station-cb"> ${esc(st.name)}</label>`;
            });

            modalBody.innerHTML = '';
            modalBody.appendChild(tpl);
            globalModal.classList.add('active');

            const roleSelect = document.getElementById('usr-role');
            if(roleSelect) {
                roleSelect.addEventListener('change', (e) => {
                    const sel = document.getElementById('container-station-select');
                    if(sel) sel.style.display = e.target.value === 'Admin' ? 'none' : 'block';
                });
            }

            const form = document.getElementById('form-user-submit');
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                const submitBtn = getSubmitButton(form);
                const roleVal = document.getElementById('usr-role') ? document.getElementById('usr-role').value : 'Operador';

                let allowedStations = 'all';
                if (roleVal !== 'Admin') {
                    const checkboxes = document.querySelectorAll('#container-station-select input[type="checkbox"]:checked');
                    allowedStations = checkboxes.length ? Array.from(checkboxes).map(cb => isNaN(Number(cb.value)) ? cb.value : Number(cb.value)) : [];
                }

                const novoUsuario = {
                    id: Date.now(),
                    name: (document.getElementById('usr-name') ? document.getElementById('usr-name').value.trim() : 'Novo Usuário'),
                    email: (document.getElementById('usr-email') ? document.getElementById('usr-email').value.trim().toLowerCase() : ''),
                    role: roleVal,
                    allowedStations: allowedStations
                };

                try {
                    if(submitBtn) { submitBtn.disabled = true; submitBtn.innerHTML = 'Gravando...'; }
                    
                    let users = getDB(DB.USRS) || [];
                    users = users.filter(item => item !== null && item !== undefined && item.id);
                    users.push(novoUsuario);

                    await setDB(DB.USRS, users); 
                    alert("Permissão salva. Crie também a conta deste e-mail no Firebase Auth para a pessoa conseguir entrar.");
                    closeModal();
                    renderTables();
                } catch (err) {
                    alert("Falha de autenticação na nuvem.");
                    if(submitBtn) { submitBtn.disabled = false; submitBtn.innerText = 'Salvar'; }
                }
            });
        });
    }

    // 3. BOTÃO NOVA O.S. (A CORREÇÃO DEFINITIVA)
    const btnNewOS = document.getElementById('btn-new-os');
    if(btnNewOS) {
        btnNewOS.addEventListener('click', () => {
            modalTitle.innerHTML = "<i class='ph ph-wrench'></i> Emitir Ordem de Serviço";
            const tpl = document.getElementById('tpl-os-form').content.cloneNode(true);
            
            const selectOs = tpl.querySelector('#os-station');
            const stations = getScopedStations();
            if(selectOs) {
                stations.forEach(st => {
                    if (st && st.name) {
                        const opt = document.createElement('option');
                        opt.value = st.name; opt.innerText = st.name;
                        selectOs.appendChild(opt);
                    }
                });
            }

            modalBody.innerHTML = '';
            modalBody.appendChild(tpl);
            globalModal.classList.add('active');

            const form = document.getElementById('form-os-submit');
            form.addEventListener('submit', async (e) => {
                e.preventDefault(); 
                const btnSubmit = form.querySelector('button[type="submit"]');
                
                try {
                    if(btnSubmit) { btnSubmit.disabled = true; btnSubmit.innerHTML = 'Gravando O.S...'; }
                    
                    const stEl = document.getElementById('os-station');
                    const isEl = document.getElementById('os-issue');
                    const svEl = document.getElementById('os-severity');
                    
                    const novaOS = {
                        id: Date.now(),
                        station: stEl && stEl.value ? String(stEl.value) : 'Geral',
                        issue: isEl && isEl.value ? String(isEl.value).trim() : 'Manutenção',
                        status: 'Aberta',
                        date: new Date().toLocaleDateString('pt-BR'),
                        severity: svEl && svEl.value ? String(svEl.value) : 'warning'
                    };

                    let osList = getDB(DB.OS) || [];
                    osList = osList.filter(item => item !== null && item !== undefined && item.id);
                    osList.push(novaOS);

                    await setDB(DB.OS, osList);
                    alert("O.S. registrada no sistema e despachada para a equipe!");
                    closeModal(); 
                    renderTables(); 
                    
                } catch (err) {
                    console.error("ERRO FIREBASE OS:", err);
                    alert("Erro ao gravar O.S (Firebase recusou a conexão por dados fantasmas passados).");
                    if(btnSubmit) { btnSubmit.disabled = false; btnSubmit.innerText = 'Salvar O.S.'; }
                }
            });
        });
    }
}

// ====================================================
// NAVEGAÇÃO E MOBILE
// ====================================================
function injectMobileResponsiveness() {
    const topbar = document.querySelector('.topbar');
    if (topbar && !document.getElementById('menu-toggle')) {
        const btn = document.createElement('button');
        btn.id = 'menu-toggle';
        btn.type = 'button';
        btn.setAttribute('aria-label', 'Abrir menu');
        btn.style.cssText = 'background:none;border:none;color:var(--theme-color);font-size:1.8rem;cursor:pointer;margin-right:12px';
        btn.innerHTML = '☰';
        const updateVisibility = () => { btn.style.display = window.innerWidth <= 768 ? 'inline-block' : 'none'; };
        updateVisibility();
        window.addEventListener('resize', updateVisibility);
        topbar.prepend(btn);
        btn.addEventListener('click', () => document.querySelector('.sidebar')?.classList.toggle('open'));
    }
}

const VIEW_TITLES = {
    'view-dashboard': 'Visão Geral', 'view-mapa': 'Mapa das Passagens',
    'view-sistemas': 'Gestão de Sistemas', 'view-alertas': 'Histórico e Alertas',
    'view-relatorios': 'Exportação de Registros', 'view-manutencao': 'Manutenção (O.S.)',
    'view-usuarios': 'Controle de Acesso', 'view-config': 'Configurações'
};
export function setupNavigation() {
    if (setupNavigation.done) return;
    setupNavigation.done = true;
    const navItems = document.querySelectorAll('.nav-item');
    const sections = document.querySelectorAll('.view-section');
    navItems.forEach(item => {
        item.addEventListener('click', () => {
            const targetID = item.getAttribute('data-target');
            if (!targetID) return;
            navItems.forEach(nav => nav.classList.remove('active'));
            item.classList.add('active');
            sections.forEach(sec => {
                const active = sec.id === targetID;
                sec.classList.toggle('active', active);
                sec.style.display = active ? 'flex' : 'none';
            });
            const title = document.getElementById('topbar-title');
            if (title) title.textContent = VIEW_TITLES[targetID] || 'SPPM';
            if (window.innerWidth <= 768) document.querySelector('.sidebar')?.classList.remove('open');
            if (targetID === 'view-mapa') setTimeout(renderFullscreenMap, 80);
            if (targetID === 'view-dashboard' && window.mapInstance) setTimeout(() => window.mapInstance.invalidateSize(), 250);
            if (targetID === 'view-alertas') renderLogs();
        });
    });
}
