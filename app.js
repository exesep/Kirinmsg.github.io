// app.js — ChatApp frontend logic
// Language: JavaScript | Runtime: Browser | Backend: PHP/MySQL @ localhost:3250

'use strict';

const API = '';   // same origin
let session      = localStorage.getItem('session') || '';
let currentUser  = null;
let currentChat  = null;  // { id, name, avatar, type, other_id }
let currentChannel = null;
let replyTo      = null;  // { id, sender_name, content }
let msgBeforeId  = null;  // for pagination
let loadingOlder = false;
let ws           = null;
let wsReconnectT = null;
let statusGroups = [];
let svGroupIdx   = 0;
let svStatusIdx  = 0;
let svTimer      = null;
let reelsData    = [];
let currentTab   = 'chats';
let typingTimer  = null;

// ─── UTILS ───────────────────────────────────────────────────────────────────

async function api(method, path, body = null, isForm = false) {
    const opts = {
        method,
        headers: { 'X-Session': session }
    };
    if (body && !isForm) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body);
    }
    if (isForm) opts.body = body;

    const res = await fetch(`${API}/api${path}`, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw data;
    return data;
}

function toast(msg, duration = 2500) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add('hidden'), duration);
}

function el(id) { return document.getElementById(id); }

function fmt_time(dt) {
    const d = new Date(dt);
    const now = new Date();
    const diff = now - d;
    if (diff < 86400000 && d.getDate() === now.getDate())
        return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    if (diff < 604800000)
        return ['Min','Sen','Sel','Rab','Kam','Jum','Sab'][d.getDay()];
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function fmt_full_time(dt) {
    return new Date(dt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function esc(str) {
    return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

function avatar_url(av, name = 'U') {
    return av && av !== 'default.png' ? av : `https://ui-avatars.com/api/?background=128C7E&color=fff&name=${encodeURIComponent(name)}&size=96`;
}

function closeModal(id) { el(id).classList.add('hidden'); }

// ─── AUTH — WA-style step flow ────────────────────────────────────────────────

const COUNTRIES = [
    { name: 'Indonesia',       flag: '🇮🇩', dial: '+62'  },
    { name: 'Malaysia',        flag: '🇲🇾', dial: '+60'  },
    { name: 'Singapore',       flag: '🇸🇬', dial: '+65'  },
    { name: 'Philippines',     flag: '🇵🇭', dial: '+63'  },
    { name: 'Thailand',        flag: '🇹🇭', dial: '+66'  },
    { name: 'Vietnam',         flag: '🇻🇳', dial: '+84'  },
    { name: 'India',           flag: '🇮🇳', dial: '+91'  },
    { name: 'United States',   flag: '🇺🇸', dial: '+1'   },
    { name: 'United Kingdom',  flag: '🇬🇧', dial: '+44'  },
    { name: 'Australia',       flag: '🇦🇺', dial: '+61'  },
    { name: 'Japan',           flag: '🇯🇵', dial: '+81'  },
    { name: 'South Korea',     flag: '🇰🇷', dial: '+82'  },
    { name: 'China',           flag: '🇨🇳', dial: '+86'  },
    { name: 'Germany',         flag: '🇩🇪', dial: '+49'  },
    { name: 'France',          flag: '🇫🇷', dial: '+33'  },
    { name: 'Netherlands',     flag: '🇳🇱', dial: '+31'  },
    { name: 'Saudi Arabia',    flag: '🇸🇦', dial: '+966' },
    { name: 'UAE',             flag: '🇦🇪', dial: '+971' },
    { name: 'Pakistan',        flag: '🇵🇰', dial: '+92'  },
    { name: 'Bangladesh',      flag: '🇧🇩', dial: '+880' },
    { name: 'Brazil',          flag: '🇧🇷', dial: '+55'  },
    { name: 'Mexico',          flag: '🇲🇽', dial: '+52'  },
    { name: 'Turkey',          flag: '🇹🇷', dial: '+90'  },
    { name: 'Nigeria',         flag: '🇳🇬', dial: '+234' },
    { name: 'Egypt',           flag: '🇪🇬', dial: '+20'  },
];

let selectedDial = '+62';
let selectedFlag = '🇮🇩';
let authPhoneNumber = ''; // full phone with dial code

// ── step navigation ──────────────────────────────────────────────────────────

function goStep(to) {
    const steps = document.querySelectorAll('.auth-step');
    const current = document.querySelector('.auth-step.active');
    const next    = el(`step-${to}`);
    if (!next || current === next) return;

    // direction: going back = slide from left, going forward = slide from right
    const stepOrder = ['splash','phone','password','register'];
    const fromIdx   = stepOrder.indexOf(current?.id?.replace('step-',''));
    const toIdx     = stepOrder.indexOf(to);
    const goBack    = toIdx < fromIdx;

    if (current) {
        current.classList.remove('active');
        current.style.transform = goBack ? 'translateX(60px)' : 'translateX(-60px)';
        current.style.opacity   = '0';
        current.style.pointerEvents = 'none';
        setTimeout(() => {
            current.style.transform = '';
            current.style.opacity   = '';
        }, 420);
    }

    next.style.transform   = goBack ? 'translateX(-60px)' : 'translateX(60px)';
    next.style.opacity     = '0';
    next.style.pointerEvents = 'none';

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            next.style.transform = '';
            next.style.opacity   = '';
            next.style.pointerEvents = '';
            next.classList.add('active');
        });
    });

    // clear errors
    ['phone-error','pw-error','reg-error'].forEach(id => {
        const e = el(id);
        if (e) { e.classList.add('hidden'); e.textContent = ''; }
    });
}

// ── country picker ───────────────────────────────────────────────────────────

function buildCountryList(filter = '') {
    const list = el('country-list');
    const f    = filter.toLowerCase();
    const rows = COUNTRIES
        .filter(c => !f || c.name.toLowerCase().includes(f) || c.dial.includes(f))
        .map(c => `
            <div class="country-item" onclick="selectCountry('${c.flag}','${c.dial}')">
                <span>${c.flag}</span>
                <span>${c.name}</span>
                <span class="dial">${c.dial}</span>
            </div>`).join('');
    list.innerHTML = rows || '<div class="country-item" style="color:var(--text-muted)">Tidak ditemukan</div>';
}

function toggleCountryPicker() {
    const picker = el('country-picker');
    const hidden = picker.classList.toggle('hidden');
    if (!hidden) {
        buildCountryList();
        el('country-search').focus();
    }
}

function filterCountries() {
    buildCountryList(el('country-search').value);
}

function selectCountry(flag, dial) {
    selectedFlag = flag;
    selectedDial = dial;
    el('flag').textContent      = flag;
    el('dial-code').textContent = dial;
    el('country-picker').classList.add('hidden');
    el('phone-input').focus();
}

// ── phone input ──────────────────────────────────────────────────────────────

function formatPhone(input) {
    // strip non-digits
    let v = input.value.replace(/\D/g, '');
    // remove leading 0 (for +62 style)
    if (selectedDial === '+62' && v.startsWith('0')) v = v.slice(1);
    input.value = v;
}

function phoneKey(e) {
    if (e.key === 'Enter') submitPhone();
}

function pwKey(e) {
    if (e.key === 'Enter') el('pw-input').closest('.auth-step').id === 'step-password'
        ? loginWithPhone()
        : null;
}

function showAuthError(elId, msg) {
    const e = el(elId);
    e.textContent = msg;
    e.classList.remove('hidden');
    // shake
    e.style.animation = 'none';
    requestAnimationFrame(() => { e.style.animation = ''; });
}

async function submitPhone() {
    const raw   = el('phone-input').value.trim().replace(/\D/g,'');
    if (!raw || raw.length < 5) {
        showAuthError('phone-error', 'Masukkan nomor HP yang valid');
        return;
    }
    authPhoneNumber = selectedDial + raw;
    setLoading(true);

    try {
        // check if phone exists → go to password, else register
        const res = await api('POST', '/auth/check-phone', { phone: authPhoneNumber }).catch(() => null);
        if (res && res.exists) {
            el('pw-sub').textContent = `Halo ${res.name}! Masukkan password untuk melanjutkan.`;
            goStep('password');
            setTimeout(() => el('pw-input').focus(), 450);
        } else {
            el('reg-phone-display').textContent = authPhoneNumber;
            el('reg-sub').innerHTML = `Nomor: <strong>${authPhoneNumber}</strong>`;
            goStep('register');
            setTimeout(() => el('reg-name-wa').focus(), 450);
        }
    } finally {
        setLoading(false);
    }
}

async function loginWithPhone() {
    const password = el('pw-input').value;
    if (!password) { showAuthError('pw-error', 'Masukkan password'); return; }

    setLoading(true);
    try {
        const data = await api('POST', '/auth/login', {
            username: authPhoneNumber,
            password,
        });
        session = data.token;
        localStorage.setItem('session', session);
        currentUser = data.user;
        await animateAuthOut();
        startApp();
    } catch (e) {
        showAuthError('pw-error', e.error || 'Password salah');
    } finally {
        setLoading(false);
    }
}

let usernameCheckTimer = null;
function checkUsername() {
    const u = el('reg-username-wa').value.trim();
    const status = el('username-status');
    clearTimeout(usernameCheckTimer);
    if (!u) { status.textContent = ''; return; }
    status.textContent = '…';
    usernameCheckTimer = setTimeout(async () => {
        try {
            const res = await api('GET', `/users/search?q=${encodeURIComponent(u)}`);
            const taken = res.some(r => r.username === u);
            status.textContent = taken ? '✗' : '✓';
            status.style.color = taken ? 'var(--danger)' : 'var(--accent)';
        } catch { status.textContent = ''; }
    }, 500);
}

async function registerWA() {
    const name  = el('reg-name-wa').value.trim();
    const uname = el('reg-username-wa').value.trim();
    const pw    = el('reg-pw-wa').value;
    const pw2   = el('reg-pw2-wa').value;

    if (!name)              return showAuthError('reg-error', 'Masukkan nama lengkap');
    if (!uname)             return showAuthError('reg-error', 'Masukkan username');
    if (pw.length < 6)      return showAuthError('reg-error', 'Password minimal 6 karakter');
    if (pw !== pw2)         return showAuthError('reg-error', 'Password tidak cocok');

    setLoading(true);
    try {
        const data = await api('POST', '/auth/register', {
            username:     uname,
            phone:        authPhoneNumber,
            display_name: name,
            password:     pw,
        });
        session = data.token;
        localStorage.setItem('session', session);
        currentUser = await api('GET', '/auth/me');
        await animateAuthOut();
        startApp();
    } catch (e) {
        showAuthError('reg-error', e.error || 'Registrasi gagal');
    } finally {
        setLoading(false);
    }
}

function setLoading(on) {
    el('auth-loading').classList.toggle('hidden', !on);
}

function animateAuthOut() {
    return new Promise(resolve => {
        const card = el('auth-card');
        card.style.transition = 'transform 0.4s cubic-bezier(0.4,0,0.2,1), opacity 0.4s ease';
        card.style.transform  = 'scale(0.92) translateY(20px)';
        card.style.opacity    = '0';
        setTimeout(resolve, 400);
    });
}

function togglePw(inputId, btn) {
    const inp = el(inputId);
    if (inp.type === 'password') {
        inp.type = 'text';
        btn.textContent = '🙈';
    } else {
        inp.type = 'password';
        btn.textContent = '👁';
    }
}

// ripple on wa-btn
document.addEventListener('click', e => {
    const btn = e.target.closest('.wa-btn');
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    btn.style.setProperty('--rx', ((e.clientX - rect.left) / rect.width * 100) + '%');
    btn.style.setProperty('--ry', ((e.clientY - rect.top) / rect.height * 100) + '%');
});

async function logout() {
    try { await api('POST', '/auth/logout'); } catch {}
    localStorage.removeItem('session');
    session = '';
    currentUser = null;
    ws && ws.close();
    el('app').classList.add('hidden');

    // reset auth card
    const card = el('auth-card');
    card.style.transition = 'none';
    card.style.transform  = '';
    card.style.opacity    = '';

    // reset steps
    document.querySelectorAll('.auth-step').forEach(s => {
        s.classList.remove('active');
        s.style.transform = '';
        s.style.opacity   = '';
    });
    el('step-splash').classList.add('active');
    el('phone-input').value = '';
    el('pw-input').value    = '';

    el('auth-screen').classList.remove('hidden');
    closeModal('settings-modal');
}

// ─── INTRO SPLASH ────────────────────────────────────────────────────────────

function runIntroSplash(then) {
    const splash = document.getElementById('intro-splash');
    if (!splash) { then(); return; }

    const TOTAL = 2800; // ms — cukup untuk semua animasi

    // failsafe: kalau setelah 5s masih stuck, paksa lanjut
    const failsafe = setTimeout(() => {
        splash.style.display = 'none';
        then();
    }, 5000);

    setTimeout(() => {
        splash.classList.add('fade-out');
        setTimeout(() => {
            clearTimeout(failsafe);
            splash.style.display = 'none';
            then();
        }, 600);
    }, TOTAL);
}

// ─── BOOT ────────────────────────────────────────────────────────────────────

async function boot() {
    runIntroSplash(async () => {
        // tampilkan auth dulu — dijamin tidak stuck
        el('auth-screen').classList.remove('hidden');

        if (!session) return;

        // coba auto-login, timeout 4s — kalau gagal (GitHub Pages/no backend) tetap di auth
        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 4000);
            const res = await fetch(`${API}/api/auth/me`, {
                headers: { 'X-Session': session },
                signal: controller.signal,
            });
            clearTimeout(timeout);
            if (res.ok) {
                currentUser = await res.json();
                startApp();
            } else {
                localStorage.removeItem('session');
            }
        } catch {
            // no backend (GitHub Pages) atau timeout — tetap di auth screen
            localStorage.removeItem('session');
        }
    });
}

function startApp() {
    el('auth-screen').classList.add('hidden');
    el('app').classList.remove('hidden');
    el('my-name').textContent = currentUser.display_name;
    el('my-avatar').src = avatar_url(currentUser.avatar, currentUser.display_name);
    loadChats();
    connectWS();
    setInterval(loadChats, 30000);
    initPill();
    // init E2E crypto
    if (KirimCrypto.isSupported()) {
        const pubKey = await KirimCrypto.init(currentUser.id);
        // upload public key to server so contacts can derive shared secret
        api('PUT', '/users/me', { public_key: pubKey }).catch(() => {});
    }
}

// ─── WEBSOCKET — Ratchet (ws://localhost:3251) ───────────────────────────────

let wsConnected   = false;
let wsBackoff     = 1000;   // ms, doubles on each fail up to 30s
let wsPingTimer   = null;
let pollingTimer  = null;

function connectWS() {
    clearTimeout(wsReconnectT);
    try {
        ws = new WebSocket(`ws://localhost:3251?session=${encodeURIComponent(session)}`);

        ws.onopen = () => {
            wsConnected = true;
            wsBackoff   = 1000;
            clearInterval(pollingTimer); // kill polling — WS handles it
            pollingTimer = null;
            console.log('[WS] connected');
            // keepalive ping every 25s (server timeout is 30s)
            wsPingTimer = setInterval(() => wsSend({ type: 'ping' }), 25000);
        };

        ws.onmessage = onWSMessage;

        ws.onclose = (evt) => {
            wsConnected = false;
            clearInterval(wsPingTimer);
            console.log(`[WS] closed (${evt.code}) — retry in ${wsBackoff}ms`);
            startPollingFallback();
            wsReconnectT = setTimeout(() => {
                wsBackoff = Math.min(wsBackoff * 2, 30000);
                connectWS();
            }, wsBackoff);
        };

        ws.onerror = () => {
            // onclose fires after onerror — handled there
        };

    } catch (e) {
        console.warn('[WS] unavailable — polling mode');
        startPollingFallback();
    }
}

function startPollingFallback() {
    if (pollingTimer) return;
    pollingTimer = setInterval(() => {
        if (currentChat) loadMessages(false);
        loadChats();
    }, 3000);
}

function onWSMessage(evt) {
    let msg;
    try { msg = JSON.parse(evt.data); } catch { return; }

    switch (msg.type) {

        case 'connected':
            // server sent our conversation list — nothing to do, already in DB
            break;

        case 'pong':
            break;

        case 'message': {
            const data = msg.data;
            if (!data) break;
            // show in open chat
            if (currentChat && data.conversation_id == currentChat.id) {
                appendMessage(data);
                scrollBottom();
                // send read receipt
                wsSend({ type: 'read', conversation_id: currentChat.id });
            } else {
                // flash unread in chat list
                toast(`💬 ${data.sender_name}: ${data.content?.substring(0,40) || '📷'}`, 3000);
            }
            loadChats();
            break;
        }

        case 'typing': {
            if (msg.user_id !== currentUser.id && currentChat && msg.conversation_id == currentChat.id) {
                showTyping();
            }
            break;
        }

        case 'read': {
            // update double-tick on our outgoing messages
            if (currentChat && msg.conversation_id == currentChat.id) {
                document.querySelectorAll('#messages-list .msg-row.out .msg-tick')
                        .forEach(el => el.style.color = '#53bdeb'); // blue ticks
            }
            break;
        }

        case 'presence': {
            // update online dot in chat list + header
            if (currentChat && currentChat.other_id == msg.user_id) {
                el('chat-status').textContent = msg.is_online ? 'Online' : 'Terakhir dilihat baru saja';
            }
            loadChats();
            break;
        }

        case 'error':
            console.warn('[WS] server error:', msg.message);
            break;
    }
}

function wsSend(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(obj));
    }
}

// typing throttle — send at most once per 2s
let typingLastSent = 0;
function throttleTyping(cid) {
    const now = Date.now();
    if (now - typingLastSent > 2000) {
        typingLastSent = now;
        wsSend({ type: 'typing', conversation_id: cid });
    }
}

// ─── NAVIGATION ──────────────────────────────────────────────────────────────

function switchNav(tab) {
    currentTab = tab;

    // update active button
    document.querySelectorAll('.glass-btn').forEach(b => b.classList.remove('active'));
    const activeBtn = document.querySelector(`.glass-btn[data-tab="${tab}"]`);
    if (activeBtn) activeBtn.classList.add('active');

    // show/hide tab panels
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
    const panel = el(`tab-${tab}`);
    if (panel) panel.classList.remove('hidden');

    // animate pill
    movePill(activeBtn);

    if (tab === 'status')   loadStatus();
    if (tab === 'reels')    loadReelsSidebar();
    if (tab === 'channels') loadChannels();
}

function movePill(btn) {
    const pill = el('glass-pill');
    const nav  = document.querySelector('.glass-nav');
    if (!pill || !btn || !nav) return;

    const navRect = nav.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();

    pill.style.left  = (btnRect.left - navRect.left) + 'px';
    pill.style.width = btnRect.width + 'px';
}

// init pill position on load
function initPill() {
    const activeBtn = document.querySelector('.glass-btn.active');
    if (activeBtn) {
        // wait for layout paint
        requestAnimationFrame(() => {
            const pill = el('glass-pill');
            if (pill) pill.style.transition = 'none'; // no anim on first paint
            movePill(activeBtn);
            requestAnimationFrame(() => {
                if (pill) pill.style.transition = '';  // restore
            });
        });
    }
}

// ─── CHATS ───────────────────────────────────────────────────────────────────

async function loadChats() {
    const list = await api('GET', '/chats').catch(() => []);
    const container = el('chat-list');
    let totalUnread = 0;

    container.innerHTML = list.map(c => {
        const name   = c.type === 'private' ? (c.other_name || 'Unknown') : c.name;
        const avSrc  = avatar_url(c.type === 'private' ? c.other_avatar : c.avatar, name);
        const online = c.type === 'private' && c.other_online;
        const unread = c.unread > 0;
        totalUnread += c.unread || 0;
        const preview = c.last_message_type === 'image' ? '📷 Foto'
                      : c.last_message_type === 'video' ? '🎥 Video'
                      : esc(c.last_message || '');

        return `
        <div class="chat-item ${currentChat?.id == c.id ? 'active' : ''}"
             onclick="openChat(${c.id}, '${esc(name)}', '${avSrc}', '${c.type}', ${c.other_id || 0})">
          <div class="avatar-wrap">
            <img src="${avSrc}" class="avatar" onerror="this.src='${avatar_url(null,name)}'" />
            ${online ? '<span class="online-dot"></span>' : ''}
          </div>
          <div class="chat-item-info">
            <div class="chat-item-top">
              <span class="chat-item-name">${esc(name)}</span>
              <span class="chat-item-time">${c.last_message_time ? fmt_time(c.last_message_time) : ''}</span>
            </div>
            <div class="chat-item-bottom">
              <span class="chat-item-preview">${preview}</span>
              ${unread ? `<span class="unread-count">${c.unread}</span>` : ''}
            </div>
          </div>
        </div>`;
    }).join('');

    // update badge
    const badge = el('unread-badge');
    if (totalUnread > 0) {
        badge.textContent = totalUnread > 99 ? '99+' : totalUnread;
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }
}

async function openChat(id, name, avSrc, type, otherId) {
    currentChat = { id, name, avatar: avSrc, type, other_id: otherId };
    replyTo = null;
    msgBeforeId = null;

    // hide other views
    el('status-viewer').classList.add('hidden');
    el('reels-viewer').classList.add('hidden');
    el('channel-viewer').classList.add('hidden');

    el('empty-state').classList.add('hidden');
    el('chat-view').classList.remove('hidden');
    el('chat-name').textContent = name;
    el('chat-avatar').src = avSrc;
    el('chat-status').textContent = type === 'group' ? 'Grup' : 'Ketuk untuk info';
    el('app').classList.add('chat-open');

    // mark active
    document.querySelectorAll('.chat-item').forEach(i => i.classList.remove('active'));
    event?.currentTarget?.classList.add('active');

    el('messages-list').innerHTML = '<div class="typing-indicator"><div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div></div>';

    // E2E: fetch other user's public key and set up shared AES session
    if (otherId && KirimCrypto.isSupported()) {
        try {
            const other = await api('GET', `/users/${otherId}`);
            if (other.public_key) {
                await KirimCrypto.setupConversation(id, other.public_key);
            }
        } catch {}
    }

    await loadMessages(true);
}

async function loadMessages(initial = false) {
    if (!currentChat) return;
    if (loadingOlder && !initial) return;

    const param = initial ? '' : (msgBeforeId ? `?before=${msgBeforeId}` : '');
    const msgs = await api('GET', `/messages/${currentChat.id}${param}`).catch(() => []);

    const list = el('messages-list');

    if (initial) {
        list.innerHTML = '';
        await renderMessages(msgs, list, true);
        scrollBottom();
        if (msgs.length) msgBeforeId = msgs[0].id;
    } else {
        // just refresh, deduplicate
        const existing = new Set([...list.querySelectorAll('.msg-row')].map(r => r.dataset.id));
        const newMsgs = msgs.filter(m => !existing.has(String(m.id)));
        if (newMsgs.length) {
            await renderMessages(newMsgs, list, false);
            scrollBottom();
        }
    }

    loadChats();
}

async function renderMessages(msgs, container, showE2EBar = false) {
    let lastDate = null;

    if (showE2EBar && KirimCrypto.isSupported()) {
        const e2eReady = KirimCrypto.isReady(currentChat?.id);
        container.insertAdjacentHTML('beforeend', `
            <div class="msg-e2e-bar">
                ${e2eReady
                    ? '🔒 Pesan dalam percakapan ini <span>dienkripsi end-to-end</span>. Hanya kamu & penerima yang bisa membaca.'
                    : '🔓 Enkripsi end-to-end belum aktif — kunci penerima belum tersedia.'}
            </div>`);
    }

    for (const msg of msgs) {
        const d = new Date(msg.created_at);
        const dateStr = d.toLocaleDateString('id-ID', { weekday:'long', day:'numeric', month:'long' });
        if (dateStr !== lastDate) {
            container.insertAdjacentHTML('beforeend', `
                <div class="date-divider"><span>${dateStr}</span></div>`);
            lastDate = dateStr;
        }
        const existing = container.querySelector(`[data-id="${msg.id}"]`);
        if (!existing) {
            const plain = await decryptContent(msg);
            container.insertAdjacentHTML('beforeend', buildMsgHTML(msg, plain));
        }
    }
}

async function decryptContent(msg) {
    if (!msg.content) return msg.content;
    if (msg.is_encrypted && KirimCrypto.isSupported()) {
        return await KirimCrypto.decryptMsg(currentChat?.id, msg.content, true);
    }
    return msg.content;
}

function buildMsgHTML(msg, plainContent) {
    const isOut  = msg.sender_id == currentUser.id;
    const dir    = isOut ? 'out' : 'in';
    const time   = fmt_full_time(msg.created_at);
    const tick   = isOut ? '✓✓' : '';
    const encDot = msg.is_encrypted ? '<span class="msg-enc-dot"></span>' : '';

    if (msg.is_deleted) {
        return `<div class="msg-row ${dir}" data-id="${msg.id}">
            <div class="msg-bubble ${dir}"><span class="msg-deleted">🚫 Pesan dihapus</span></div></div>`;
    }

    let replyHTML = '';
    if (msg.reply_to && msg.reply_content) {
        replyHTML = `<div class="msg-reply-ref">
            <strong>${esc(msg.reply_sender)}</strong>
            ${esc(msg.reply_content?.substring(0,60))}
        </div>`;
    }

    const displayContent = plainContent ?? msg.content;

    let bodyHTML = '';
    if (msg.type === 'image') {
        bodyHTML = `<img src="${esc(msg.file_path)}" class="msg-image" onclick="viewImg('${esc(msg.file_path)}')" />`;
        if (displayContent) bodyHTML += `<div class="msg-text">${esc(displayContent)}</div>`;
    } else if (msg.type === 'video') {
        bodyHTML = `<video src="${esc(msg.file_path)}" class="msg-video" controls></video>`;
    } else {
        bodyHTML = `<div class="msg-text">${encDot}${esc(displayContent)}</div>`;
    }

    return `
    <div class="msg-row ${dir}" data-id="${msg.id}"
         oncontextmenu="showMsgMenu(event, ${msg.id}, ${isOut}, '${esc(displayContent)}', '${esc(msg.sender_name)}')">
      <div class="msg-bubble ${dir}">
        ${!isOut && currentChat?.type === 'group' ? `<div class="msg-sender">${esc(msg.sender_name)}</div>` : ''}
        ${replyHTML}
        ${bodyHTML}
        <div class="msg-time">${time} <span class="msg-tick">${tick}</span></div>
      </div>
    </div>`;
}

function scrollBottom() {
    const c = el('messages-container');
    c.scrollTop = c.scrollHeight;
}

function handleMsgScroll() {
    const c = el('messages-container');
    if (c.scrollTop < 60 && !loadingOlder && msgBeforeId) {
        loadOlderMessages();
    }
}

async function loadOlderMessages() {
    if (!currentChat || !msgBeforeId) return;
    loadingOlder = true;
    const container = el('messages-container');
    const prevH = container.scrollHeight;

    const msgs = await api('GET', `/messages/${currentChat.id}?before=${msgBeforeId}&limit=30`).catch(() => []);
    if (msgs.length) {
        const list = el('messages-list');
        const frag = document.createElement('div');
        renderMessages(msgs, frag);
        list.insertBefore(frag, list.firstChild);
        container.scrollTop = container.scrollHeight - prevH;
        msgBeforeId = msgs[0].id;
    }
    loadingOlder = false;
}

function appendMessage(msg) {
    const list = el('messages-list');
    if (list.querySelector(`[data-id="${msg.id}"]`)) return;
    list.insertAdjacentHTML('beforeend', buildMsgHTML(msg));
}

async function sendMessage() {
    if (!currentChat) return;
    const input = el('msg-input');
    const content = input.textContent.trim();
    if (!content) return;

    input.textContent = '';

    // E2E encrypt if session ready
    let sendContent  = content;
    let isEncrypted  = false;
    if (KirimCrypto.isSupported() && KirimCrypto.isReady(currentChat.id)) {
        const enc = await KirimCrypto.encryptMsg(currentChat.id, content);
        sendContent = enc.text;
        isEncrypted = enc.encrypted;
    }

    const body = {
        conversation_id: currentChat.id,
        type: 'text',
        content: sendContent,
        is_encrypted: isEncrypted ? 1 : 0,
        reply_to: replyTo?.id || null,
    };

    try {
        if (wsConnected) {
            // send via WS — server persists + broadcasts
            wsSend({
                type:            'message',
                conversation_id: currentChat.id,
                content:         content,
                msg_type:        'text',
                reply_to:        replyTo?.id || null,
            });
            // optimistic: show immediately
            appendMessage({
                id:           Date.now(), // temp id
                conversation_id: currentChat.id,
                sender_id:    currentUser.id,
                sender_name:  currentUser.display_name,
                sender_avatar:currentUser.avatar,
                type:         'text',
                content:      content,
                created_at:   new Date().toISOString(),
                is_deleted:   0,
                reply_to:     replyTo?.id || null,
                reply_content:replyTo?.content || null,
                reply_sender: replyTo?.sender_name || null,
            });
            scrollBottom();
            cancelReply();
            setTimeout(loadChats, 300);
        } else {
            // fallback: REST
            const msg = await api('POST', '/messages', body);
            appendMessage(msg);
            scrollBottom();
            cancelReply();
            loadChats();
        }
    } catch (e) {
        toast('Gagal kirim pesan');
    }
}

function handleInputKey(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
}

function handleTyping() {
    if (!currentChat) return;
    throttleTyping(currentChat.id);
}

let typingVisible = false;
let typingHideTimer = null;

function showTyping() {
    if (!currentChat) return;
    if (!typingVisible) {
        typingVisible = true;
        const list = el('messages-list');
        const existing = list.querySelector('.typing-indicator-bubble');
        if (!existing) {
            list.insertAdjacentHTML('beforeend', `
                <div class="msg-row in typing-indicator-bubble">
                    <div class="msg-bubble in">
                        <div class="typing-indicator">
                            <div class="typing-dot"></div>
                            <div class="typing-dot"></div>
                            <div class="typing-dot"></div>
                        </div>
                    </div>
                </div>`);
            scrollBottom();
        }
    }
    clearTimeout(typingHideTimer);
    typingHideTimer = setTimeout(() => {
        typingVisible = false;
        el('messages-list')?.querySelector('.typing-indicator-bubble')?.remove();
    }, 3000);
}

// ─── FILE UPLOAD ──────────────────────────────────────────────────────────────

function triggerAttach() { el('file-input').click(); }

async function handleFileUpload() {
    const file = el('file-input').files[0];
    if (!file || !currentChat) return;

    const isVideo = file.type.startsWith('video/');
    const uploadType = isVideo ? 'reels' : 'media';

    const fd = new FormData();
    fd.append('file', file);

    try {
        toast('Mengunggah...');
        const res = await api('POST', `/upload/${uploadType}`, fd, true);
        const msgType = isVideo ? 'video' : 'image';

        const msg = await api('POST', '/messages', {
            conversation_id: currentChat.id,
            type: msgType,
            file_path: res.url,
            content: null,
        });
        appendMessage(msg);
        scrollBottom();
    } catch {
        toast('Gagal upload');
    }
}

// ─── REPLY ───────────────────────────────────────────────────────────────────

function setReply(id, name, content) {
    replyTo = { id, sender_name: name, content };
    el('reply-name').textContent = name;
    el('reply-text').textContent = content?.substring(0, 80) || '';
    el('reply-preview').classList.remove('hidden');
    el('msg-input').focus();
}

function cancelReply() {
    replyTo = null;
    el('reply-preview').classList.add('hidden');
}

// ─── MSG CONTEXT MENU ────────────────────────────────────────────────────────

let _ctxTarget = null;

function showMsgMenu(evt, msgId, isOwn, content, senderName) {
    evt.preventDefault();
    closeMsgMenu();
    _ctxTarget = msgId;

    const menu = document.createElement('div');
    menu.className = 'msg-context';
    menu.id = 'msg-context';
    menu.style.top  = evt.clientY + 'px';
    menu.style.left = Math.min(evt.clientX, window.innerWidth - 180) + 'px';

    menu.innerHTML = `
        <button onclick="setReply(${msgId},'${esc(senderName)}','${esc(content)}');closeMsgMenu()">Balas</button>
        <button onclick="navigator.clipboard.writeText('${esc(content)}');closeMsgMenu();toast('Disalin')">Salin</button>
        ${isOwn ? `<button onclick="deleteMsg(${msgId})" style="color:var(--danger)">Hapus</button>` : ''}
    `;
    document.body.appendChild(menu);
    setTimeout(() => document.addEventListener('click', closeMsgMenu, { once: true }), 10);
}

function closeMsgMenu() {
    document.getElementById('msg-context')?.remove();
}

async function deleteMsg(id) {
    closeMsgMenu();
    try {
        await api('DELETE', `/messages/${id}`);
        const row = el('messages-list').querySelector(`[data-id="${id}"]`);
        if (row) row.querySelector('.msg-bubble').innerHTML = '<span class="msg-deleted">🚫 Pesan dihapus</span>';
    } catch {
        toast('Gagal hapus');
    }
}

function viewImg(url) {
    window.open(url, '_blank');
}

// ─── CHAT CONTROLS ───────────────────────────────────────────────────────────

function closeChatView() {
    currentChat = null;
    el('chat-view').classList.add('hidden');
    el('empty-state').classList.remove('hidden');
    el('app').classList.remove('chat-open');
    document.querySelectorAll('.chat-item').forEach(i => i.classList.remove('active'));
}

function toggleChatMenu() {
    el('chat-menu').classList.toggle('hidden');
}

function showChatInfo() {
    el('chat-menu').classList.add('hidden');
    // simple: show user profile toast
    toast(`${currentChat?.name}`);
}

async function clearChat() {
    el('chat-menu').classList.add('hidden');
    // just clear UI
    el('messages-list').innerHTML = '';
    toast('Chat dibersihkan');
}

// ─── SEARCH ──────────────────────────────────────────────────────────────────

let searchTimer = null;

function showSearch() {
    el('search-bar').classList.toggle('hidden');
    el('search-input').focus();
}

function searchUsers() {
    const q = el('search-input').value.trim();
    clearTimeout(searchTimer);
    if (q.length < 2) { el('search-results').innerHTML = ''; return; }
    searchTimer = setTimeout(async () => {
        const users = await api('GET', `/users/search?q=${encodeURIComponent(q)}`).catch(() => []);
        el('search-results').innerHTML = users.map(u => `
            <div class="search-result-item" onclick="startChatWith(${u.id}, '${esc(u.display_name)}', '${avatar_url(u.avatar, u.display_name)}')">
                <img src="${avatar_url(u.avatar, u.display_name)}" class="avatar-sm" />
                <div>
                    <div class="name">${esc(u.display_name)}</div>
                    <div class="sub">@${esc(u.username)}</div>
                </div>
            </div>`).join('');
    }, 300);
}

async function startChatWith(userId, name, avSrc) {
    el('search-bar').classList.add('hidden');
    el('search-results').innerHTML = '';
    el('search-input').value = '';
    try {
        const res = await api('POST', '/chats', { user_id: userId });
        await loadChats();
        openChat(res.id, name, avSrc, 'private', userId);
    } catch (e) {
        toast('Gagal buka chat');
    }
}

function newChat() { el('new-chat-modal').classList.remove('hidden'); }

let ncTimer = null;
function searchNewChat() {
    const q = el('nc-search').value.trim();
    clearTimeout(ncTimer);
    if (q.length < 2) { el('nc-results').innerHTML = ''; return; }
    ncTimer = setTimeout(async () => {
        const users = await api('GET', `/users/search?q=${encodeURIComponent(q)}`).catch(() => []);
        el('nc-results').innerHTML = users.map(u => `
            <div class="search-result-item" onclick="startChatWith(${u.id}, '${esc(u.display_name)}', '${avatar_url(u.avatar, u.display_name)}');closeModal('new-chat-modal')">
                <img src="${avatar_url(u.avatar, u.display_name)}" class="avatar-sm" />
                <div>
                    <div class="name">${esc(u.display_name)}</div>
                    <div class="sub">@${esc(u.username)}</div>
                </div>
            </div>`).join('');
    }, 300);
}

// ─── STATUS ──────────────────────────────────────────────────────────────────

async function loadStatus() {
    statusGroups = await api('GET', '/status').catch(() => []);
    const list = el('status-list');
    list.innerHTML = statusGroups.map((grp, gi) => {
        const allSeen = grp.statuses.every(s => s.viewed_by_me);
        return `
        <div class="status-item" onclick="openStatusViewer(${gi})">
            <div class="status-ring ${allSeen ? 'seen' : 'unseen'}">
                <img src="${avatar_url(grp.avatar, grp.display_name)}" />
            </div>
            <div class="status-item-info">
                <div class="name">${esc(grp.display_name)}</div>
                <div class="time">${grp.statuses.length} status · ${fmt_time(grp.statuses[0].created_at)}</div>
            </div>
        </div>`;
    }).join('');
}

function openStatusViewer(groupIdx, statusIdx = 0) {
    svGroupIdx  = groupIdx;
    svStatusIdx = statusIdx;
    el('status-viewer').classList.remove('hidden');
    renderStatusView();
}

function renderStatusView() {
    clearTimeout(svTimer);
    const grp = statusGroups[svGroupIdx];
    if (!grp) { closeStatus(); return; }
    const st = grp.statuses[svStatusIdx];
    if (!st) { nextStatusGroup(); return; }

    el('sv-avatar').src = avatar_url(grp.avatar, grp.display_name);
    el('sv-name').textContent = grp.display_name;
    el('sv-time').textContent = fmt_full_time(st.created_at);

    // progress bar
    const bar = el('status-progress-bar');
    bar.innerHTML = grp.statuses.map((_, i) => {
        const done = i < svStatusIdx;
        const active = i === svStatusIdx;
        return `<div class="status-seg">
            <div class="status-seg-fill" style="width:${done ? 100 : 0}%;transition:width ${active ? 5 : 0}s linear"></div>
        </div>`;
    }).join('');

    // start fill animation
    setTimeout(() => {
        const fills = bar.querySelectorAll('.status-seg-fill');
        if (fills[svStatusIdx]) fills[svStatusIdx].style.width = '100%';
    }, 50);

    // content
    const content = el('status-content');
    if (st.type === 'image') {
        content.innerHTML = `<img src="${esc(st.file_path)}" style="max-width:100%;max-height:80vh;object-fit:contain" />`;
    } else if (st.type === 'video') {
        content.innerHTML = `<video src="${esc(st.file_path)}" autoplay loop style="max-width:100%;max-height:80vh"></video>`;
    } else {
        content.innerHTML = `<div class="status-text-display" style="background:${esc(st.bg_color)};width:100%;height:100%;min-height:60vh">${esc(st.content)}</div>`;
    }

    // view count for own statuses
    const viewInfo = el('status-view-info');
    if (grp.is_mine) {
        viewInfo.classList.remove('hidden');
        el('sv-count').textContent = `${st.view_count} dilihat`;
    } else {
        viewInfo.classList.add('hidden');
        api('POST', `/status/view/${st.id}`).catch(() => {});
    }

    svTimer = setTimeout(nextStatus, 5000);
}

function nextStatus() {
    clearTimeout(svTimer);
    const grp = statusGroups[svGroupIdx];
    if (!grp) return;
    if (svStatusIdx < grp.statuses.length - 1) {
        svStatusIdx++;
        renderStatusView();
    } else {
        nextStatusGroup();
    }
}

function prevStatus() {
    clearTimeout(svTimer);
    if (svStatusIdx > 0) { svStatusIdx--; renderStatusView(); }
    else if (svGroupIdx > 0) { svGroupIdx--; svStatusIdx = statusGroups[svGroupIdx].statuses.length - 1; renderStatusView(); }
}

function nextStatusGroup() {
    clearTimeout(svTimer);
    if (svGroupIdx < statusGroups.length - 1) { svGroupIdx++; svStatusIdx = 0; renderStatusView(); }
    else closeStatus();
}

function closeStatus() {
    clearTimeout(svTimer);
    el('status-viewer').classList.add('hidden');
}

// STATUS COMPOSE
let statusBg = '#128C7E';
let statusMediaFile = null;

function showAddStatus() { el('status-modal').classList.remove('hidden'); }
function setStatusBg(color) {
    statusBg = color;
    el('status-bg-preview').style.background = color;
}
function triggerStatusMedia() { el('status-media-input').click(); }

async function uploadStatusMedia() {
    const file = el('status-media-input').files[0];
    if (!file) return;
    statusMediaFile = file;
    const url = URL.createObjectURL(file);
    const isVid = file.type.startsWith('video/');
    el('status-bg-preview').innerHTML = isVid
        ? `<video src="${url}" style="max-width:100%;max-height:200px;" controls></video>`
        : `<img src="${url}" style="max-width:100%;max-height:200px;border-radius:8px" />`;
}

async function postStatus() {
    const textEl = el('status-compose-text');
    const content = textEl.textContent.trim();
    let body = { type: 'text', content, bg_color: statusBg };

    try {
        if (statusMediaFile) {
            toast('Mengunggah...');
            const fd = new FormData();
            fd.append('file', statusMediaFile);
            const res = await api('POST', '/upload/status', fd, true);
            const isVid = statusMediaFile.type.startsWith('video/');
            body = { type: isVid ? 'video' : 'image', file_path: res.url, content };
        }

        await api('POST', '/status', body);
        closeModal('status-modal');
        textEl.textContent = '';
        statusMediaFile = null;
        el('status-bg-preview').innerHTML = `<div id="status-compose-text" contenteditable="true" data-placeholder="Ketik status..." class="status-text-input"></div>`;
        toast('Status dibagikan!');
        await loadStatus();
    } catch {
        toast('Gagal bagikan status');
    }
}

// ─── REELS ───────────────────────────────────────────────────────────────────

async function loadReelsSidebar() {
    reelsData = await api('GET', '/reels').catch(() => []);
    el('reels-sidebar').innerHTML = `
        <button class="upload-reel-btn" onclick="triggerReelUpload()" title="Upload Reel">+</button>
        <input type="file" id="reel-upload-input" class="hidden" accept="video/*" onchange="uploadReel()" />
        ${reelsData.map((r, i) => `
        <div class="reels-preview-item" onclick="openReelsViewer(${i})">
            <div class="reel-thumb" style="background:#${Math.floor(Math.random()*0xffffff).toString(16).padStart(6,'0')}; display:flex;align-items:center;justify-content:center;font-size:24px">🎬</div>
            <div class="reel-info">
                <div class="name">${esc(r.display_name)}</div>
                <div class="meta">👁 ${r.views} · ❤️ ${r.like_count} · 💬 ${r.comment_count}</div>
                <div class="meta">${r.caption ? esc(r.caption.substring(0,40)) : ''}</div>
            </div>
        </div>`).join('')}
    `;
}

function openReelsViewer(startIdx = 0) {
    if (!reelsData.length) return;
    const viewer = el('reels-viewer');
    viewer.classList.remove('hidden');

    viewer.innerHTML = `
        <button class="icon-btn light reel-close" onclick="closeReels()">✕</button>
        ${reelsData.map((r, i) => `
        <div class="reel-slide" id="reel-${i}" data-id="${r.id}">
            <video src="${esc(r.file_path)}" loop playsinline preload="none" ${i === startIdx ? 'autoplay' : ''}
                   style="width:100%;height:100%;object-fit:cover;position:absolute"></video>
            <div class="reel-overlay">
                <div class="reel-user">
                    <img src="${avatar_url(r.avatar, r.display_name)}" class="avatar-sm" />
                    <span class="reel-username">${esc(r.display_name)}</span>
                </div>
                ${r.caption ? `<div class="reel-caption">${esc(r.caption)}</div>` : ''}
            </div>
            <div class="reel-actions">
                <button class="reel-action-btn" onclick="toggleReelLike(${r.id}, this)">
                    ${r.liked_by_me ? '❤️' : '🤍'}
                    <span>${r.like_count}</span>
                </button>
                <button class="reel-action-btn" onclick="showReelComments(${r.id})">
                    💬<span>${r.comment_count}</span>
                </button>
                <button class="reel-action-btn">↗️<span>Bagikan</span></button>
            </div>
        </div>`).join('')}
    `;

    // scroll to startIdx
    const targetSlide = document.getElementById(`reel-${startIdx}`);
    if (targetSlide) targetSlide.scrollIntoView();

    // IntersectionObserver: autoplay visible
    const obs = new IntersectionObserver(entries => {
        entries.forEach(e => {
            const vid = e.target.querySelector('video');
            if (!vid) return;
            if (e.isIntersecting) { vid.play(); /* view count */ }
            else vid.pause();
        });
    }, { threshold: 0.7 });

    viewer.querySelectorAll('.reel-slide').forEach(s => obs.observe(s));
}

function closeReels() {
    el('reels-viewer').classList.add('hidden');
    el('reels-viewer').querySelectorAll('video').forEach(v => v.pause());
}

async function toggleReelLike(reelId, btn) {
    try {
        const res = await api('POST', `/reels/${reelId}/like`);
        const countEl = btn.querySelector('span');
        const count = parseInt(countEl.textContent) || 0;
        btn.childNodes[0].textContent = res.liked ? '❤️' : '🤍';
        countEl.textContent = res.liked ? count + 1 : count - 1;
    } catch {}
}

async function showReelComments(reelId) {
    const comments = await api('GET', `/reels/${reelId}/comments`).catch(() => []);
    const content = comments.map(c =>
        `<div style="padding:8px 0;border-bottom:1px solid var(--border)">
            <strong>${esc(c.display_name)}</strong> <span style="color:var(--text-secondary);font-size:13px">${esc(c.content)}</span>
         </div>`
    ).join('') || '<p style="color:var(--text-secondary)">Belum ada komentar</p>';

    // simple inline overlay
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;bottom:0;left:0;right:0;background:var(--bg-secondary);border-radius:16px 16px 0 0;padding:20px;max-height:60vh;overflow-y:auto;z-index:200';
    overlay.innerHTML = `
        <div style="display:flex;justify-content:space-between;margin-bottom:12px">
            <strong>Komentar</strong>
            <button onclick="this.parentElement.parentElement.remove()" style="background:none;border:none;color:var(--text-primary);cursor:pointer">✕</button>
        </div>
        ${content}
        <div style="display:flex;gap:8px;margin-top:12px">
            <input id="reel-comment-input" type="text" placeholder="Tulis komentar..." style="flex:1;padding:10px;background:var(--bg-input);border:none;border-radius:20px;color:var(--text-primary);outline:none" />
            <button onclick="submitReelComment(${reelId})" style="background:var(--accent);border:none;color:#fff;padding:10px 16px;border-radius:20px;cursor:pointer">Kirim</button>
        </div>`;
    document.body.appendChild(overlay);
}

async function submitReelComment(reelId) {
    const input = document.getElementById('reel-comment-input');
    if (!input || !input.value.trim()) return;
    await api('POST', `/reels/${reelId}/comments`, { content: input.value.trim() }).catch(() => {});
    input.value = '';
    toast('Komentar dikirim');
}

function triggerReelUpload() { el('reel-upload-input').click(); }

async function uploadReel() {
    const file = el('reel-upload-input').files[0];
    if (!file) return;
    toast('Mengunggah reel...');
    const fd = new FormData();
    fd.append('file', file);
    try {
        const res = await api('POST', '/upload/reels', fd, true);
        const caption = prompt('Caption (opsional):') || '';
        await api('POST', '/reels', { file_path: res.url, caption });
        toast('Reel diupload!');
        loadReelsSidebar();
    } catch {
        toast('Gagal upload reel');
    }
}

// ─── CHANNELS ────────────────────────────────────────────────────────────────

async function loadChannels() {
    const channels = await api('GET', '/channels').catch(() => []);
    el('channels-list').innerHTML = channels.map(ch => `
        <div class="channel-item" onclick="openChannel(${ch.id}, '${esc(ch.name)}', ${ch.is_subscribed})">
            <div class="ch-icon">${ch.name.charAt(0).toUpperCase()}</div>
            <div class="ch-info">
                <div class="ch-name">${esc(ch.name)}</div>
                <div class="ch-desc">${ch.sub_count} pengikut${ch.description ? ' · ' + esc(ch.description.substring(0,30)) : ''}</div>
            </div>
            ${ch.is_subscribed ? '<span style="color:var(--accent);font-size:12px">✓</span>' : ''}
        </div>`).join('');
}

async function openChannel(id, name, isSubscribed) {
    currentChannel = { id, name, subscribed: !!isSubscribed };
    el('status-viewer').classList.add('hidden');
    el('reels-viewer').classList.add('hidden');
    el('chat-view').classList.add('hidden');
    el('empty-state').classList.add('hidden');
    el('channel-viewer').classList.remove('hidden');
    el('ch-name').textContent = name;

    const ch = await api('GET', `/channels/${id}`).catch(() => null);
    if (ch) {
        el('ch-sub-count').textContent = `${ch.sub_count} pengikut`;
        el('ch-sub-btn').textContent = ch.is_subscribed ? 'Berhenti' : 'Ikuti';
        currentChannel.subscribed = !!ch.is_subscribed;
    }

    const posts = await api('GET', `/channels/${id}/posts`).catch(() => []);
    el('channel-posts').innerHTML = posts.length ? posts.map(p => `
        <div class="channel-post">
            <div class="ch-post-content">${esc(p.content || '')}</div>
            ${p.file_path ? `<img src="${esc(p.file_path)}" style="max-width:100%;border-radius:8px;margin-top:8px" />` : ''}
            <div class="ch-post-meta">${fmt_time(p.created_at)} · 👁 ${p.views}</div>
        </div>`) .join('')
        : '<p style="padding:20px;color:var(--text-secondary)">Belum ada postingan</p>';
}

async function toggleSubscribe() {
    if (!currentChannel) return;
    try {
        const res = await api('POST', `/channels/${currentChannel.id}/subscribe`);
        currentChannel.subscribed = res.subscribed;
        el('ch-sub-btn').textContent = res.subscribed ? 'Berhenti' : 'Ikuti';
        toast(res.subscribed ? 'Mengikuti saluran' : 'Berhenti mengikuti');
        loadChannels();
    } catch {
        toast('Gagal');
    }
}

function closeChannelView() {
    currentChannel = null;
    el('channel-viewer').classList.add('hidden');
    el('empty-state').classList.remove('hidden');
}

function showCreateChannel() { el('channel-modal').classList.remove('hidden'); }

async function createChannel() {
    const name = el('ch-new-name').value.trim();
    const desc = el('ch-new-desc').value.trim();
    if (!name) { toast('Nama wajib diisi'); return; }
    try {
        await api('POST', '/channels', { name, description: desc });
        closeModal('channel-modal');
        el('ch-new-name').value = '';
        el('ch-new-desc').value = '';
        toast('Saluran dibuat!');
        loadChannels();
    } catch {
        toast('Gagal buat saluran');
    }
}

// ─── SETTINGS ────────────────────────────────────────────────────────────────

function showSettings() {
    el('settings-name').value     = currentUser.display_name;
    el('settings-bio').value      = currentUser.bio || '';
    el('settings-username').value = currentUser.username;
    el('settings-phone').value    = currentUser.phone;
    el('settings-avatar').src     = avatar_url(currentUser.avatar, currentUser.display_name);
    el('settings-modal').classList.remove('hidden');
}

async function saveSettings() {
    const name = el('settings-name').value.trim();
    const bio  = el('settings-bio').value.trim();
    try {
        await api('PUT', '/users/me', { display_name: name, bio });
        currentUser.display_name = name;
        currentUser.bio = bio;
        el('my-name').textContent = name;
        closeModal('settings-modal');
        toast('Profil diperbarui');
        loadChats();
    } catch {
        toast('Gagal simpan');
    }
}

function triggerAvatarUpload() { el('avatar-input').click(); }

async function uploadAvatar() {
    const file = el('avatar-input').files[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
        const res = await api('POST', '/upload/avatar', fd, true);
        currentUser.avatar = res.url;
        el('settings-avatar').src = res.url;
        el('my-avatar').src = res.url;
        toast('Foto profil diperbarui');
    } catch {
        toast('Gagal upload foto');
    }
}

// ─── BOOT ────────────────────────────────────────────────────────────────────

boot();
