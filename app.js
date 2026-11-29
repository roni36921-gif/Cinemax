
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

/* =================================
   CINEMAX PREMIUM CONFIGURATION
================================= */

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

const API = "https://api.themoviedb.org/3";
const BACKDROP = "https://image.tmdb.org/t/p/w1280";
const CACHE_TIME = 60000;

const detailsCache = new Map();
const downloadCache = new Map();

let heroItems = [];
let heroIndex = 0;
let heroTimer = null;
let activeMovie = null;
let searchTimer = null;
let toastTimer = null;
let searchRequestId = 0;

const $ = id => document.getElementById(id);

const imageUrl = (path, base = TMDB_IMAGE) =>
  path ? `${base}${path}` : "";

const titleOf = movie =>
  movie.title || movie.name || "Untitled";

const yearOf = movie =>
  (movie.release_date || movie.first_air_date || "").slice(0, 4);

const typeOf = movie =>
  movie.media_type === "tv" || movie.first_air_date
    ? "tv"
    : "movie";

/* =================================
   SECURITY
================================= */

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function safeUrl(value) {
  try {
    const url = new URL(value);

    if (url.protocol === "https:" || url.protocol === "http:") {
      return url.href;
    }

    return null;
  } catch {
    return null;
  }
}

/* =================================
   TMDB API
================================= */

async function tmdb(path) {
  if (!TMDB_API_KEY) {
    throw new Error("TMDB API Key missing.");
  }

  const url = new URL(API + path);

  url.searchParams.set("api_key", TMDB_API_KEY);
  url.searchParams.set("language", "en-US");

  const response = await fetch(url);

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Invalid TMDB API Key.");
    }

    throw new Error("TMDB Error: " + response.status);
  }

  return response.json();
}

/* =================================
   TOAST MESSAGE
================================= */

function notify(message) {
  const toast = $("toast");

  if (!toast) return;

  toast.textContent = message;
  toast.classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
  }, 2200);
}

/* =================================
   WATCHLIST
================================= */

function getWatchlist() {
  try {
    return JSON.parse(
      localStorage.getItem("cinemax_watchlist") || "[]"
    );
  } catch {
    return [];
  }
}

function saveWatchlist(list) {
  try {
    localStorage.setItem(
      "cinemax_watchlist",
      JSON.stringify(list.slice(0, 100))
    );
  } catch {
    notify("Unable to save Watchlist.");
  }
}

function isSaved(movie) {
  return getWatchlist().some(item =>
    Number(item.id) === Number(movie.id) &&
    (item.media_type || "movie") === typeOf(movie)
  );
}

function toggleWatchlist(movie) {
  const list = getWatchlist();
  const type = typeOf(movie);

  const exists = list.some(item =>
    Number(item.id) === Number(movie.id) &&
    (item.media_type || "movie") === type
  );

  const next = exists
    ? list.filter(item =>
        !(Number(item.id) === Number(movie.id) &&
        (item.media_type || "movie") === type)
      )
    : [{
        id: movie.id,
        title: titleOf(movie),
        poster_path: movie.poster_path || "",
        backdrop_path: movie.backdrop_path || "",
        release_date: movie.release_date || movie.first_air_date || "",
        vote_average: movie.vote_average || 0,
        media_type: type
      }, ...list];

  saveWatchlist(next);
  renderWatchlist();

  document.querySelectorAll(
    `[data-watch="${type}-${Number(movie.id)}"]`
  ).forEach(button => {
    button.classList.toggle("saved", !exists);
    button.textContent = exists ? "+" : "✓";
  });

  notify(exists ? "Removed from My List" : "Added to My List");
}

/* =================================
   RECENTLY VIEWED
================================= */

function rememberRecent(movie) {
  try {
    const type = typeOf(movie);

    const list = JSON.parse(
      localStorage.getItem("cinemax_recent") || "[]"
    ).filter(item =>
      !(Number(item.id) === Number(movie.id) &&
      item.media_type === type)
    );

    list.unshift({
      id: movie.id,
      title: titleOf(movie),
      poster_path: movie.poster_path || "",
      backdrop_path: movie.backdrop_path || "",
      release_date: movie.release_date || movie.first_air_date || "",
      vote_average: movie.vote_average || 0,
      media_type: type
    });

    localStorage.setItem(
      "cinemax_recent",
      JSON.stringify(list.slice(0, 12))
    );

    renderRecent();

  } catch {}
}

/* =================================
   MOVIE CARDS
================================= */

function createMovieCard(movie) {
  const type = typeOf(movie);
  const title = titleOf(movie);
  const poster = imageUrl(movie.poster_path);
  const saved = isSaved(movie);

  const card = document.createElement("article");

  card.className = "poster-card";

  card.innerHTML = `
    <div class="poster-image-wrap">

      ${
        poster
          ? `<img class="poster-image"
               loading="lazy"
               src="${escapeHtml(poster)}"
               alt="${escapeHtml(title)}">`
          : `<div class="poster-image"></div>`
      }

      <span class="poster-rating">
        ★ ${Number(movie.vote_average || 0).toFixed(1)}
      </span>

      <button
        class="watch-toggle ${saved ? "saved" : ""}"
        data-watch="${type}-${Number(movie.id)}"
        aria-label="Add to My List">
        ${saved ? "✓" : "+"}
      </button>

      <div class="poster-overlay">
        <span class="play-circle">▶</span>
      </div>

    </div>

    <span class="poster-title">
      ${escapeHtml(title)}
    </span>

    <span class="poster-sub">
      ${escapeHtml(yearOf(movie) || "Movie")}
      · ${type === "tv" ? "Series" : "Movie"}
    </span>
  `;

  card.querySelector(".poster-image-wrap")
    .addEventListener("click", () =>
      openMovie(movie.id, type)
    );

  card.querySelector(".poster-title")
    .addEventListener("click", () =>
      openMovie(movie.id, type)
    );

  card.querySelector(".watch-toggle")
    .addEventListener("click", event => {
      event.stopPropagation();
      toggleWatchlist(movie);
    });

  const img = card.querySelector("img");

  if (img) {
    img.addEventListener("error", () => {
      img.style.visibility = "hidden";
    });
  }

  return card;
}

/* =================================
   RENDER RAILS
================================= */

function renderRail(id, movies) {
  const element = $(id);

  if (!element) return;

  element.replaceChildren();

  const items = (movies || []).filter(movie =>
    movie && movie.id && movie.poster_path
  );

  if (!items.length) {
    element.innerHTML =
      '<p class="empty-note">No titles available.</p>';
    return;
  }

  items.forEach(movie => {
    element.appendChild(createMovieCard(movie));
  });
}

function renderGrid(id, movies, message = "No titles found.") {
  const element = $(id);

  if (!element) return;

  element.replaceChildren();

  const items = movies || [];

  if (!items.length) {
    element.innerHTML =
      `<p class="empty-note">${escapeHtml(message)}</p>`;
    return;
  }

  items.forEach(movie => {
    element.appendChild(createMovieCard(movie));
  });
}

/* =================================
   LOAD MOVIE SECTIONS
================================= */

async function loadRail(path, id, type) {
  try {
    const data = await tmdb(path);

    const movies = (data.results || []).map(movie => ({
      ...movie,
      media_type: movie.media_type || type
    }));

    renderRail(id, movies);

    return movies;

  } catch (error) {
    const element = $(id);

    if (element) {
      element.innerHTML =
        `<p class="empty-note">${escapeHtml(error.message)}</p>`;
    }

    console.error(error);

    return [];
  }
}

/* =================================
   AUTOMATIC HERO SLIDER
================================= */

function renderHero(movies) {
  const hero = $("heroSlider");

  if (!hero) return;

  heroItems = (movies || [])
    .filter(movie => movie.backdrop_path || movie.poster_path)
    .slice(0, 6);

  if (!heroItems.length) return;

  heroIndex = 0;

  hero.innerHTML = heroItems.map((movie, index) => {
    const title = titleOf(movie);

    const backdrop = imageUrl(
      movie.backdrop_path || movie.poster_path,
      BACKDROP
    );

    return `
      <article
        class="hero-slide ${index === 0 ? "active" : ""}"
        data-slide="${index}"
        style="background-image:url('${escapeHtml(backdrop)}')">

        <div class="hero-copy">

          <span class="eyebrow">
            CINEMAX FEATURED
          </span>

          <h1>${escapeHtml(title)}</h1>

          <div class="hero-meta">
            <span class="rating">
              ★ ${Number(movie.vote_average || 0).toFixed(1)}/10
            </span>

            <span>${escapeHtml(yearOf(movie))}</span>

            <span>
              ${typeOf(movie) === "tv" ? "TV Series" : "Movie"}
            </span>
          </div>

          <p>
            ${escapeHtml(movie.overview || "Discover this title on CineMax.")}
          </p>

          <div class="hero-actions">

            <button
              class="hero-btn primary"
              data-hero-details="${Number(movie.id)}"
              data-type="${typeOf(movie)}">
              ▶ Explore Now
            </button>

            <button
              class="hero-btn secondary"
              data-hero-list="${index}">
              ＋ My List
            </button>

          </div>

        </div>
      </article>
    `;
  }).join("");

  $("heroDots").innerHTML = heroItems.map((_, index) => `
    <button
      class="slider-dot ${index === 0 ? "active" : ""}"
      data-dot="${index}"
      aria-label="Slide ${index + 1}">
    </button>
  `).join("");

  hero.querySelectorAll("[data-hero-details]").forEach(button => {
    button.addEventListener("click", () =>
      openMovie(button.dataset.heroDetails, button.dataset.type)
    );
  });

  hero.querySelectorAll("[data-hero-list]").forEach(button => {
    button.addEventListener("click", () =>
      toggleWatchlist(heroItems[Number(button.dataset.heroList)])
    );
  });

  $("heroDots").querySelectorAll("button").forEach(button => {
    button.addEventListener("click", () =>
      showHero(Number(button.dataset.dot), true)
    );
  });

  startHeroTimer();
}

function showHero(index, restart = false) {
  if (!heroItems.length) return;

  heroIndex = (index + heroItems.length) % heroItems.length;

  document.querySelectorAll(".hero-slide").forEach((slide, i) => {
    slide.classList.toggle("active", i === heroIndex);
  });

  document.querySelectorAll(".slider-dot").forEach((dot, i) => {
    dot.classList.toggle("active", i === heroIndex);
  });

  if (restart) startHeroTimer();
}

function startHeroTimer() {
  clearInterval(heroTimer);

  if (heroItems.length > 1) {
    heroTimer = setInterval(() => {
      showHero(heroIndex + 1);
    }, 5500);
  }
}

$("heroPrev")?.addEventListener("click", () =>
  showHero(heroIndex - 1, true)
);

$("heroNext")?.addEventListener("click", () =>
  showHero(heroIndex + 1, true)
);

$("heroSlider")?.addEventListener("mouseenter", () =>
  clearInterval(heroTimer)
);

$("heroSlider")?.addEventListener("mouseleave", startHeroTimer);

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearInterval(heroTimer);
  } else {
    startHeroTimer();
  }
});

/* =================================
   FIREBASE DOWNLOAD SYSTEM
================================= */

async function getDownload(movieId) {
  const id = Number(movieId);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return null;
  }

  const cached = downloadCache.get(id);

  if (cached && Date.now() - cached.time < CACHE_TIME) {
    return cached.data;
  }

  const snapshot = await get(
    ref(db, `downloads/${id}`)
  );

  const data = snapshot.exists()
    ? snapshot.val()
    : null;

  downloadCache.set(id, {
    data,
    time: Date.now()
  });

  return data;
}

/* =================================
   MOVIE DETAILS
================================= */

async function openMovie(id, type = "movie") {
  activeMovie = {
    id: Number(id),
    type
  };

  $("movieModal").classList.remove("hidden");

  document.body.style.overflow = "hidden";

  $("movieInfo").innerHTML =
    '<p class="empty-note">Loading movie details...</p>';

  try {
    const key = `${type}-${id}`;

    let movie = detailsCache.get(key)?.movie;

    if (
      !movie ||
      Date.now() - detailsCache.get(key).time > CACHE_TIME
    ) {
      movie = await tmdb(`/${type}/${id}`);

      detailsCache.set(key, {
        movie,
        time: Date.now()
      });
    }

    if (
      !activeMovie ||
      activeMovie.id !== Number(id) ||
      activeMovie.type !== type
    ) return;

    movie.media_type = type;

    rememberRecent(movie);

    renderMovieDetails(movie, null, type === "movie");

    if (type === "movie") {
      try {
        const download = await getDownload(id);

        if (!activeMovie || activeMovie.id !== Number(id)) return;

        renderMovieDetails(movie, download, false);

      } catch (error) {
        console.error("Download lookup error:", error);

        if (activeMovie && activeMovie.id === Number(id)) {
          renderMovieDetails(movie, null, false, true);
        }
      }
    }

  } catch (error) {
    if (!activeMovie || activeMovie.id !== Number(id)) return;

    $("movieInfo").innerHTML = `
      <p class="empty-note">
        ${escapeHtml(error.message)}
      </p>
    `;
  }
}

/* =================================
   RENDER DETAILS
================================= */

function renderMovieDetails(movie, download, checking, downloadError = false) {
  const type = typeOf(movie);

  const title = titleOf(movie);

  const poster = imageUrl(movie.poster_path);

  const backdrop = imageUrl(
    movie.backdrop_path || movie.poster_path,
    BACKDROP
  );

  const rating = Number(movie.vote_average || 0).toFixed(1);

  const genres = (movie.genres || [])
    .map(genre => genre.name)
    .join(" · ");

  const date = movie.release_date || movie.first_air_date || "";

  const runtime = movie.runtime
    ? `${movie.runtime} min`
    : "";

  const downloadUrl = safeUrl(download?.url);

  const saved = isSaved(movie);

  $("movieInfo").innerHTML = `
    <div
      class="detail-hero"
      style="background-image:url('${escapeHtml(backdrop)}')">

      <div class="detail-hero-content">

        <span class="eyebrow">
          CINEMAX ${type === "tv" ? "SERIES" : "MOVIE"}
        </span>

        <h2 id="modalTitle">
          ${escapeHtml(title)}
        </h2>

        <div class="detail-meta">

          <span class="rating">
            ★ ${rating}/10
          </span>

          <span>${escapeHtml(date.slice(0, 4))}</span>

          <span>
            ${type === "tv" ? "TV Show" : "Movie"}
          </span>

          ${runtime ? `<span>${escapeHtml(runtime)}</span>` : ""}

        </div>
      </div>
    </div>

    <div class="detail-body">

      ${
        poster
          ? `<img
              class="detail-poster"
              src="${escapeHtml(poster)}"
              alt="${escapeHtml(title)}">`
          : ""
      }

      <div>

        <p class="detail-description">
          ${escapeHtml(movie.overview || "No description available.")}
        </p>

        ${
          genres
            ? `<p class="detail-genres">${escapeHtml(genres)}</p>`
            : ""
        }

        <div class="detail-actions">

          <button
            class="action-btn action-secondary"
            id="detailWatchlist">
            ${saved ? "✓ In My List" : "＋ My List"}
          </button>

          ${
            checking
              ? `<span class="download-note">Checking download availability...</span>`
              : downloadUrl
                ? `<a
                    class="action-btn action-primary"
                    href="${escapeHtml(downloadUrl)}"
                    target="_blank"
                    rel="noopener noreferrer">
                    ⬇ Download
                  </a>`
                : ""
          }

        </div>

        ${
          checking
            ? ""
            : downloadError
              ? `<p class="download-note">Download service temporarily unavailable.</p>`
              : type === "movie"
                ? `<p class="download-note">${downloadUrl ? "Download link provided by CineMax." : "Download link is not available yet."}</p>`
                : `<p class="download-note">Series information provided by TMDB.</p>`
        }

      </div>
    </div>
  `;

  $("detailWatchlist").addEventListener("click", () => {
    toggleWatchlist(movie);

    $("detailWatchlist").textContent =
      isSaved(movie) ? "✓ In My List" : "＋ My List";
  });
}

/* =================================
   CLOSE MODAL
================================= */

function closeMovie() {
  $("movieModal").classList.add("hidden");

  document.body.style.overflow = "";

  activeMovie = null;
}

$("closeModal")?.addEventListener("click", closeMovie);

$("modalBackdrop")?.addEventListener("click", closeMovie);

document.addEventListener("keydown", event => {
  if (
    event.key === "Escape" &&
    !$("movieModal").classList.contains("hidden")
  ) {
    closeMovie();
  }
});

/* =================================
   WATCHLIST AND RECENTLY VIEWED
================================= */

function renderWatchlist() {
  renderGrid(
    "watchlistGrid",
    getWatchlist(),
    "Your list is waiting. Add movies and shows using the + button."
  );
}

function renderRecent() {
  let recent = [];

  try {
    recent = JSON.parse(
      localStorage.getItem("cinemax_recent") || "[]"
    );
  } catch {}

  $("continueSection").hidden = !recent.length;

  renderRail("recentRail", recent);
}

/* =================================
   SEARCH
================================= */

async function searchMovies(query) {
  const requestId = ++searchRequestId;

  if (!query) {
    $("searchResultsSection").hidden = true;
    $("homeContent").hidden = false;
    return;
  }

  $("homeContent").hidden = true;
  $("searchResultsSection").hidden = false;

  $("searchHeading").textContent =
    `Results for "${query}"`;

  $("searchCount").textContent = "Searching...";

  $("searchResults").innerHTML =
    '<p class="empty-note">Searching movies and series...</p>';

  try {
    const data = await tmdb(
      `/search/multi?query=${encodeURIComponent(query)}&include_adult=false`
    );

    if (requestId !== searchRequestId) return;

    const results = (data.results || []).filter(movie =>
      ["movie", "tv"].includes(movie.media_type) &&
      movie.poster_path
    );

    $("searchCount").textContent =
      `${results.length} titles`;

    renderGrid(
      "searchResults",
      results,
      "No titles found. Try another search."
    );

  } catch (error) {
    if (requestId !== searchRequestId) return;

    $("searchCount").textContent = "";

    $("searchResults").innerHTML = `
      <p class="empty-note">
        ${escapeHtml(error.message)}
      </p>
    `;
  }
}

const searchInput = $("searchInput");

searchInput?.addEventListener("input", () => {
  clearTimeout(searchTimer);

  const query = searchInput.value.trim();

  $("clearSearch").style.visibility =
    query ? "visible" : "hidden";

  searchTimer = setTimeout(() => {
    searchMovies(query);
  }, 350);
});

$("clearSearch")?.addEventListener("click", () => {
  searchInput.value = "";

  $("clearSearch").style.visibility = "hidden";

  searchMovies("");
});

/* =================================
   SEARCH BUTTONS
================================= */

function openSearch() {
  $("searchPanel").classList.add("open");

  $("searchPanel").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });

  setTimeout(() => searchInput?.focus(), 250);
}

$("headerSearchBtn")?.addEventListener("click", openSearch);

$("mobileSearchBtn")?.addEventListener("click", event => {
  event.preventDefault();
  openSearch();
});

$("profileBtn")?.addEventListener("click", () => {
  $("watchlist").scrollIntoView({
    behavior: "smooth"
  });
});

/* =================================
   HORIZONTAL RAIL CONTROLS
================================= */

document.querySelectorAll("[data-scroll]").forEach(button => {
  button.addEventListener("click", () => {
    const rail = $(button.dataset.scroll);

    if (!rail) return;

    rail.scrollBy({
      left: button.dataset.dir === "right"
        ? rail.clientWidth * 0.8
        : -rail.clientWidth * 0.8,
      behavior: "smooth"
    });
  });
});

/* =================================
   QUICK CATEGORIES
================================= */

document.querySelectorAll("[data-quick]").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-quick]").forEach(item => {
      item.classList.toggle("selected", item === button);
    });

    const mode = button.dataset.quick;

    const target = {
      movie: "movies",
      tv: "series",
      top: "topRated",
      upcoming: "upcoming",
      all: "trending"
    }[mode];

    if (mode === "all") {
      $("homeContent").hidden = false;
      $("searchResultsSection").hidden = true;
    }

    $(target)?.scrollIntoView({
      behavior: "smooth"
    });
  });
});

/* =================================
   GENRE FILTER
================================= */

document.querySelectorAll("[data-genre]").forEach(button => {
  button.addEventListener("click", async () => {
    $("searchResultsSection").hidden = false;
    $("homeContent").hidden = true;

    $("searchHeading").textContent =
      `${button.firstChild.textContent.trim()} Movies`;

    $("searchCount").textContent = "Loading...";

    $("searchResults").innerHTML =
      '<p class="empty-note">Finding movies...</p>';

    try {
      const data = await tmdb(
        `/discover/movie?with_genres=${button.dataset.genre}&sort_by=popularity.desc`
      );

      $("searchCount").textContent =
        `${(data.results || []).length} titles`;

      renderGrid(
        "searchResults",
        data.results || [],
        "No movies found."
      );

      $("searchResultsSection").scrollIntoView({
        behavior: "smooth"
      });

    } catch (error) {
      $("searchResults").innerHTML =
        `<p class="empty-note">${escapeHtml(error.message)}</p>`;
    }
  });
});

/* =================================
   NAVIGATION
================================= */

function setActiveNav() {
  const hash = location.hash.replace("#", "") || "home";

  document.querySelectorAll(".nav-link").forEach(link => {
    link.classList.toggle(
      "active",
      link.dataset.nav === hash
    );
  });

  document.querySelectorAll(".mobile-nav-link").forEach(link => {
    link.classList.toggle(
      "active",
      link.getAttribute("href") === `#${hash}`
    );
  });
}

window.addEventListener("hashchange", setActiveNav);

/* =================================
   START CINEMAX
================================= */

async function startCineMax() {
  renderWatchlist();
  renderRecent();

  const [trending] = await Promise.all([
    loadRail(
      "/trending/all/week",
      "trendingRail",
      "movie"
    ),

    loadRail(
      "/movie/popular",
      "popularRail",
      "movie"
    ),

    loadRail(
      "/tv/popular",
      "seriesRail",
      "tv"
    )
  ]);

  renderHero(trending);

  await Promise.all([
    loadRail(
      "/movie/top_rated",
      "topRatedRail",
      "movie"
    ),

    loadRail(
      "/movie/upcoming",
      "upcomingRail",
      "movie"
    )
  ]);

  setActiveNav();
}

startCineMax();
