const API_URL = "https://script.google.com/macros/s/AKfycbyunZOLnK80qFCQB6qB2Q60Z0q4jCa8BUYAhrazYWn0I5WPpJYFAC1WYF0dyGSv8TY9dQ/exec";
let records = [];
const CACHE_KEY = 'vinyl_records_cache';
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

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
                render();
                return; // cached and fresh
            }
        }
    } catch (e) {
        // ignore cache errors
        console.warn('Cache read failed', e);
    }

    // fetch from network
    try {
        const res = await fetch(API_URL);
        records = await res.json();
        render();
        // save to cache
        try {
            localStorage.setItem(CACHE_KEY, JSON.stringify({ timestamp: Date.now(), records }));
        } catch (e) {
            console.warn('Cache write failed', e);
        }
    } catch (e) {
        console.error('Fetch failed', e);
        list.textContent = 'Błąd ładowania. Spróbuj odświeżyć stronę.';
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
            li.className = `item ${r.kupiono ? 'claimed' : ''}`;
            li.innerHTML = `
            <span class="title"><strong>${r.autor}</strong> – ${r.album}</span>
            <button ${r.kupiono ? 'disabled' : ''} onclick="claimRecord(${r.id})">
              ${r.kupiono ? 'Kupione' : 'Kupuję'}
            </button>
          `;
            list.appendChild(li);
        });
}

async function claimRecord(rowId) {
    const item = records.find(r => r.id === rowId);
    if (item) item.kupiono = true;
    render();

    // update cache immediately so UI stays consistent
    try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            parsed.records = records;
            parsed.timestamp = Date.now();
            localStorage.setItem(CACHE_KEY, JSON.stringify(parsed));
        }
    } catch (e) {
        console.warn('Cache update failed', e);
    }

    try {
        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({ rowId })
        });
    } catch (e) {
        console.error('Claim POST failed', e);
    }
}

function filterItems() { render(); }
loadRecords();
