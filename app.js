
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, get } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { firebaseConfig, TMDB_API_KEY, TMDB_IMAGE } from "./firebase.js";

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const grid = document.querySelector("#movies");
const statusEl = document.querySelector("#status");
const searchInput = document.querySelector("#search");
const modal = document.querySelector("#movieModal");
const movieInfo = document.querySelector("#movieInfo");
const api = "https://api.themoviedb.org/3";

async function tmdb(path) {
  const response = await fetch(
    `${api}${path}${path.includes("?") ? "&" : "?"}api_key=${encodeURIComponent(TMDB_API_KEY)}&language=en-US`
  );
  if (!response.ok) throw new Error(`TMDB request failed (${response.status})`);
  return response.json();
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  }[c]));
}

function renderMovies(items) {
  grid.innerHTML = "";
  if (!items?.length) {
    statusEl.textContent = "No movies found.";
    return;
  }

  statusEl.textContent = `${items.length} titles`;

  for (const movie of items) {
    const card = document.createElement("button");
    card.className = "movie-card";
    card.innerHTML = `
      <img loading="lazy"
        src="${movie.poster_path ? TMDB_IMAGE + movie.poster_path : ""}"
        alt="">
      <span class="movie-title">${escapeHtml(movie.title || movie.name)}</span>
      <span class="movie-year">${(movie.release_date || "").slice(0,4)}</span>
    `;
    card.addEventListener("click", () => openMovie(movie.id));
    grid.append(card);
  }
}

async function loadTrending() {
  try {
    statusEl.textContent = "Loading…";
    const data = await tmdb("/trending/movie/week");
    renderMovies(data.results);
  } catch (e) {
    statusEl.textContent = e.message;
  }
}

async function openMovie(id) {
  modal.classList.remove("hidden");
  movieInfo.innerHTML = `<p class="muted">Loading movie details…</p>`;

  try {
    const [movie, downloadSnap] = await Promise.all([
      tmdb(`/movie/${id}`),
      get(ref(db, `downloads/${id}`))
    ]);

    const download = downloadSnap.exists() ? downloadSnap.val() : null;

    movieInfo.innerHTML = `
      <div class="detail-layout">
        ${movie.poster_path
          ? `<img class="detail-poster" src="${TMDB_IMAGE + movie.poster_path}" alt="">`
          : ""}
        <div>
          <p class="eyebrow">MOVIE DETAILS</p>
          <h2>${escapeHtml(movie.title)}</h2>
          <p class="muted">
            ${(movie.release_date || "").slice(0,4)}
            · ⭐ ${movie.vote_average ?? "—"}/10
          </p>
          <p>${escapeHtml(movie.overview || "No overview available.")}</p>
          ${download?.url
            ? `<a class="primary download-btn"
                href="${escapeHtml(download.url)}"
                target="_blank" rel="noopener noreferrer">Download</a>`
            : `<p class="unavailable">Download link is not available yet.</p>`}
        </div>
      </div>
    `;
  } catch (e) {
    movieInfo.innerHTML = `<p class="message">${escapeHtml(e.message)}</p>`;
  }
}

searchInput.addEventListener("input", debounce(async () => {
  const q = searchInput.value.trim();

  if (!q) {
    document.querySelector("#sectionTitle").textContent = "Trending Movies";
    loadTrending();
    return;
  }

  document.querySelector("#sectionTitle").textContent = "Search Results";

  try {
    statusEl.textContent = "Searching…";
    const data = await tmdb(`/search/movie?query=${encodeURIComponent(q)}`);
    renderMovies(data.results);
  } catch (e) {
    statusEl.textContent = e.message;
  }
}, 350));

function debounce(fn, wait) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

document.querySelector("#closeModal").addEventListener("click", () => {
  modal.classList.add("hidden");
});

modal.addEventListener("click", e => {
  if (e.target === modal) modal.classList.add("hidden");
});

loadTrending();
  
