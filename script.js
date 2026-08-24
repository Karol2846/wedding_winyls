const API_URL = "https://script.google.com/macros/s/AKfycbyunZOLnK80qFCQB6qB2Q60Z0q4jCa8BUYAhrazYWn0I5WPpJYFAC1WYF0dyGSv8TY9dQ/exec";
let records = [];

async function loadRecords() {
    const res = await fetch(API_URL);
    records = await res.json();
    render();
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

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ rowId })
    });
}

function filterItems() { render(); }
loadRecords();
