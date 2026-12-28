const API_URL = "https://script.google.com/macros/s/AKfycbxeNyYAqWNGZSM8HYqKSj_OOoAwL1n2lHKlvHG5XAObATmg5PtPxcXxEiQQ4gbTURs6zA/exec";
const SNAPSHOT_URL = 'records.json';
let records = [];
// false while showing records.json - its ids and statuses may be outdated, so claiming is blocked
let isLive = false;
const CACHE_KEY = 'vinyl_records_cache';
const CACHE_TTL = 30 * 1000; // 30 seconds
const MY_CLAIMS_KEY = 'vinyl_my_claims';
const UNDO_WINDOW = 10 * 60 * 1000; // 10 minutes

function getMyClaims() {
    try {
        return JSON.parse(localStorage.getItem(MY_CLAIMS_KEY)) || {};
    } catch (e) {
        return {};
    }
}

function setMyClaims(claims) {
    try {
        localStorage.setItem(MY_CLAIMS_KEY, JSON.stringify(claims));
    } catch (e) {
        console.warn('My claims write failed', e);
    }
}

function canUndo(rowId) {
    const claim = getMyClaims()[rowId];
    return claim && Date.now() - claim.claimedAt < UNDO_WINDOW;
}

function generateToken() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function updateCache() {
    try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ timestamp: Date.now(), records }));
    } catch (e) {
        console.warn('Cache update failed', e);
    }
}

// rows whose unclaim is still being sent - can't be claimed again until it finishes
const pendingUnclaims = new Set();

let toastTimer;
function showToast(message) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
}

async function loadRecords() {
    const list = document.getElementById('vinyl-list');
    // show loading state
    list.textContent = 'Ładowanie...';

    // try reading from cache
    try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Date.now() - parsed.timestamp < CACHE_TTL) {
                records = parsed.records;
                isLive = true;
                render();
                return; // cached and fresh
            }
        }
    } catch (e) {
        // ignore cache errors
        console.warn('Cache read failed', e);
    }

    // show the bundled copy while waiting for the (slow) sheet
    showSnapshot();

    // fetch from network - always fully replaces the snapshot
    try {
        const res = await fetch(API_URL);
        const data = await res.json();
        if (!Array.isArray(data)) throw new Error('Unexpected API response');
        records = data;
        isLive = true;
        render();
        // save to cache
        updateCache();
    } catch (e) {
        console.error('Fetch failed', e);
        records = [];
        isLive = true; // a late snapshot must not hide the error
        list.textContent = 'Błąd ładowania. Spróbuj odświeżyć stronę.';
    }
}

async function showSnapshot() {
    try {
        const res = await fetch(SNAPSHOT_URL);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const snapshot = await res.json();
        if (isLive) return; // the sheet was faster
        records = snapshot;
        render();
    } catch (e) {
        // not critical - the live list is on its way
        console.warn('Snapshot load failed', e);
    }
}

function render() {
    const query = document.getElementById('search').value.toLowerCase();
    const list = document.getElementById('vinyl-list');
    list.innerHTML = '';

    records
        .filter(r => (r.autor + " " + r.album).toLowerCase().includes(query))
        .forEach(r => {
            const li = document.createElement('li');
            const undoable = r.kupiono && canUndo(r.id);
            li.className = `item ${r.kupiono ? 'claimed' : ''} ${undoable ? 'mine' : ''}`;
            let button;
            if (!isLive) {
                button = `<button disabled>Sprawdzam…</button>`;
            } else if (undoable) {
                button = `<button class="undo" onclick="unclaimRecord(${r.id})">Cofnij</button>`;
            } else if (r.kupiono) {
                button = `<button disabled>Wybrano</button>`;
            } else if (pendingUnclaims.has(r.id)) {
                button = `<button disabled>Wybieram</button>`;
            } else {
                button = `<button onclick="claimRecord(${r.id})">Wybieram</button>`;
            }
            li.innerHTML = `
            <span class="title"><strong>${r.autor}</strong> – ${r.album}</span>
            ${button}
          `;
            list.appendChild(li);
        });
}

async function claimRecord(rowId) {
    const item = records.find(r => r.id === rowId);
    if (item) item.kupiono = true;

    const token = generateToken();
    const claims = getMyClaims();
    claims[rowId] = { token, claimedAt: Date.now() };
    setMyClaims(claims);

    render();
    showToast('Dzięki! Płyta zarezerwowana 🎶');
    // update cache immediately so UI stays consistent
    updateCache();

    try {
        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({ rowId, action: "claim", token })
        });
    } catch (e) {
        console.error('Claim POST failed', e);
    }
}

async function unclaimRecord(rowId) {
    const claims = getMyClaims();
    const claim = claims[rowId];
    if (!claim || !canUndo(rowId)) {
        render();
        return;
    }

    // optimistic update - rolled back if the server rejects it
    const item = records.find(r => r.id === rowId);
    if (item) item.kupiono = false;
    delete claims[rowId];
    setMyClaims(claims);
    pendingUnclaims.add(rowId);
    updateCache();
    render();
    showToast('Wybór cofnięty');

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({ rowId, action: "unclaim", token: claim.token })
        });
        const result = await res.json();
        if (!result.ok) throw new Error(result.error || 'Unclaim rejected');
    } catch (e) {
        console.error('Unclaim POST failed', e);
        if (item) item.kupiono = true;
        const current = getMyClaims();
        current[rowId] = claim;
        setMyClaims(current);
        updateCache();
        showToast('Nie udało się cofnąć wyboru. Spróbuj ponownie.');
    } finally {
        pendingUnclaims.delete(rowId);
        render();
    }
}

const HOW_TO_HIDDEN_KEY = 'vinyl_how_to_hidden';

function hideHowTo() {
    document.getElementById('how-to').classList.add('hidden');
    try {
        localStorage.setItem(HOW_TO_HIDDEN_KEY, '1');
    } catch (e) {
        console.warn('How-to state write failed', e);
    }
}

try {
    if (localStorage.getItem(HOW_TO_HIDDEN_KEY)) {
        document.getElementById('how-to').classList.add('hidden');
    }
} catch (e) {
    // ignore - instructions stay visible
}

function filterItems() { render(); }
loadRecords();
// hide expired "Cofnij" buttons
setInterval(() => { if (records.length) render(); }, 30 * 1000);
