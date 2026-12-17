// js/telemetry.js
// Clima real (Open-Meteo) nos pontos monitorados + escopo + exportação CSV.
//
// Fontes, sem ambiguidade:
// - Clima (temperatura, chuva, vento, pressão etc.): dado real do Open-Meteo,
//   atualizado a cada 10 min enquanto houver sessão autenticada e gravado no
//   Firebase em snapshots deduplicados por janela de 15 min.
// - Nível da água, cancela, bateria e sinal: modelo operacional de simulação
//   local (ui.js). Nada disso é gravado como telemetria real.
import { DB, getDB, auth, database } from './firebase.js';
import { currentUser } from './auth.js';

const WEATHER_CACHE_KEY = 'sppm_v12_weather_cache';
const AUTO_REFRESH_MS = 10 * 60 * 1000;
const weatherByStation = new Map();
const weatherHistory = new Map();
let autoRefreshTimer = null;
let syncInFlight = null;

export function getWeather(station) {
    if (!station) return null;
    return weatherByStation.get(String(station.id)) || weatherByStation.get(String(station.name)) || null;
}

export function getWeatherHistory(station) {
    if (!station) return [];
    return weatherHistory.get(String(station.id)) || [];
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

// ---------- Condição do tempo (WMO weather_code -> PT + ícone) ----------
const WEATHER_CODES = {
    0: ['Céu limpo', 'ph-sun'], 1: ['Predominantemente limpo', 'ph-sun'],
    2: ['Parcialmente nublado', 'ph-cloud-sun'], 3: ['Nublado', 'ph-cloud'],
    45: ['Neblina', 'ph-cloud-fog'], 48: ['Neblina com geada', 'ph-cloud-fog'],
    51: ['Garoa leve', 'ph-cloud-drizzle'], 53: ['Garoa', 'ph-cloud-drizzle'],
    55: ['Garoa intensa', 'ph-cloud-drizzle'],
    56: ['Garoa congelante', 'ph-cloud-drizzle'], 57: ['Garoa congelante intensa', 'ph-cloud-drizzle'],
    61: ['Chuva leve', 'ph-cloud-rain'], 63: ['Chuva', 'ph-cloud-rain'], 65: ['Chuva forte', 'ph-cloud-rain'],
    66: ['Chuva congelante', 'ph-cloud-rain'], 67: ['Chuva congelante forte', 'ph-cloud-rain'],
    71: ['Neve leve', 'ph-snowflake'], 73: ['Neve', 'ph-snowflake'], 75: ['Neve forte', 'ph-snowflake'],
    77: ['Grãos de neve', 'ph-snowflake'],
    80: ['Pancadas leves', 'ph-cloud-rain'], 81: ['Pancadas de chuva', 'ph-cloud-rain'],
    82: ['Pancadas violentas', 'ph-cloud-lightning'],
    85: ['Pancadas de neve', 'ph-snowflake'], 86: ['Pancadas de neve fortes', 'ph-snowflake'],
    95: ['Trovoada', 'ph-cloud-lightning'], 96: ['Trovoada com granizo', 'ph-cloud-lightning'],
    99: ['Trovoada com granizo forte', 'ph-cloud-lightning']
};

export function weatherCondition(code) {
    const [label, icon] = WEATHER_CODES[Number(code)] || ['Condição variável', 'ph-cloud-sun'];
    return { label, icon };
}

export function windCardinal(degrees) {
    if (!Number.isFinite(Number(degrees))) return '—';
    const points = ['N', 'NNE', 'NE', 'ENE', 'L', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
    return points[Math.round(((Number(degrees) % 360) / 22.5)) % 16];
}

const num = (v, fallback = null) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : fallback);
const round1 = v => (v === null || v === undefined ? null : Math.round(v * 10) / 10);

// Janela de 15 min no fuso da operação (ex.: 202612171245). Vários clientes
// gravando na mesma janela sobrescrevem o mesmo registro: sem duplicar.
export function climateBucket(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Fortaleza', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(date).reduce((acc, p) => ({ ...acc, [p.type]: p.value }), {});
    const minute = String(Math.floor(Number(parts.minute) / 15) * 15).padStart(2, '0');
    const hour = parts.hour === '24' ? '00' : parts.hour;
    return `${parts.year}${parts.month}${parts.day}${hour}${minute}`;
}

function buildWeatherUrl(st) {
    const current = 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_gusts_10m,wind_direction_10m';
    const hourly = 'precipitation,precipitation_probability,temperature_2m,wind_gusts_10m';
    return 'https://api.open-meteo.com/v1/forecast'
        + `?latitude=${encodeURIComponent(st.lat)}&longitude=${encodeURIComponent(st.lon)}`
        + `&current=${current}&hourly=${hourly}`
        + '&timezone=America%2FFortaleza&forecast_days=2';
}

function parseWeather(data) {
    const c = data.current || {};
    const h = data.hourly || {};
    const times = Array.isArray(h.time) ? h.time : [];
    // Próximas horas a partir da hora atual (horário local da API).
    const nowHour = String(c.time || '').slice(0, 13);
    let start = times.findIndex(t => String(t).slice(0, 13) >= nowHour);
    if (start < 0) start = Math.max(0, times.length - 24);
    const hourly = times.slice(start, start + 24).map((time, i) => ({
        time,
        label: `${String(time).slice(11, 13)}h`,
        precip: round1(num(h.precipitation?.[start + i], 0)) ?? 0,
        prob: num(h.precipitation_probability?.[start + i]),
        temp: round1(num(h.temperature_2m?.[start + i])),
        gust: round1(num(h.wind_gusts_10m?.[start + i]))
    }));
    const sum = arr => round1(arr.reduce((a, b) => a + (b || 0), 0));
    const condition = weatherCondition(c.weather_code);
    return {
        precip: round1(num(c.precipitation, 0)) ?? 0,
        rain: round1(num(c.rain, 0)) ?? 0,
        temp: round1(num(c.temperature_2m)),
        feels: round1(num(c.apparent_temperature)),
        hum: num(c.relative_humidity_2m),
        code: num(c.weather_code),
        condition: condition.label,
        icon: condition.icon,
        cloud: num(c.cloud_cover),
        pressure: round1(num(c.pressure_msl)),
        wind: round1(num(c.wind_speed_10m)),
        gust: round1(num(c.wind_gusts_10m)),
        windDir: num(c.wind_direction_10m),
        windCardinal: windCardinal(c.wind_direction_10m),
        hourly,
        rain6h: sum(hourly.slice(0, 6).map(x => x.precip)),
        rain24h: sum(hourly.map(x => x.precip)),
        probMax: hourly.reduce((m, x) => Math.max(m, x.prob ?? 0), 0),
        gustMax: hourly.reduce((m, x) => Math.max(m, x.gust ?? 0), 0),
        updatedAt: new Date(),
        savedAt: null,
        saveState: 'pendente',
        bucket: null
    };
}

function persistLocalCache() {
    try {
        const entries = {};
        weatherByStation.forEach((w, key) => {
            entries[key] = {
                ...w,
                updatedAt: w.updatedAt instanceof Date ? w.updatedAt.toISOString() : w.updatedAt,
                savedAt: w.savedAt instanceof Date ? w.savedAt.toISOString() : w.savedAt
            };
        });
        localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(entries));
    } catch (e) { /* cache é opcional */ }
}

function loadLocalCache() {
    try {
        const entries = JSON.parse(localStorage.getItem(WEATHER_CACHE_KEY) || '{}');
        Object.entries(entries).forEach(([key, w]) => {
            if (!w || typeof w !== 'object') return;
            weatherByStation.set(key, {
                ...w,
                updatedAt: w.updatedAt ? new Date(w.updatedAt) : null,
                savedAt: w.savedAt ? new Date(w.savedAt) : null
            });
        });
    } catch (e) { /* sem cache */ }
}
loadLocalCache();

async function storeClimateSnapshot(st, weather) {
    // Sem sessão autenticada não grava nada (e não quebra a interface).
    if (!auth.currentUser || !database) {
        weather.saveState = 'aguardando login';
        return false;
    }
    const bucket = climateBucket();
    const safeId = String(st.id).replace(/[^A-Za-z0-9_-]/g, '_');
    const payload = {
        ts: new Date().toISOString(),
        stationName: String(st.name || ''),
        lat: num(st.lat), lon: num(st.lon),
        source: 'open-meteo',
        temp: weather.temp, feels: weather.feels, hum: weather.hum,
        precip: weather.precip, rain: weather.rain, weatherCode: weather.code,
        cloud: weather.cloud, pressure: weather.pressure,
        wind: weather.wind, gust: weather.gust, windDir: weather.windDir,
        rain6h: weather.rain6h, rain24h: weather.rain24h, probMax: weather.probMax
    };
    try {
        await database.ref(`sppm/climate/${safeId}/${bucket}`).set(payload);
        weather.bucket = bucket;
        weather.savedAt = new Date();
        weather.saveState = 'salvo';
        return true;
    } catch (err) {
        console.warn('Snapshot climático não salvo para', st.name, err && err.code);
        weather.saveState = 'falha ao salvar';
        return false;
    }
}

function rememberHistory(st, weather) {
    const key = String(st.id);
    const list = weatherHistory.get(key) || [];
    list.push({
        time: weather.updatedAt, temp: weather.temp, precip: weather.precip,
        wind: weather.wind, gust: weather.gust, pressure: weather.pressure
    });
    if (list.length > 60) list.splice(0, list.length - 60);
    weatherHistory.set(key, list);
}

export function startWeatherAutoRefresh() {
    if (autoRefreshTimer) return;
    autoRefreshTimer = setInterval(() => {
        if (!auth.currentUser) { stopWeatherAutoRefresh(); return; }
        syncAPI().catch(() => {});
    }, AUTO_REFRESH_MS);
}

export function stopWeatherAutoRefresh() {
    if (autoRefreshTimer) clearInterval(autoRefreshTimer);
    autoRefreshTimer = null;
}

export async function syncAPI() {
    if (syncInFlight) return syncInFlight;
    syncInFlight = (async () => {
        const stations = getScopedStations()
            .filter(s => Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lon)));
        await Promise.allSettled(stations.map(async (st) => {
            const res = await fetch(buildWeatherUrl(st));
            if (!res.ok) throw new Error('Open-Meteo indisponível');
            const weather = parseWeather(await res.json());
            weatherByStation.set(String(st.id), weather);
            weatherByStation.set(String(st.name), weather);
            rememberHistory(st, weather);
            await storeClimateSnapshot(st, weather);
        }));
        persistLocalCache();
        if (auth.currentUser) startWeatherAutoRefresh();
        window.dispatchEvent(new Event('weatherUpdated'));
        return weatherByStation;
    })();
    try { return await syncInFlight; } finally { syncInFlight = null; }
}

function csvCell(value) {
    const text = value === undefined || value === null ? '' : String(value);
    return `"${text.replace(/"/g, '""')}"`;
}

// sessionEvents: eventos do modelo operacional (identificados na origem).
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
        .map(l => ({ ...l, source: l.source || 'Modelo operacional (sessão)' }));
    const rows = [...session, ...stored];
    if (!rows.length) { alert('Nenhum registro para exportar no seu escopo. Rode um cenário de operação ou aguarde registros armazenados.'); return; }

    const header = ['DataHora', 'Estacao', 'Status', 'Evento', 'Nivel_cm_modelo', 'Chuva_mm_OpenMeteo',
        'Temp_C_OpenMeteo', 'Vento_kmh_OpenMeteo', 'Rajada_kmh_OpenMeteo', 'Chuva_prevista_24h_mm', 'Origem'];
    const lines = [header.map(csvCell).join(',')];
    rows.forEach(l => {
        const w = getWeather(scoped.find(s => s.name === l.station));
        lines.push([l.date, l.station, l.status, l.event, l.level, l.precip,
            w?.temp, w?.wind, w?.gust, w?.rain24h, l.source].map(csvCell).join(','));
    });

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
