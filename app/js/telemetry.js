// js/telemetry.js
// Clima de apoio (Open-Meteo) + escopo de estações + exportação CSV.
// IMPORTANTE (MVP de demonstração): este módulo NÃO grava logs, NÃO cria
// ordens de serviço e NÃO representa telemetria de hardware. Nível da água,
// cancela, bateria e sinal são simulados localmente em ui.js.
import { DB, getDB } from './firebase.js';
import { currentUser } from './auth.js';

const weatherByStation = new Map();

export function getWeather(station) {
    if (!station) return null;
    return weatherByStation.get(String(station.id)) || weatherByStation.get(String(station.name)) || null;
}

export function getScopedStations() {
    const allStas = getDB(DB.STAS).filter(s => s && s.id !== undefined && s.name);
    if (!currentUser) return allStas;
    const role = String(currentUser.role || '').toLowerCase();
    if (role === 'admin' || role === 'cto' || currentUser.allowedStations === 'all') return allStas;
    const allowed = Array.isArray(currentUser.allowedStations)
        ? currentUser.allowedStations
        : Object.values(currentUser.allowedStations || {});
    // IDs podem ter sido salvos como número ou texto; comparar como texto.
    const allowedSet = new Set(allowed.map(v => String(v)));
    return allStas.filter(s => allowedSet.has(String(s.id)));
}

export async function syncAPI() {
    const stations = getDB(DB.STAS).filter(s => s && Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lon)));
    await Promise.allSettled(stations.map(async (st) => {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(st.lat)}&longitude=${encodeURIComponent(st.lon)}&current=precipitation,temperature_2m,relative_humidity_2m,wind_speed_10m`;
        const res = await fetch(url);
        if (!res.ok) throw new Error('Open-Meteo indisponível');
        const data = (await res.json()).current || {};
        const weather = {
            precip: Number(data.precipitation) || 0,
            temp: data.temperature_2m,
            hum: data.relative_humidity_2m,
            wind: data.wind_speed_10m,
            updatedAt: new Date()
        };
        weatherByStation.set(String(st.id), weather);
        weatherByStation.set(String(st.name), weather);
    }));
    window.dispatchEvent(new Event('weatherUpdated'));
    return weatherByStation;
}

function csvCell(value) {
    const text = value === undefined || value === null ? '' : String(value);
    return `"${text.replace(/"/g, '""')}"`;
}

// sessionEvents: eventos locais da simulação (identificados como simulação).
export function exportCSV(sessionEvents = []) {
    const scoped = getScopedStations();
    const scopedNames = new Set(scoped.map(s => s.name));
    const stored = getDB(DB.LOGS)
        .filter(l => l && scopedNames.has(l.station))
        .map(l => ({
            date: l.date, station: l.station, status: l.status,
            event: l.event || 'Registro armazenado',
            level: l.level, precip: l.precip,
            source: l.source || 'Registro armazenado'
        }));
    const session = (sessionEvents || [])
        .filter(l => l && scopedNames.has(l.station))
        .map(l => ({ ...l, source: l.source || 'Simulação (sessão)' }));
    const rows = [...session, ...stored];
    if (!rows.length) { alert('Nenhum registro para exportar no seu escopo. Rode um cenário da simulação ou aguarde registros armazenados.'); return; }

    const header = ['DataHora', 'Estacao', 'Status', 'Evento', 'Nivel_cm_simulado', 'Chuva_mm_OpenMeteo_apoio', 'Origem'];
    const lines = [header.map(csvCell).join(',')];
    rows.forEach(l => lines.push([l.date, l.station, l.status, l.event, l.level, l.precip, l.source].map(csvCell).join(',')));

    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SPPM_registros_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}
