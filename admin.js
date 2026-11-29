
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import {
  getDatabase,
  ref,
  get,
  set,
  remove
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

import {
  firebaseConfig,
  ADMIN_EMAIL,
  TMDB_API_KEY
} from "./firebase.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const $ = selector => document.querySelector(selector);

let selected = null;

const api = "https://api.themoviedb.org/3";

async function tmdbSearch(query) {
  const response = await fetch(
    `${api}/search/movie?query=${encodeURIComponent(query)}&api_key=${encodeURIComponent(TMDB_API_KEY)}&language=en-US`
  );

  if (!response.ok) throw new Error("TMDB search failed.");

  const data = await response.json();
  return data.results || [];
}

function safe(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function showMessage(message, error = false) {
  $("#message").textContent = message;
  $("#message").className = error
    ? "message error"
    : "message";
}

$("#loginBtn").addEventListener("click", async () => {
  try {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  } catch (error) {
    showMessage(error.message, true);
  }
});

$("#logoutBtn").addEventListener("click", () => {
  signOut(auth);
});

onAuthStateChanged(auth, async user => {
  if (!user) {
    $("#loginBox").classList.remove("hidden");
    $("#manager").classList.add("hidden");
    return;
  }

  if (
    (user.email || "").toLowerCase() !==
    ADMIN_EMAIL.toLowerCase()
  ) {
    await signOut(auth);
    $("#loginBox").classList.remove("hidden");
    showMessage("This Google account is not authorized.", true);
    return;
  }

  $("#loginBox").classList.add("hidden");
  $("#manager").classList.remove("hidden");
  $("#adminEmail").textContent = user.email;

  loadRows();
});

$("#movieSearch").addEventListener("input", debounce(async () => {
  const query = $("#movieSearch").value.trim();
  const box = $("#searchResults");

  selected = null;
  $("#selectedMovie").textContent =
    "Choose a movie from search results.";

  $("#saveBtn").disabled = true;

  if (query.length < 2) {
    box.innerHTML = "";
    return;
  }

  try {
    const results = await tmdbSearch(query);

    box.innerHTML = results.slice(0, 8).map(movie => `
      <button class="result" data-id="${movie.id}">
        <b>${safe(movie.title)}</b>
        <small>
          ${(movie.release_date || "").slice(0, 4)}
          · TMDB ID ${movie.id}
        </small>
      </button>
    `).join("") || `<p class="muted">No matching movies.</p>`;

    box.querySelectorAll(".result").forEach(button => {
      button.addEventListener("click", () => {
        const movie = results.find(
          item => String(item.id) === button.dataset.id
        );

        selected = movie;

        $("#selectedMovie").textContent =
          `${movie.title} · TMDB ID ${movie.id}`;

        $("#saveBtn").disabled = false;
        box.innerHTML = "";
      });
    });

  } catch (error) {
    box.textContent = error.message;
  }

}, 350));

$("#saveBtn").addEventListener("click", async () => {
  if (!selected) {
    return showMessage("Choose a movie first.", true);
  }

  const url = $("#downloadUrl").value.trim();

  try {
    const parsed = new URL(url);

    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error();
    }
  } catch {
    return showMessage(
      "Enter a valid http or https download URL.",
      true
    );
  }

  const payload = {
    id: selected.id,
    title: selected.title,
    url: url,
    poster_path: selected.poster_path || "",
    updatedAt: Date.now()
  };

  try {
    await set(
      ref(db, `downloads/${selected.id}`),
      payload
    );

    showMessage("Download link saved successfully.");

    resetForm();
    loadRows();

  } catch (error) {
    showMessage(error.message, true);
  }
});

function resetForm() {
  selected = null;

  $("#movieSearch").value = "";
  $("#downloadUrl").value = "";

  $("#selectedMovie").textContent =
    "Choose a movie from search results.";

  $("#saveBtn").disabled = true;
  $("#saveBtn").textContent = "Save Download";
  $("#cancelEdit").classList.add("hidden");
}

$("#cancelEdit").addEventListener("click", resetForm);

async function loadRows() {
  const body = $("#downloadRows");

  try {
    const snapshot = await get(ref(db, "downloads"));

    if (!snapshot.exists()) {
      body.innerHTML = `
        <tr>
          <td colspan="3" class="muted">
            No download links saved yet.
          </td>
        </tr>
      `;
      return;
    }

    const rows = Object.values(snapshot.val()).sort(
      (a, b) => (a.title || "").localeCompare(b.title || "")
    );

    body.innerHTML = rows.map(movie => `
      <tr>
        <td>
          <b>${safe(movie.title)}</b>
          <small>TMDB ID ${movie.id}</small>
        </td>
        <td>
          <a href="${safe(movie.url)}"
             target="_blank"
             rel="noopener noreferrer">Open URL</a>
        </td>
        <td>
          <button class="small-btn edit" data-id="${movie.id}">
            Edit
          </button>
          <button class="small-btn delete" data-id="${movie.id}">
            Delete
          </button>
        </td>
      </tr>
    `).join("");

    body.querySelectorAll(".edit").forEach(button => {
      button.addEventListener("click", () => {
        const movie = rows.find(
          item => String(item.id) === button.dataset.id
        );

        selected = {
          id: movie.id,
          title: movie.title,
          poster_path: movie.poster_path
        };

        $("#selectedMovie").textContent =
          `${movie.title} · TMDB ID ${movie.id}`;

        $("#downloadUrl").value = movie.url;
        $("#movieSearch").value = movie.title;
        $("#saveBtn").disabled = false;
        $("#saveBtn").textContent = "Update Download";
        $("#cancelEdit").classList.remove("hidden");

        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    body.querySelectorAll(".delete").forEach(button => {
      button.addEventListener("click", async () => {
        if (!confirm("Delete this download link?")) return;

        try {
          await remove(
            ref(db, `downloads/${button.dataset.id}`)
          );

          showMessage("Download link deleted.");
          loadRows();

        } catch (error) {
          showMessage(error.message, true);
        }
      });
    });

  } catch (error) {
    body.innerHTML = `
      <tr>
        <td colspan="3">${safe(error.message)}</td>
      </tr>
    `;
  }
}

function debounce(callback, delay) {
  let timer;

  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => callback(...args), delay);
  };
                }
