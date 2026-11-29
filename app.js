import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase,
  ref,
  get
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

import {
  firebaseConfig,
  TMDB_API_KEY,
  TMDB_IMAGE
} from "./firebase.js";

// Firebase
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

// Elements
const grid = document.querySelector("#movies");
const statusEl = document.querySelector("#status");
const searchInput = document.querySelector("#search");
const modal = document.querySelector("#movieModal");
const movieInfo = document.querySelector("#movieInfo");
const sectionTitle = document.querySelector("#sectionTitle");
const closeModal = document.querySelector("#closeModal");

const API = "https://api.themoviedb.org/3";

// Performance cache
const detailsCache = new Map();
const downloadCache = new Map();

const CACHE_TIME = 60 * 1000;
let searchRequestId = 0;
let currentMovieId = null;

// TMDB API
async function tmdb(path) {
  const separator = path.includes("?") ? "&" : "?";

  const response = await fetch(
    `${API}${path}${separator}api_key=${encodeURIComponent(TMDB_API_KEY)}&language=en-US`
  );

  if (!response.ok) {
    throw new Error(
      response.status === 401
        ? "TMDB API Key is invalid."
        : `TMDB error: ${response.status}`
    );
  }

  return response.json();
}

// HTML security
function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

// Safe external URL
function safeUrl(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol)
      ? url.href
      : null;
  } catch {
    return null;
  }
}

// Movie cards
function renderMovies(items) {
  grid.innerHTML = "";

  if (!items || items.length === 0) {
    statusEl.textContent = "No movies found.";
    grid.innerHTML =
      '<p class="muted">No movies available. Try another search.</p>';
    return;
  }

  statusEl.textContent = `${items.length} movies`;

  const fragment = document.createDocumentFragment();

  items.forEach(movie => {
    if (!movie.id) return;

    const title = movie.title || movie.name || "Untitled";
    const year = (
      movie.release_date ||
      movie.first_air_date ||
      ""
    ).slice(0, 4);

    const card = document.createElement("button");
    card.type = "button";
    card.className = "movie-card";
    card.setAttribute("aria-label", `View ${title}`);

    const poster = movie.poster_path
      ? `${TMDB_IMAGE}${movie.poster_path}`
      : "";

    card.innerHTML = `
      ${
        poster
          ? `<img loading="lazy" decoding="async"
              src="${escapeHtml(poster)}"
              alt="${escapeHtml(title)}"
              onerror="this.style.visibility='hidden'">`
          : `<div style="aspect-ratio:2/3;background:#202020;border-radius:11px;display:grid;place-items:center;color:#888;font-size:12px">No Poster</div>`
      }
      <span class="movie-title">${escapeHtml(title)}</span>
      <span class="movie-year">${escapeHtml(year || "Release date unavailable")}</span>
    `;

    card.addEventListener("click", () => openMovie(movie.id));

    fragment.appendChild(card);
  });

  grid.appendChild(fragment);
}

// Trending movies
async function loadTrending() {
  const requestId = ++searchRequestId;

  try {
    statusEl.textContent = "Loading movies...";

    const data = await tmdb("/trending/movie/week");

    if (requestId !== searchRequestId) return;

    renderMovies(data.results || []);
  } catch (error) {
    if (requestId !== searchRequestId) return;

    statusEl.textContent = error.message;
  }
}

// Search movies
async function searchMovies(query) {
  const requestId = ++searchRequestId;

  try {
    statusEl.textContent = "Searching...";

    const data = await tmdb(
      `/search/movie?query=${encodeURIComponent(query)}&include_adult=false`
    );

    if (requestId !== searchRequestId) return;

    renderMovies(data.results || []);
  } catch (error) {
    if (requestId !== searchRequestId) return;

    statusEl.textContent = error.message;
  }
}

// Debounce search
function debounce(fn, delay) {
  let timer;

  return (...args) => {
    clearTimeout(timer);

    timer = setTimeout(() => {
      fn(...args);
    }, delay);
  };
}

const handleSearch = debounce(query => {
  const q = query.trim();

  if (!q) {
    sectionTitle.textContent = "Trending Movies";
    loadTrending();
    return;
  }

  sectionTitle.textContent = "Search Results";
  searchMovies(q);
}, 400);

searchInput.addEventListener("input", event => {
  handleSearch(event.target.value);
});

// Firebase download lookup with cache
async function getDownload(movieId) {
  const cached = downloadCache.get(movieId);

  if (cached && Date.now() - cached.time < CACHE_TIME) {
    return cached.data;
  }

  try {
    const snapshot = await get(
      ref(db, `downloads/${movieId}`)
    );

    const data = snapshot.exists() ? snapshot.val() : null;

    downloadCache.set(movieId, {
      data,
      time: Date.now()
    });

    return data;
  } catch (error) {
    console.warn("Firebase download lookup failed:", error);
    return null;
  }
}

// Open movie details
async function openMovie(id) {
  currentMovieId = id;

  modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";

  movieInfo.innerHTML = `
    <div class="detail-loading">
      <p class="muted">Loading movie details...</p>
    </div>
  `;

  try {
    const cached = detailsCache.get(id);

    let movie;

    if (cached && Date.now() - cached.time < CACHE_TIME) {
      movie = cached.movie;
    } else {
      movie = await tmdb(`/movie/${id}`);

      detailsCache.set(id, {
        movie,
        time: Date.now()
      });
    }

    if (currentMovieId !== id) return;

    // Movie details appear without waiting for Firebase.
    renderMovieDetails(movie, null, true);

    // Load Firebase link separately.
    const download = await getDownload(id);

    if (currentMovieId !== id) return;

    renderMovieDetails(movie, download, false);

  } catch (error) {
    if (currentMovieId !== id) return;

    movieInfo.innerHTML = `
      <p class="message">${escapeHtml(error.message)}</p>
    `;
  }
}

// Render details
function renderMovieDetails(movie, download, checkingDownload) {
  const poster = movie.poster_path
    ? `${TMDB_IMAGE}${movie.poster_path}`
    : "";

  const downloadUrl = safeUrl(download?.url);

  const genres = (movie.genres || [])
    .map(item => item.name)
    .join(" · ");

  const runtime = movie.runtime
    ? `${movie.runtime} min`
    : "";

  movieInfo.innerHTML = `
    <div class="detail-layout">

      ${
        poster
          ? `<img class="detail-poster"
              src="${escapeHtml(poster)}"
              alt="${escapeHtml(movie.title || "")}"
              decoding="async">`
          : ""
      }

      <div>
        <p class="eyebrow">CINEMAX EXCLUSIVE DETAILS</p>

        <h2>${escapeHtml(movie.title || "Untitled")}</h2>

        <p class="muted">
          ${escapeHtml((movie.release_date || "").slice(0, 4))}
          · ⭐ ${Number(movie.vote_average || 0).toFixed(1)}/10
          ${runtime ? ` · ${runtime}` : ""}
        </p>

        ${
          genres
            ? `<p class="muted">${escapeHtml(genres)}</p>`
            : ""
        }

        <p>
          ${escapeHtml(movie.overview || "No description available.")}
        </p>

        ${
          checkingDownload
            ? `<p class="muted">Checking download availability...</p>`
            : downloadUrl
              ? `<a class="primary download-btn"
                    href="${escapeHtml(downloadUrl)}"
                    target="_blank"
                    rel="noopener noreferrer">
                    ⬇ Download Movie
                 </a>`
              : `<p class="unavailable">
                    Download link is not available yet.
                 </p>`
        }
      </div>
    </div>
  `;
}

// Close modal
function hideModal() {
  modal.classList.add("hidden");
  document.body.style.overflow = "";
  currentMovieId = null;
}

closeModal.addEventListener("click", hideModal);

modal.addEventListener("click", event => {
  if (event.target === modal) {
    hideModal();
  }
});

// Escape key
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !modal.classList.contains("hidden")) {
    hideModal();
  }
});

// Start application
loadTrending();
