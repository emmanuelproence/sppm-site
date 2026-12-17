// app/js/app.js
import { initAuth } from './auth.js';
import './ui.js';
import { initLocalFallback } from './firebase.js';
import { syncAPI } from './telemetry.js';

document.addEventListener('DOMContentLoaded', () => {
    // Cache local mínimo (estações de demonstração); nenhum dado da nuvem
    // é lido antes do login — a sincronização começa em auth.js, após a
    // autenticação e a confirmação de permissão.
    initLocalFallback();
    initAuth();

    const loadingOverlay = document.getElementById('loading-overlay');
    if (loadingOverlay) loadingOverlay.style.display = 'none';

    // Clima de apoio (Open-Meteo) só depois da primeira sincronização.
    window.addEventListener('sppm:cloud-synced', () => { syncAPI(); }, { once: true });
});
