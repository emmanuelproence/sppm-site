// Preferências do usuário — tema, idioma e gerais. Módulo isolado, persiste no navegador.
(function () {
  const KEY = 'sppm-prefs-v1';
  const DEFAULTS = { tema: 'escuro', destaque: '#249bff', idioma: 'pt', densidade: 'confortavel',
    fonte: '100', contraste: false, movimento: false, alertasSonoros: false, notificacoes: true,
    unidadeNivel: 'cm', formatoHora: '24h', telaInicial: 'view-dashboard', nomeExibicao: '', camadaMapa: 'satelite',
    limiarAlerta: '50', limiarInterdicao: '90', climaMin: '10', camadaWindy: 'chuva', ticker: true, sidebarRecolhida: false };
  let prefs = { ...DEFAULTS };
  try { prefs = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) {}

  const NAV = {
    'view-dashboard': { pt: 'Visão Geral', en: 'Overview', es: 'Resumen' },
    'view-mapa': { pt: 'Mapa', en: 'Map', es: 'Mapa' },
    'view-sistemas': { pt: 'Unidades', en: 'Units', es: 'Unidades' },
    'view-alertas': { pt: 'Alertas', en: 'Alerts', es: 'Alertas' },
    'view-radar-agro': { pt: 'Radar Agro', en: 'Agro Radar', es: 'Radar Agro' },
    'view-relatorios': { pt: 'Relatórios', en: 'Reports', es: 'Informes' },
    'view-manutencao': { pt: 'Manutenção (O.S.)', en: 'Maintenance', es: 'Mantenimiento' },
    'view-usuarios': { pt: 'Usuários', en: 'Users', es: 'Usuarios' },
    'view-config': { pt: 'Configurações', en: 'Settings', es: 'Configuración' }
  };

  function apply() {
    const dark = prefs.tema === 'escuro' || (prefs.tema === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.body.classList.toggle('light-mode', !dark);
    document.body.classList.toggle('pref-compact', prefs.densidade === 'compacta');
    document.body.classList.toggle('pref-contrast', !!prefs.contraste);
    document.body.classList.toggle('pref-motion', !!prefs.movimento);
    document.documentElement.style.setProperty('--pref-accent', prefs.destaque);
    document.documentElement.style.setProperty('--color-blue', prefs.destaque);
    document.documentElement.style.fontSize = prefs.fonte + '%';
    const nomeEl=document.getElementById('active-user-name'); if(nomeEl && prefs.nomeExibicao) nomeEl.textContent=prefs.nomeExibicao;
    const tick=document.querySelector('.ops-ticker'); if(tick) tick.style.display=prefs.ticker?'':'none';
    document.querySelector('.sidebar')?.classList.toggle('collapsed', !!prefs.sidebarRecolhida);
    document.documentElement.lang = prefs.idioma === 'pt' ? 'pt-BR' : prefs.idioma;
    document.querySelectorAll('.nav-item[data-target]').forEach(li => {
      const t = NAV[li.dataset.target]; if (!t) return;
      const badge = li.querySelector('#badge-alertas');
      const icon = li.querySelector('i');
      li.innerHTML = '';
      if (icon) li.appendChild(icon);
      li.appendChild(document.createTextNode(' ' + (t[prefs.idioma] || t.pt) + ' '));
      if (badge) li.appendChild(badge);
    });
    localStorage.setItem(KEY, JSON.stringify(prefs));
  }

  function sel(id, label, opts, val) {
    return '<div class="pref-row"><span>' + label + '</span><select id="' + id + '">' +
      opts.map(o => '<option value="' + o[0] + '"' + (o[0] === val ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></div>';
  }
  function tog(id, label, val) {
    return '<div class="pref-row"><span>' + label + '</span><label class="pref-switch"><input type="checkbox" id="' + id + '"' + (val ? ' checked' : '') + '><span></span></label></div>';
  }

  function render() {
    const host = document.getElementById('view-config'); if (!host || document.getElementById('pref-root')) return;
    const root = document.createElement('div'); root.id = 'pref-root';
    const cores = ['#249bff', '#22d3ee', '#4ade80', '#f59e0b', '#a78bfa', '#f87171'];
    root.innerHTML =
      '<div class="pref-grid">' +
      '<div class="panel pref-card"><h3>Aparência</h3><p>Tema, cor de destaque, densidade e tamanho da fonte — aplicados na hora e lembrados neste navegador.</p>' +
        sel('pref-tema', 'Tema', [['escuro','Escuro'],['claro','Claro'],['auto','Automático (sistema)']], prefs.tema) +
        '<div class="pref-row"><span>Cor de destaque</span><div class="pref-swatches">' +
          cores.map(c => '<button type="button" class="pref-swatch' + (prefs.destaque === c ? ' on' : '') + '" data-cor="' + c + '" style="background:' + c + '" aria-label="Cor ' + c + '"></button>').join('') + '</div></div>' +
        sel('pref-densidade', 'Densidade', [['confortavel','Confortável'],['compacta','Compacta']], prefs.densidade) +
        sel('pref-fonte', 'Tamanho da fonte', [['90','90%'],['100','100%'],['110','110%'],['120','120%']], prefs.fonte) +
        tog('pref-contraste', 'Alto contraste', prefs.contraste) +
        tog('pref-movimento', 'Reduzir animações', prefs.movimento) + '</div>' +
      '<div class="panel pref-card"><h3>Idioma e região</h3><p>Idioma do menu e das configurações, unidades e formato de hora.</p>' +
        sel('pref-idioma', 'Idioma', [['pt','Português (Brasil)'],['en','English'],['es','Español']], prefs.idioma) +
        sel('pref-unidade', 'Unidade do nível da água', [['cm','Centímetros (cm)'],['m','Metros (m)']], prefs.unidadeNivel) +
        sel('pref-hora', 'Formato de hora', [['24h','24 horas'],['12h','12 horas (AM/PM)']], prefs.formatoHora) + '</div>' +
      '<div class="panel pref-card"><h3>Preferências gerais</h3><p>Como o painel se comporta para você ao entrar e ao alertar.</p>' +
        sel('pref-inicial', 'Tela inicial ao entrar', [['view-dashboard','Visão Geral'],['view-mapa','Mapa'],['view-radar-agro','Radar Agro'],['view-alertas','Alertas']], prefs.telaInicial) +
        tog('pref-notif', 'Notificações de alerta', prefs.notificacoes) +
        tog('pref-som', 'Alertas sonoros', prefs.alertasSonoros) +
        '<div class="pref-row"><span>Restaurar padrões</span><button class="btn btn-outline" id="pref-reset" type="button">Restaurar</button></div>' +
        '<p style="margin-top:10px">As preferências ficam salvas neste navegador, por usuário do aparelho. Sincronizar entre dispositivos entra quando ligarmos ao perfil no Firebase.</p></div>' +
      '<div class="panel pref-card"><h3>Perfil</h3><p>Como você aparece no painel.</p>' +
        '<div class="pref-row"><span>Nome de exibição</span><input id="pref-nome" type="text" placeholder="Seu nome" value="' + (prefs.nomeExibicao||'') + '" style="background:rgba(15,23,42,.85);color:#e2e8f0;border:1px solid var(--border-color,#334155);border-radius:8px;padding:8px 10px"></div>' +
        tog('pref-sidebar','Menu lateral recolhido',prefs.sidebarRecolhida) +
        tog('pref-ticker','Mostrar faixa de resumo (ticker)',prefs.ticker) + '</div>' +
      '<div class="panel pref-card"><h3>Mapa e clima</h3><p>Camadas e ritmo de atualização.</p>' +
        sel('pref-camada','Camada padrão do mapa',[['satelite','Satélite'],['ruas','Ruas'],['hibrido','Híbrido']],prefs.camadaMapa) +
        sel('pref-windy','Camada padrão do Windy',[['chuva','Chuva'],['vento','Vento'],['temperatura','Temperatura'],['nuvens','Nuvens']],prefs.camadaWindy) +
        sel('pref-clima','Atualizar clima a cada',[['5','5 min'],['10','10 min'],['30','30 min'],['60','1 hora']],prefs.climaMin) + '</div>' +
      '<div class="panel pref-card"><h3>Limiares de alerta</h3><p>Níveis do modelo operacional que disparam alerta e interdição.</p>' +
        sel('pref-alerta','Alerta a partir de',[['40','40 cm'],['50','50 cm'],['60','60 cm']],prefs.limiarAlerta) +
        sel('pref-interdicao','Interdição a partir de',[['80','80 cm'],['90','90 cm'],['100','100 cm']],prefs.limiarInterdicao) +
        '<p style="margin-top:8px">Valores de referência da operação; a regra oficial continua a do sistema até o admin confirmar.</p></div>' +
      '<div class="panel pref-card"><h3>Meus dados</h3><p>Leve suas preferências para outro aparelho.</p>' +
        '<div class="pref-row"><span>Exportar preferências</span><button class="btn btn-outline" id="pref-export" type="button">Baixar JSON</button></div>' +
        '<div class="pref-row"><span>Importar preferências</span><label class="btn btn-outline" style="cursor:pointer">Escolher arquivo<input id="pref-import" type="file" accept="application/json" style="display:none"></label></div></div>' +
      '</div>';
    host.prepend(root);
    const bind = (id, key, isCheck) => { const el = document.getElementById(id); if (el) el.addEventListener('change', () => { prefs[key] = isCheck ? el.checked : el.value; apply(); }); };
    bind('pref-tema','tema'); bind('pref-densidade','densidade'); bind('pref-fonte','fonte');
    bind('pref-idioma','idioma'); bind('pref-unidade','unidadeNivel'); bind('pref-hora','formatoHora'); bind('pref-inicial','telaInicial');
    bind('pref-contraste','contraste',true); bind('pref-movimento','movimento',true);
    bind('pref-notif','notificacoes',true); bind('pref-som','alertasSonoros',true);
    bind('pref-camada','camadaMapa'); bind('pref-windy','camadaWindy'); bind('pref-clima','climaMin');
    bind('pref-alerta','limiarAlerta'); bind('pref-interdicao','limiarInterdicao');
    bind('pref-ticker','ticker',true); bind('pref-sidebar','sidebarRecolhida',true);
    const nome=document.getElementById('pref-nome'); if(nome) nome.addEventListener('input',()=>{prefs.nomeExibicao=nome.value;apply();});
    const exp=document.getElementById('pref-export'); if(exp) exp.onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(prefs,null,2)],{type:'application/json'}));a.download='sppm-preferencias.json';a.click();URL.revokeObjectURL(a.href);};
    const imp=document.getElementById('pref-import'); if(imp) imp.onchange=()=>{const f=imp.files[0];if(!f)return;f.text().then(t=>{try{prefs={...DEFAULTS,...JSON.parse(t)};apply();root.remove();render();}catch(e){alert('Arquivo de preferências inválido.');}});};
    root.querySelectorAll('.pref-swatch').forEach(b => b.onclick = () => {
      prefs.destaque = b.dataset.cor;
      root.querySelectorAll('.pref-swatch').forEach(x => x.classList.toggle('on', x === b)); apply();
    });
    document.getElementById('pref-reset').onclick = () => { prefs = { ...DEFAULTS }; apply(); root.remove(); render(); };
  }

  apply();
  document.addEventListener('click', e => {
    if (e.target.closest && e.target.closest('[data-target="view-config"]')) setTimeout(render, 80);
  });
  // Tela inicial preferida (após o login liberar o layout)
  if (prefs.telaInicial !== 'view-dashboard') {
    const t = setInterval(() => {
      const layout = document.getElementById('app-layout');
      if (layout && getComputedStyle(layout).display !== 'none') {
        clearInterval(t);
        document.querySelector('[data-target="' + prefs.telaInicial + '"]')?.click();
      }
    }, 600);
    setTimeout(() => clearInterval(t), 20000);
  }
})();
