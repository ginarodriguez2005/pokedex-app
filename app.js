const API_BASE = 'https://pokeapi.co/api/v2';
const PAGE_SIZE = 24; // Cantidad de pokémon por página
const CACHE_TTL = 10 * 60 * 1000; // Tiempo de vida del caché: 10 min

// Claves en localStorage
const CACHE_KEY = 'pokedex_cache_v2';
const RECENT_KEY = 'pokedex_recent_v2';
const FAV_KEY = 'pokedex_favs_v2';

// ELEMENTOS DEL DOM
// Buscador
const searchInput = document.getElementById('searchInput');
const searchBtn = document.getElementById('searchBtn');
const clearCacheBtn = document.getElementById('clearCacheBtn');
const suggestionsEl = document.getElementById('suggestions');

// Mensajes y estados
const messageEl = document.getElementById('message');
const listStatusEl = document.getElementById('listStatus');

// Ficha del Pokémon
const pokemonCard = document.getElementById('pokemonCard');
const pName = document.getElementById('pName');
const pId = document.getElementById('pId');
const pImage = document.getElementById('pImage');
const pTypes = document.getElementById('pTypes');
const pHeight = document.getElementById('pHeight');
const pWeight = document.getElementById('pWeight');
const pAbilities = document.getElementById('pAbilities');
const favBtn = document.getElementById('favBtn');

// Listas laterales
const recentList = document.getElementById('recentList');
const favList = document.getElementById('favList');

// Listado con paginación
const cardsGrid = document.getElementById('cardsGrid');
const paginationTop = document.getElementById('paginationTop');
const paginationBottom = document.getElementById('paginationBottom');

// Botón de tema
const themeToggle = document.getElementById('themeToggle');

// Estado de paginación
let currentPage = 1; // Página actual
let totalCount = 0; // Cantidad total de pokémon
let pagesCount = 0; // Cantidad total de páginas

// Datos de memoria
let cache = readJSON(CACHE_KEY, {});
let recent = readJSON(RECENT_KEY, []);
let favs = readJSON(FAV_KEY, []);

// Lista global de nombres para autocompletar (guardada en localStorage)
let allNames = readJSON('pokedex_allnames_v1', null);


// Funciones auxiliares (localStorage seguro)
function readJSON(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
        return fallback;
    }
}

function writeJSON(key, value) {
    try { 
        localStorage.setItem(key, JSON.stringify(value)); 
    } catch (e) {}
}

//Carga lista de nombres (para autocompletar)
async function loadAllNames() {
    if (allNames && Array.isArray(allNames) && allNames.length) 
        return; // si ya lo tengo, no recargar
    try {
        const res = await fetch(`${API_BASE}/pokemon?limit=100000&offset=0`);
        if (!res.ok) 
            return;
        const json = await res.json();
        allNames = json.results.map(r => r.name);
        writeJSON('pokedex_allnames_v1', allNames);
    } catch (e) {
    allNames = null;
    }
}

// Lllamada inicial (no bloquea)
loadAllNames();

// Manejo de caché
function saveCache() {
    writeJSON(CACHE_KEY, cache); 
}

function setCacheItem(key, data) {
    cache[key] = { data, savedAt: Date.now() }; 
    saveCache(); 
}

function getCacheItem(key) {
    const entry = cache[key];
    if (!entry) return null;
    if ((Date.now() - entry.savedAt) > CACHE_TTL) {
        delete cache[key];
        saveCache();
        return null;
  }
  return entry.data;
}

function clearCache() { 
    cache = {}; saveCache(); 
    showMessage('Cache borrado'); 
}

//Tema oscuro/claro
const savedTheme = localStorage.getItem('theme') || 'dark';
if (savedTheme === 'light') {
  document.body.classList.add('light');
  themeToggle.textContent = '☀️';
} else {
  themeToggle.textContent = '🌙';
}

if (themeToggle) {
  themeToggle.setAttribute('aria-pressed', document.body.classList.contains('light'));
  themeToggle.addEventListener('click', () => {
    const isLight = document.body.classList.toggle('light');
    themeToggle.setAttribute('aria-pressed', isLight);
    localStorage.setItem('theme', isLight ? 'light' : 'dark');
    themeToggle.textContent = isLight ? '☀️' : '🌙';
  });
}

// Mensajes en pantalla
function showMessage(txt) { 
    messageEl.textContent = txt || ''; 
}

function setListStatus(txt) { 
    listStatusEl.textContent = txt || ''; 
}

// Últimas busquedas
function pushRecent(name) {
    if (!name) 
        return;
    if (recent[0] === name) 
        return;
    recent = [name, ...recent.filter(x => x !== name)].slice(0, 10);
    writeJSON(RECENT_KEY, recent);
    renderRecent();
}

function renderRecent() {
    recentList.innerHTML = recent.length ? recent.map(n => `<li data-name="${n}">${n}</li>`).join('') : `<li class="muted">Sin búsquedas</li>`;
}

// Favoritos
function isFav(id) { 
    return favs.some(f => f.id === id); 
}

function toggleFavFromData(data) {
    const id = data.id;
    const name = data.name;
    if (isFav(id)) {
        favs = favs.filter(f => f.id !== id);
    } else {
        favs = [{ id, name }, ...favs.filter(f => f.id !== id)].slice(0, 50);
    }
    writeJSON(FAV_KEY, favs);
    renderFavs();
    // Actualizar botón de favorito
    favBtn.setAttribute('aria-pressed', isFav(id));
    favBtn.textContent = isFav(id) ? '★ Favorito' : '☆ Favorito';
}

function renderFavs() {
    if (!favs.length) {
        favList.innerHTML = '<li class="muted">Aún no tienes favoritos</li>';
        return;
    }
    favList.innerHTML = favs.map(f => `<li data-id="${f.id}">${f.name}</li>`).join('');
}

// Fetch pokémon con con caché
async function cachedFetchPokemon(nameOrId) {
    if (!nameOrId) 
        throw new Error('Nombre/id vacío');
    const key = String(nameOrId).toLowerCase();
    // Buscar en caché
    const cached = getCacheItem(key);
    if (cached) {
        showMessage('Desde caché ✅');
        return cached;
    }
    // Fetch a la API
    showMessage('Buscando...');
    const url = `${API_BASE}/pokemon/${encodeURIComponent(key)}`;
    const res = await fetch(url);
    if (!res.ok) {
        if (res.status === 404) 
            throw new Error('Pokémon no encontrado');
        throw new Error(`Error HTTP ${res.status}`);
    }
    const data = await res.json();
    // Guardar por nombre e id
    setCacheItem(data.name.toLowerCase(), data);
    setCacheItem(String(data.id), data);
    return data;
}

// Autocompletar (sugerencias mientras escribe)
let suggestionIndex = -1; // Índice seleccionado por teclado

function showSuggestions(list) {
    if (!list || !list.length) {
        suggestionsEl.innerHTML = '';
        suggestionsEl.style.display = 'none';
        suggestionIndex = -1;
        return;
    }
    suggestionsEl.innerHTML = list.map((n, i) =>`<li role="option" data-name="${n}" ${i===0 ? 'aria-selected="false"' : ''}>${n}</li>`).join('');
    suggestionsEl.style.display = 'block';
    suggestionIndex = -1;
}

// Filtrar al escribir
searchInput.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    if (!q) {
        showSuggestions([]);
        return;
    }
    // Fuente: allNames o lo que esté en pantalla
    let source = (allNames && allNames.length) ? allNames : Array.from(document.querySelectorAll('#cardsGrid .card')).map(c => c.dataset.name);
    const matches = [...new Set(source)].filter(n => n && n.toLowerCase().startsWith(q)).slice(0, 8); // limitar resultados
    showSuggestions(matches);
});

// Click en sugerencia
suggestionsEl?.addEventListener('click', (e) => {
    const li = e.target.closest('li');
    if (!li) 
        return;
    const name = li.dataset.name;
    if (name) {
        searchInput.value = name;
        suggestionsEl.style.display = 'none';
        doSearch(name);
    }
});

// Cerrar sugerencias si clic afuera
document.addEventListener('click', (e) => {
    if (!e.composedPath().includes(suggestionsEl) && !e.composedPath().includes(searchInput)) {
        suggestionsEl.style.display = 'none';
    }
});

// Navegar sugerencias con teclado
searchInput.addEventListener('keydown', (e) => {
    const visible = suggestionsEl && suggestionsEl.style.display === 'block';
    const items = suggestionsEl ? Array.from(suggestionsEl.querySelectorAll('li')) : [];
    if (!visible || !items.length) {
        if (e.key === 'Enter') {
            const q = searchInput.value.trim();
            if (q) 
                doSearch(q);
        }
        return;
    }
    if (e.key === 'ArrowDown') {
        e.preventDefault();
        suggestionIndex = Math.min(suggestionIndex + 1, items.length - 1);
        items.forEach((it, i) => it.setAttribute('aria-selected', i === suggestionIndex));
        items[suggestionIndex].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        suggestionIndex = Math.max(suggestionIndex - 1, 0);
        items.forEach((it, i) => it.setAttribute('aria-selected', i === suggestionIndex));
        items[suggestionIndex].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
        e.preventDefault();
        const sel = items[suggestionIndex] || items[0];
        if (sel) {
            const name = sel.dataset.name;
            searchInput.value = name;
            suggestionsEl.style.display = 'none';
            doSearch(name);
        }
    } else if (e.key === 'Escape') {
        suggestionsEl.style.display = 'none';
    }
});

// Render ficha de pokémon
function renderPokemonCard(data) {
    pName.textContent = data.name;
    pId.textContent = `#${data.id}`;
    pImage.src = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${data.id}.png`;
    pImage.alt = `Imagen de ${data.name}`;
    pTypes.innerHTML = data.types.map(t => `<li>${t.type.name}</li>`).join('');
    pHeight.textContent = `${data.height / 10} m`;
    pWeight.textContent = `${data.weight / 10} kg`;
    pAbilities.textContent = data.abilities.map(a => a.ability.name).join(', ');
    favBtn.setAttribute('aria-pressed', isFav(data.id));
    favBtn.textContent = isFav(data.id) ? '★ Favorito' : '☆ Favorito';
    pokemonCard.classList.remove('hidden');
    favBtn.onclick = () => toggleFavFromData(data);
}

// Búsqueda principal
async function doSearch(q) {
    try {
        const data = await cachedFetchPokemon(q);
        renderPokemonCard(data);
        pushRecent(data.name);
        showMessage('Cargado.');
    } catch (e) {
        pokemonCard.classList.add('hidden');
        showMessage(e.message || 'Error');
        throw e;
    }
}

// Listado y paginación

function buildListUrl(page = 1, limit = PAGE_SIZE) {
    const offset = (page - 1) * limit;
    const url = new URL(`${API_BASE}/pokemon`);
    url.search = new URLSearchParams({ offset, limit }).toString();
    return url.toString();
}

function getIdFromUrl(url) {
    const m = url.match(/\/pokemon\/(\d+)\/?$/);
    return m ? Number(m[1]) : null;
}

async function loadPage(page = 1) {
    try {
        currentPage = page;
        showMessage('Cargando lista...');
        cardsGrid.innerHTML = '<p>Cargando tarjetas…</p>';
        const res = await fetch(buildListUrl(page));
        if (!res.ok) 
            throw new Error('Error cargando listado');
        const json = await res.json();
        totalCount = json.count;
        pagesCount = Math.ceil(totalCount / PAGE_SIZE);
        renderCards(json.results);
        renderPagination();
        showMessage('');
        setListStatus('Lista actualizada ✅');
    } catch (e) {
        cardsGrid.innerHTML = `<p>Error: ${e.message}</p>`;
        showMessage('Error cargando la lista');
    }
}

function renderCards(results) {
    cardsGrid.innerHTML = results.map(r => {
        const id = getIdFromUrl(r.url);
        const img = id ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png` : '';
        return `<div class="card" data-name="${r.name}" data-id="${id}">
        <img src="${img}" alt="${r.name}" loading="lazy" />
        <h3>${r.name}</h3>
        <small>#${id ?? '-'}</small>
        </div>`;
    }).join('');
    document.querySelectorAll('.card').forEach(card => {
        card.addEventListener('click', (e) => {
            const name = card.dataset.name || card.dataset.id;
            if (name) {
                searchInput.value = name;
                suggestionsEl.style.display = 'none';
                doSearch(name);
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
    });
  });
}

function createBtn(label, onClick, active = false) {
    const b = document.createElement('button');
    b.textContent = label;
    b.className = 'pagination-btn';
    if (active) 
        b.classList.add('active');
    b.addEventListener('click', onClick);
    return b;
}

function renderPagination() {
    const pages = pagesCount || Math.ceil(totalCount / PAGE_SIZE);
    const makeBar = () => {
        const container = document.createElement('div');
        container.className = 'pagination-container';
        container.appendChild(createBtn('Primero', () => loadPage(1)));
        container.appendChild(createBtn('Anterior', () => loadPage(Math.max(1, currentPage - 1))));
        const start = Math.max(1, currentPage - 2);
        const end = Math.min(pages, currentPage + 2);
        for (let i = start; i <= end; i++) {
            container.appendChild(createBtn(i, () => loadPage(i), i === currentPage));
        }
        container.appendChild(createBtn('Siguiente', () => loadPage(Math.min(pages, currentPage + 1))));
        container.appendChild(createBtn('Último', () => loadPage(pages)));
        return container;
  };
  paginationTop.innerHTML = '';
  paginationBottom.innerHTML = '';
  paginationTop.appendChild(makeBar());
  paginationBottom.appendChild(makeBar());
}

// Eventos iniciales
searchBtn.addEventListener('click', () => {
    const q = searchInput.value.trim();
    if (!q) 
        return;
    doSearch(q);
});

searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        const q = searchInput.value.trim();
        if (q) {
            doSearch(q);
        }
    }
});

clearCacheBtn.addEventListener('click', () => {
    clearCache();
    setListStatus('Cache borrado');
    setTimeout(() => setListStatus('Lista actualizada ✅'), 1500);
});

recentList.addEventListener('click', (e) => {
    const li = e.target.closest('li');
    if (!li) 
        return;
    const name = li.dataset.name;
    if (name) {
        searchInput.value = name;
        suggestionsEl.style.display = 'none';
        doSearch(name);
    }
});

favList.addEventListener('click', (e) => {
    const li = e.target.closest('li');
    if (!li) 
        return;
    const id = li.dataset.id;
    if (id) {
        doSearch(id);
    }
});

// Inicialización
function init() {
   renderRecent();
    renderFavs();
    loadAllNames(); // cargar lista global (no bloqueante)
    loadPage(1);
}
init();

// Exponer funciones para consola
window._pokedex = { loadPage, doSearch, getCache: () => cache, clearCache };