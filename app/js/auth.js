// app/js/auth.js
import { auth, database, syncCloudToLocal, stopCloudSync } from './firebase.js';

export let currentUser = null;

export function initAuth() {
    auth.onAuthStateChanged(user => {
        if (user) {
            checkUserRole(user.email);
        } else {
            currentUser = null;
            stopCloudSync();
            showLogin(true);
        }
    });

    // BLINDAGEM DO FORMULÁRIO: Captura tanto o clique quanto a tecla ENTER
    const formLogin = document.getElementById('form-login');
    const btnLogin = document.getElementById('btn-login-submit');
    
    if(formLogin) {
        formLogin.addEventListener('submit', (e) => {
            e.preventDefault(); // <-- A MÁGICA: Impede a página de recarregar sozinha
            
            const email = document.getElementById('login-user').value.trim();
            const pass = document.getElementById('login-pass').value.trim();
            const errorMsg = document.getElementById('login-error');
            
            if(btnLogin) btnLogin.innerHTML = '<i class="ph ph-spinner" style="animation: spin 1s infinite;"></i> Autenticando...';
            if(errorMsg) errorMsg.style.display = 'none';
            
            auth.signInWithEmailAndPassword(email, pass)
                .catch(err => {
                    console.error("Erro no Auth do Firebase:", err);
                    if(errorMsg) {
                        errorMsg.innerText = "Acesso Negado. Credenciais inválidas.";
                        errorMsg.style.display = 'block';
                    }
                    if(btnLogin) btnLogin.innerHTML = 'Acessar Sistema';
                });
        });
    }

    // Lógica do botão Sair (Logout)
    const btnLogout = document.getElementById('btn-logout');
    if(btnLogout) {
        btnLogout.addEventListener('click', () => {
            stopCloudSync();
            localStorage.removeItem('sppm_v12_users');
            auth.signOut().then(() => {
                window.location.reload();
            });
        });
    }
}

function checkUserRole(email) {
    const cleanEmail = email.trim().toLowerCase();

    database.ref('sppm/users').once('value').then(snap => {
        const users = snap.val();
        let foundUser = null;
        
        if (users) {
            const usersArray = Array.isArray(users) ? users : Object.values(users);
            foundUser = usersArray.find(u => u.email && u.email.trim().toLowerCase() === cleanEmail);
        }

        if (foundUser) {
            applyLoginUI(foundUser);
        } else {
            auth.signOut();
            alert("Acesso Negado: O e-mail '" + cleanEmail + "' não possui permissões no SPPM OS.");
            const btnLogin = document.getElementById('btn-login-submit');
            if(btnLogin) btnLogin.innerHTML = 'Acessar Sistema';
        }
    }).catch(err => {
        // Sem atalho por cache: se não dá para confirmar a permissão no
        // servidor, o acesso não é concedido.
        console.warn("Não foi possível confirmar permissões:", err && err.code);
        auth.signOut();
        const errorMsg = document.getElementById('login-error');
        if (errorMsg) {
            errorMsg.innerText = "Não foi possível confirmar seu acesso. Verifique a conexão e tente novamente.";
            errorMsg.style.display = 'block';
        }
        const btnLogin = document.getElementById('btn-login-submit');
        if(btnLogin) btnLogin.innerHTML = 'Acessar Sistema';
    });
}

export function applyLoginUI(user) {
    currentUser = user;
    showLogin(false);
    
    const nameEl = document.getElementById('active-user-name');
    const roleEl = document.getElementById('active-user-role');
    if(nameEl) nameEl.innerText = user.name || 'Operador';
    if(roleEl) roleEl.innerText = user.role || 'Geral';
    
    const role = user.role ? user.role.toLowerCase() : '';
    const isAdmin = (role === 'admin' || role === 'cto');

    const adminElements = document.querySelectorAll('.admin-only');
    adminElements.forEach(el => {
        if (!isAdmin) { el.style.display = 'none'; return; }
        el.style.display = (el.tagName === 'TD' || el.tagName === 'TH') ? 'table-cell' : 'flex';
    });
    
    // Dados da nuvem só depois do login confirmado; a lista de usuários
    // só é sincronizada para administradores.
    syncCloudToLocal({ includeUsers: isAdmin }).catch(() => {});

    // Inicia a interface gráfica e o dashboard do ui.js
    if (typeof window.setupUI === 'function') {
        window.setupUI();
    } else {
        console.error("ERRO GRAVE: A função window.setupUI não foi encontrada. O arquivo ui.js falhou ao carregar.");
    }
}

function showLogin(show) {
    const loginScreen = document.getElementById('login-screen');
    const appLayout = document.getElementById('app-layout');
    
    if (loginScreen) loginScreen.style.display = show ? 'flex' : 'none';
    if (appLayout) appLayout.style.display = show ? 'none' : 'flex';
    
    // Desliga a tela preta de "Sincronizando com a Nuvem..."
    const loadingOverlay = document.getElementById('loading-overlay');
    if(loadingOverlay) loadingOverlay.style.display = 'none';
}
