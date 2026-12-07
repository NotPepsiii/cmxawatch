/* ============================================================================
 * Pep Flick — Watch Party (100% Static / Serverless Vanilla JavaScript)
 * Ready to drop into any GitHub Pages repository alongside index.html & style.css.
 * ============================================================================ */

/**
 * ============================================================================
 * CONFIGURATION — Plug in your keys.json URL, TMDB key & Player Embed Format
 * ============================================================================
 */
const CONFIG = {
  // 1. KEYS DATABASE (Synced with your Discord bot's /key and /revoke commands)
  // Expected JSON schema:
  // {
  //   "users": {
  //     "PepCola": { "key": "KQBUHUU3qFC88Xsa", "expire": "2028-01-01" }
  //   }
  // }
  // The app tries each URL in order until one responds with valid JSON.
  KEYS_URLS: [
    "https://pepflick.com/keys.json",
    "https://raw.githubusercontent.com/NotPepsiii/cmxa3/main/keys.json",
    "./keys.json"
  ],

  // Built-in demo access key (remove or leave empty in production if desired)
  DEMO_USERS: {
    PepDever: { key: "Development", expire: "2099-12-31" }
  },

  // 2. TMDB API (Client-side movie/TV search, trending feed, & episode guide)
  TMDB_API_KEY: "35ee82bcad013e6a6237a0a087d7eb32",
  TMDB_BASE_URL: "https://api.themoviedb.org/3",
  TMDB_IMG_BASE: "https://image.tmdb.org/t/p",

  // 3. PLAYER EMBED URL FORMAT
  // Update these URL templates if you switch streaming embed providers.
  getEmbedUrl({ mediaType, tmdbId, season = 1, episode = 1 }) {
    if (!tmdbId) return "";
    if (mediaType === "tv") {
      return `https://embedmaster.link/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season)}/${encodeURIComponent(episode)}`;
    }
    return `https://embedmaster.link/movie/${encodeURIComponent(tmdbId)}`;
  },

  // 4. PEERJS PREFIX (Keeps Watch Party room IDs scoped to PepFlick)
  PEER_PREFIX: "pepflick-wp-",

  // 5. LOCALSTORAGE KEYS
  STORAGE: {
    USERNAME: "pf_username",
    KEY: "pf_key",
    EXPIRE: "pf_expire",
    SESSION: "pepflick_session"
  }
};

/**
 * ============================================================================
 * APPLICATION STATE
 * ============================================================================
 */
const state = {
  user: null, // { username, key, expire }
  pendingRoomFromUrl: null,
  generatedDraftCode: null,
  catalogType: "movie", // "movie" | "tv"

  // Watch Room / PeerJS state
  peer: null,
  isHost: false,
  roomCode: null,
  hostConn: null, // Guest -> Host DataConnection
  guestConns: new Map(), // Host -> Guest DataConnections (peerId -> { conn, username })
  members: [], // [{ peerId, username, isHost }]
  chatHistory: [], // [{ id, type: "chat"|"system", sender, isHost, text, timestamp }]

  // Playback / Media state
  currentMedia: null, // { tmdbId, mediaType, title, season, episode, numberOfSeasons, episodeName, durationSeconds }
  currentEpisodes: [],
  playback: {
    isPlaying: false,
    baseTimeSeconds: 0,
    updatedAt: Date.now(),
    durationSeconds: 2700
  },
  clockInterval: null,
  hubSearchTimer: null,
  roomSearchTimer: null,
  isScrubbing: false,
  adBlockEnabled: true,
  sidebarCollapsed: false,
  countdownTimer: null
};

/**
 * ============================================================================
 * DOM ELEMENT REFERENCES
 * ============================================================================
 */
const dom = {
  viewLoading: document.getElementById("view-loading"),
  viewLogin: document.getElementById("view-login"),
  viewApp: document.getElementById("view-app"),

  // Login
  loginForm: document.getElementById("login-form"),
  loginUsername: document.getElementById("login-username"),
  loginKey: document.getElementById("login-key"),
  btnLoginSubmit: document.getElementById("btn-login-submit"),
  btnLoginLabel: document.getElementById("btn-login-label"),
  loginError: document.getElementById("login-error"),
  loginErrorText: document.getElementById("login-error-text"),
  loginInviteBanner: document.getElementById("login-invite-banner"),
  loginInviteCode: document.getElementById("login-invite-code"),
  btnLoginHelp: document.getElementById("btn-login-help"),
  loginHelpDrawer: document.getElementById("login-help-drawer"),

  // Topbar & Navigation
  navBrandLink: document.getElementById("nav-brand-link"),
  navLinkHub: document.getElementById("nav-link-hub"),
  navLinkRoom: document.getElementById("nav-link-room"),
  navUsername: document.getElementById("nav-username"),
  navExpiry: document.getElementById("nav-expiry"),
  btnLogout: document.getElementById("btn-logout"),
  toastBanner: document.getElementById("toast-banner"),

  // Hub
  sectionHub: document.getElementById("section-hub"),
  hostInitialTitle: document.getElementById("host-initial-title"),
  btnCreateSession: document.getElementById("btn-create-session"),
  btnCreateCopyOnly: document.getElementById("btn-create-copy-only"),
  generatedLinkPreview: document.getElementById("generated-link-preview"),
  generatedRoomUrl: document.getElementById("generated-room-url"),
  btnEnterGeneratedRoom: document.getElementById("btn-enter-generated-room"),
  joinSessionForm: document.getElementById("join-session-form"),
  joinRoomInput: document.getElementById("join-room-input"),
  joinErrorText: document.getElementById("join-error-text"),
  hubSearchForm: document.getElementById("hub-search-form"),
  hubSearchInput: document.getElementById("hub-search-input"),
  btnHubSearchClear: document.getElementById("btn-hub-search-clear"),
  hubCatalogGrid: document.getElementById("hub-catalog-grid"),

  // Watch Room
  sectionRoom: document.getElementById("section-room"),
  roomCodeDisplay: document.getElementById("room-code-display"),
  btnCopyInvite: document.getElementById("btn-copy-invite"),
  btnCopyInviteText: document.getElementById("btn-copy-invite-text"),
  roomRoleLabel: document.getElementById("room-role-label"),
  roomConnStatus: document.getElementById("room-connection-status"),
  btnToggleSidebar: document.getElementById("btn-toggle-sidebar"),
  btnToggleSidebarText: document.getElementById("btn-toggle-sidebar-text"),
  btnLeaveRoom: document.getElementById("btn-leave-room"),
  roomWorkspace: document.getElementById("room-workspace"),

  // Theater & Player
  nowPlayingType: document.getElementById("now-playing-type"),
  nowPlayingSyncNote: document.getElementById("now-playing-sync-note"),
  nowPlayingTitle: document.getElementById("now-playing-title"),
  nowPlayingEpisode: document.getElementById("now-playing-episode"),
  btnAdblockToggle: document.getElementById("btn-adblock-toggle"),
  adblockToggleLabel: document.getElementById("adblock-toggle-label"),
  hostActionGroup: document.getElementById("host-action-group"),
  btnSyncCountdown: document.getElementById("btn-sync-countdown"),
  btnNextEpisode: document.getElementById("btn-next-episode"),
  btnToggleMediaPicker: document.getElementById("btn-toggle-media-picker"),
  playerEmptyState: document.getElementById("player-empty-state"),
  playerEmptyHeading: document.getElementById("player-empty-heading"),
  playerEmptyDesc: document.getElementById("player-empty-desc"),
  playerIframe: document.getElementById("player-iframe"),
  syncCountdownOverlay: document.getElementById("sync-countdown-overlay"),
  countdownNumber: document.getElementById("countdown-number"),
  countdownCaption: document.getElementById("countdown-caption"),
  countdownSub: document.getElementById("countdown-sub"),
  lateJoinSyncBanner: document.getElementById("late-join-sync-banner"),
  lateJoinTargetTime: document.getElementById("late-join-target-time"),
  btnLateJoinResync: document.getElementById("btn-late-join-resync"),
  btnLateJoinDismiss: document.getElementById("btn-late-join-dismiss"),
  syncPlaybackBar: document.getElementById("sync-playback-bar"),
  btnHostPlayPause: document.getElementById("btn-host-playpause"),
  btnHostBack10: document.getElementById("btn-host-back10"),
  btnHostFwd10: document.getElementById("btn-host-fwd10"),
  syncStatusText: document.getElementById("sync-status-text"),
  syncCurrentTime: document.getElementById("sync-current-time"),
  syncScrubRange: document.getElementById("sync-scrub-range"),
  syncDurationTime: document.getElementById("sync-duration-time"),

  // Host Media Picker & Episodes
  hostMediaPanel: document.getElementById("host-media-panel"),
  btnResyncAll: document.getElementById("btn-resync-all"),
  mediaSearchForm: document.getElementById("media-search-form"),
  mediaSearchInput: document.getElementById("media-search-input"),
  mediaSearchResults: document.getElementById("media-search-results"),
  directIdForm: document.getElementById("direct-id-form"),
  directMediaType: document.getElementById("direct-media-type"),
  directTmdbId: document.getElementById("direct-tmdb-id"),
  directSeason: document.getElementById("direct-season"),
  directEpisode: document.getElementById("direct-episode"),
  episodeDrawer: document.getElementById("episode-drawer"),
  episodeHostHint: document.getElementById("episode-host-hint"),
  seasonButtons: document.getElementById("season-buttons"),
  episodesGrid: document.getElementById("episodes-grid"),

  // Sidebar
  roomSidebar: document.getElementById("room-sidebar"),
  membersCount: document.getElementById("members-count"),
  membersList: document.getElementById("members-list"),
  chatMessages: document.getElementById("chat-messages"),
  chatForm: document.getElementById("chat-form"),
  chatInput: document.getElementById("chat-input")
};

/**
 * ============================================================================
 * UTILITIES
 * ============================================================================
 */
let toastTimeout = null;

function showToast(message) {
  dom.toastBanner.textContent = message;
  dom.toastBanner.classList.remove("hidden");
  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    dom.toastBanner.classList.add("hidden");
  }, 3200);
}

function generateRoomCode(length = 6) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < length; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function extractRoomCode(rawInput) {
  const trimmed = (rawInput || "").trim();
  if (!trimmed) return "";

  try {
    if (trimmed.includes("?room=") || trimmed.includes("&room=")) {
      const url = new URL(trimmed.startsWith("http") ? trimmed : `https://example.com/${trimmed}`);
      const param = url.searchParams.get("room");
      if (param) return param.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    }
  } catch {
    // Fall through to plain code cleanup
  }

  return trimmed.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function buildInviteLink(roomCode) {
  const url = new URL(window.location.href);
  url.search = `?room=${encodeURIComponent(roomCode)}`;
  url.hash = "";
  return url.toString();
}

function formatTime(ts) {
  const d = new Date(ts || Date.now());
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatClock(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(rem)}` : `${mins}:${pad(rem)}`;
}

function getLivePlaybackSeconds(playback = state.playback) {
  if (!playback) return 0;
  const duration = Math.max(60, Number(playback.durationSeconds) || 2700);
  const base = Math.max(0, Number(playback.baseTimeSeconds) || 0);
  if (!playback.isPlaying) {
    return Math.min(duration, Math.floor(base));
  }
  const elapsed = Math.max(0, (Date.now() - (Number(playback.updatedAt) || Date.now())) / 1000);
  return Math.min(duration, Math.floor(base + elapsed));
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  document.body.removeChild(textarea);
}

/**
 * ============================================================================
 * 1. AUTHENTICATION & KEYS.JSON VALIDATION
 * ============================================================================
 */
async function fetchKeysDatabase() {
  let lastError = null;

  for (const url of CONFIG.KEYS_URLS) {
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) {
        lastError = new Error(`HTTP ${response.status} from ${url}`);
        continue;
      }
      const json = await response.json();
      if (json && typeof json === "object" && json.users) {
        return {
          ...json,
          users: {
            ...(CONFIG.DEMO_USERS || {}),
            ...json.users
          }
        };
      }
      lastError = new Error(`Invalid keys.json structure from ${url}`);
    } catch (err) {
      lastError = err;
    }
  }

  if (CONFIG.DEMO_USERS && Object.keys(CONFIG.DEMO_USERS).length > 0) {
    return { users: { ...CONFIG.DEMO_USERS } };
  }

  throw lastError || new Error("Could not load keys.json from any configured source.");
}

function validateUserRecord(keysJson, username, key) {
  const userRecord = keysJson.users[username];
  if (!userRecord) {
    return { ok: false, error: "Your key has been revoked or username was not found." };
  }
  if (userRecord.key !== key) {
    return { ok: false, error: "Incorrect Access Key. Please check the key given by Pepsi." };
  }
  const expireTime = new Date(userRecord.expire).getTime();
  if (isNaN(expireTime)) {
    return { ok: false, error: "Invalid expiration date stored in database. Contact support." };
  }
  if (Date.now() > expireTime) {
    return {
      ok: false,
      error: `Your access key expired on ${userRecord.expire}. Use the Discord bot to request a new key.`
    };
  }
  return { ok: true, userRecord };
}

function saveSession(userObj) {
  state.user = userObj;
  localStorage.setItem(CONFIG.STORAGE.USERNAME, userObj.username);
  localStorage.setItem(CONFIG.STORAGE.KEY, userObj.key);
  localStorage.setItem(CONFIG.STORAGE.EXPIRE, userObj.expire);
  localStorage.setItem(CONFIG.STORAGE.SESSION, JSON.stringify(userObj));
}

function clearSession() {
  state.user = null;
  localStorage.removeItem(CONFIG.STORAGE.USERNAME);
  localStorage.removeItem(CONFIG.STORAGE.KEY);
  localStorage.removeItem(CONFIG.STORAGE.EXPIRE);
  localStorage.removeItem(CONFIG.STORAGE.SESSION);
}

async function validateExistingSessionOnLoad() {
  const storedUsername = localStorage.getItem(CONFIG.STORAGE.USERNAME);
  const storedKey = localStorage.getItem(CONFIG.STORAGE.KEY);

  if (!storedUsername || !storedKey) {
    clearSession();
    showLoginView();
    return;
  }

  try {
    const keysJson = await fetchKeysDatabase();
    const check = validateUserRecord(keysJson, storedUsername, storedKey);
    if (!check.ok) {
      clearSession();
      showLoginView(check.error);
      return;
    }

    saveSession({
      username: storedUsername,
      key: storedKey,
      expire: check.userRecord.expire
    });
    enterAuthenticatedApp();
  } catch (err) {
    console.error("Session validation failed:", err);
    clearSession();
    showLoginView("Unable to verify key database. Please sign in again.");
  }
}

function showLoginView(errorMessage = null) {
  dom.viewLoading.classList.add("hidden");
  dom.viewApp.classList.add("hidden");
  dom.viewLogin.classList.remove("hidden");

  if (state.pendingRoomFromUrl) {
    dom.loginInviteCode.textContent = state.pendingRoomFromUrl;
    dom.loginInviteBanner.classList.remove("hidden");
  } else {
    dom.loginInviteBanner.classList.add("hidden");
  }

  if (errorMessage) {
    dom.loginErrorText.textContent = errorMessage;
    dom.loginError.classList.remove("hidden");
  } else {
    dom.loginError.classList.add("hidden");
  }
}

function enterAuthenticatedApp() {
  dom.viewLoading.classList.add("hidden");
  dom.viewLogin.classList.add("hidden");
  dom.viewApp.classList.remove("hidden");

  // Display authenticated username and key expiry status in top navigation bar
  dom.navUsername.textContent = state.user.username;
  const daysLeft = Math.ceil((new Date(state.user.expire).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  dom.navExpiry.textContent = `Exp: ${state.user.expire} (${daysLeft}d left)`;
  dom.navExpiry.classList.toggle("is-expiring", daysLeft <= 14);

  // Load Watch Party Hub catalog
  loadHubCatalog(state.catalogType);

  // If user arrived via ?room=CODE invite link, enter that Watch Party automatically
  if (state.pendingRoomFromUrl) {
    const code = state.pendingRoomFromUrl;
    state.pendingRoomFromUrl = null;
    joinWatchRoom(code);
  } else {
    showHubSection();
  }
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const username = dom.loginUsername.value.trim();
  const key = dom.loginKey.value.trim();

  if (!username || !key) {
    showLoginView("Please fill in both your username and access key.");
    return;
  }

  dom.btnLoginSubmit.disabled = true;
  dom.btnLoginLabel.textContent = "Verifying Access...";
  dom.loginError.classList.add("hidden");

  try {
    const keysJson = await fetchKeysDatabase();
    const check = validateUserRecord(keysJson, username, key);
    if (!check.ok) {
      showLoginView(check.error);
      return;
    }

    saveSession({
      username,
      key,
      expire: check.userRecord.expire
    });
    dom.loginForm.reset();
    enterAuthenticatedApp();
  } catch (err) {
    console.error("Login fetch error:", err);
    showLoginView("keys.json could not be loaded. Check your connection and try again.");
  } finally {
    dom.btnLoginSubmit.disabled = false;
    dom.btnLoginLabel.textContent = "Unlock PepFlick";
  }
}

function handleLogout() {
  leaveWatchRoom(false);
  clearSession();
  showLoginView();
}

/**
 * ============================================================================
 * 2. TMDB CLIENT-SIDE FETCHING (Catalog, Search, & TV Season Episodes)
 * ============================================================================
 */
async function tmdbFetch(path) {
  const sep = path.includes("?") ? "&" : "?";
  const url = `${CONFIG.TMDB_BASE_URL}${path}${sep}api_key=${CONFIG.TMDB_API_KEY}&language=en-US`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`TMDB error HTTP ${res.status}`);
  return res.json();
}

function renderHubCatalogCards(items, forcedType = null) {
  dom.hubCatalogGrid.innerHTML = "";
  for (const item of items) {
    const mType = forcedType || item.media_type || state.catalogType;
    if (mType !== "movie" && mType !== "tv") continue;
    const title = item.title || item.name || "Untitled";
    const year = (item.release_date || item.first_air_date || "").slice(0, 4) || "2026";
    const rating = item.vote_average ? item.vote_average.toFixed(1) : "N/A";
    const typeLabel = mType === "tv" ? "TV Series" : "Movie";
    const poster = `${CONFIG.TMDB_IMG_BASE}/w342${item.poster_path}`;

    const card = document.createElement("button");
    card.type = "button";
    card.className = "catalog-card";
    card.innerHTML = `
      <div class="catalog-poster-wrap">
        <img src="${escapeHtml(poster)}" alt="${escapeHtml(title)}" referrerpolicy="no-referrer" loading="lazy" />
      </div>
      <div class="catalog-card-body">
        <div class="catalog-card-title">${escapeHtml(title)}</div>
        <div class="catalog-card-meta">${escapeHtml(typeLabel)} · ${escapeHtml(year)} · ★ ${escapeHtml(rating)}</div>
        <span class="catalog-card-cta">Start Watch Party →</span>
      </div>
    `;
    card.addEventListener("click", async () => {
      const roomCode = generateRoomCode(6);
      const mediaObj = await buildMediaPayloadFromTmdb(item.id, mType, 1, 1);
      createWatchRoom(roomCode, mediaObj);
    });
    dom.hubCatalogGrid.appendChild(card);
  }
}

async function loadHubCatalog(type = "movie") {
  state.catalogType = type;
  if (dom.hubSearchInput && dom.hubSearchInput.value.trim()) {
    await searchHubCatalog(dom.hubSearchInput.value.trim());
    return;
  }

  dom.hubCatalogGrid.innerHTML = `<p style="color: var(--text-secondary); font-size: 13px;">Loading ${type === "tv" ? "TV shows" : "movies"}...</p>`;

  try {
    const data = await tmdbFetch(`/trending/${type}/day`);
    const items = (data.results || []).filter((item) => item.poster_path).slice(0, 12);

    if (items.length === 0) {
      dom.hubCatalogGrid.innerHTML = `<p style="color: var(--text-secondary); font-size: 13px;">No trending titles available.</p>`;
      return;
    }

    renderHubCatalogCards(items, type);
  } catch (err) {
    console.error("Catalog load failed:", err);
    dom.hubCatalogGrid.innerHTML = `<p style="color: var(--text-secondary); font-size: 13px;">Could not load TMDB catalog right now.</p>`;
  }
}

async function searchHubCatalog(query) {
  const cleanQuery = (query || "").trim();
  if (!cleanQuery) {
    dom.btnHubSearchClear.classList.add("hidden");
    await loadHubCatalog(state.catalogType);
    return;
  }

  dom.btnHubSearchClear.classList.remove("hidden");
  dom.hubCatalogGrid.innerHTML = `<p style="color: var(--text-secondary); font-size: 13px;">Searching TMDB for "${escapeHtml(cleanQuery)}"...</p>`;

  try {
    const data = await tmdbFetch(`/search/multi?query=${encodeURIComponent(cleanQuery)}`);
    const items = (data.results || [])
      .filter((i) => (i.media_type === "movie" || i.media_type === "tv") && i.poster_path)
      .slice(0, 18);

    if (items.length === 0) {
      dom.hubCatalogGrid.innerHTML = `<p style="color: var(--text-secondary); font-size: 13px;">No movies or TV shows matched "${escapeHtml(cleanQuery)}".</p>`;
      return;
    }

    renderHubCatalogCards(items);
  } catch (err) {
    console.error("Hub search failed:", err);
    dom.hubCatalogGrid.innerHTML = `<p style="color: #fca5a5; font-size: 13px;">Search failed. Please try again.</p>`;
  }
}

async function buildMediaPayloadFromTmdb(tmdbId, mediaType, season = 1, episode = 1) {
  const fallbackDuration = mediaType === "tv" ? 2700 : 5400;
  try {
    const details = await tmdbFetch(`/${mediaType}/${tmdbId}`);
    let episodeName = "";
    let durationSeconds =
      mediaType === "movie"
        ? (Number(details.runtime) ? Number(details.runtime) * 60 : fallbackDuration)
        : (Array.isArray(details.episode_run_time) && details.episode_run_time[0]
            ? Number(details.episode_run_time[0]) * 60
            : fallbackDuration);

    if (mediaType === "tv") {
      try {
        const seasonData = await tmdbFetch(`/tv/${tmdbId}/season/${season}`);
        const ep = (seasonData.episodes || []).find((e) => e.episode_number === Number(episode));
        if (ep) {
          if (ep.name) episodeName = ep.name;
          if (Number(ep.runtime)) durationSeconds = Number(ep.runtime) * 60;
        }
      } catch {
        // Non-fatal if season lookup fails
      }
    }
    return {
      tmdbId: Number(tmdbId),
      mediaType,
      title: details.title || details.name || `TMDB #${tmdbId}`,
      season: Number(season) || 1,
      episode: Number(episode) || 1,
      numberOfSeasons: details.number_of_seasons || 1,
      episodeName,
      durationSeconds
    };
  } catch {
    return {
      tmdbId: Number(tmdbId),
      mediaType,
      title: `${mediaType === "tv" ? "TV Show" : "Movie"} #${tmdbId}`,
      season: Number(season) || 1,
      episode: Number(episode) || 1,
      numberOfSeasons: 1,
      episodeName: "",
      durationSeconds: fallbackDuration
    };
  }
}

async function executeRoomMediaSearch(rawQuery) {
  if (!state.isHost) return;
  const query = (rawQuery || "").trim();
  if (!query) {
    dom.mediaSearchResults.innerHTML = "";
    dom.mediaSearchResults.classList.add("hidden");
    return;
  }

  dom.mediaSearchResults.classList.remove("hidden");
  dom.mediaSearchResults.innerHTML = `<p style="color: var(--text-secondary); font-size: 13px;">Searching TMDB...</p>`;

  try {
    const data = await tmdbFetch(`/search/multi?query=${encodeURIComponent(query)}`);
    const items = (data.results || [])
      .filter((i) => (i.media_type === "movie" || i.media_type === "tv") && i.poster_path)
      .slice(0, 12);

    if (items.length === 0) {
      dom.mediaSearchResults.innerHTML = `<p style="color: var(--text-secondary); font-size: 13px;">No matching movies or shows found.</p>`;
      return;
    }

    dom.mediaSearchResults.innerHTML = "";
    for (const item of items) {
      const mType = item.media_type;
      const title = item.title || item.name || "Untitled";
      const year = (item.release_date || item.first_air_date || "").slice(0, 4) || "";
      const poster = `${CONFIG.TMDB_IMG_BASE}/w185${item.poster_path}`;

      const card = document.createElement("button");
      card.type = "button";
      card.className = "catalog-card";
      card.innerHTML = `
        <div class="catalog-poster-wrap">
          <img src="${escapeHtml(poster)}" alt="${escapeHtml(title)}" referrerpolicy="no-referrer" loading="lazy" />
        </div>
        <div class="catalog-card-body">
          <div class="catalog-card-title">${escapeHtml(title)}</div>
          <div class="catalog-card-meta">${mType === "tv" ? "Series" : "Movie"}${year ? ` · ${escapeHtml(year)}` : ""}</div>
        </div>
      `;
      card.addEventListener("click", async () => {
        const payload = await buildMediaPayloadFromTmdb(item.id, mType, 1, 1);
        hostSetMedia(payload);
        dom.hostMediaPanel.classList.add("hidden");
      });
      dom.mediaSearchResults.appendChild(card);
    }
  } catch (err) {
    console.error("Search failed:", err);
    dom.mediaSearchResults.innerHTML = `<p style="color: #fca5a5; font-size: 13px;">Search failed. Please try again.</p>`;
  }
}

async function handleMediaSearch(e) {
  e.preventDefault();
  await executeRoomMediaSearch(dom.mediaSearchInput.value);
}

async function handleDirectIdLoad(e) {
  e.preventDefault();
  if (!state.isHost) return;

  const mediaType = dom.directMediaType.value;
  const tmdbId = parseInt(dom.directTmdbId.value, 10);
  const season = parseInt(dom.directSeason.value, 10) || 1;
  const episode = parseInt(dom.directEpisode.value, 10) || 1;

  if (!tmdbId || tmdbId < 1) {
    showToast("Enter a valid TMDB ID.");
    return;
  }

  const payload = await buildMediaPayloadFromTmdb(tmdbId, mediaType, season, episode);
  hostSetMedia(payload);
  dom.hostMediaPanel.classList.add("hidden");
}

/**
 * ============================================================================
 * 3. NAVIGATION & WATCH PARTY HUB ACTIONS
 * ============================================================================
 */
function showHubSection() {
  dom.sectionRoom.classList.add("hidden");
  dom.sectionHub.classList.remove("hidden");
  dom.navLinkHub.classList.add("is-active");
  if (state.roomCode) {
    dom.navLinkRoom.classList.remove("hidden");
    dom.navLinkRoom.classList.remove("is-active");
  } else {
    dom.navLinkRoom.classList.add("hidden");
  }
}

function showRoomSection() {
  dom.sectionHub.classList.add("hidden");
  dom.sectionRoom.classList.remove("hidden");
  dom.navLinkHub.classList.remove("is-active");
  dom.navLinkRoom.classList.remove("hidden");
  dom.navLinkRoom.classList.add("is-active");
  dom.navLinkRoom.textContent = `Room: ${state.roomCode}`;
}

async function resolveOptionalInitialMedia() {
  const query = dom.hostInitialTitle.value.trim();
  if (!query) return null;

  try {
    const data = await tmdbFetch(`/search/multi?query=${encodeURIComponent(query)}`);
    const top = (data.results || []).find((i) => i.media_type === "movie" || i.media_type === "tv");
    if (top) {
      return await buildMediaPayloadFromTmdb(top.id, top.media_type, 1, 1);
    }
  } catch (err) {
    console.warn("Could not pre-load optional title:", err);
  }
  return null;
}

async function handleCreateSessionClick() {
  const code = state.generatedDraftCode || generateRoomCode(6);
  state.generatedDraftCode = null;
  dom.generatedLinkPreview.classList.add("hidden");

  const initialMedia = await resolveOptionalInitialMedia();
  createWatchRoom(code, initialMedia);
}

async function handleGenerateCopyOnly() {
  const code = generateRoomCode(6);
  state.generatedDraftCode = code;
  const inviteUrl = buildInviteLink(code);

  try {
    await copyTextToClipboard(inviteUrl);
    showToast(`Invite link copied for room ${code}! Click Enter Room to host.`);
  } catch {
    showToast(`Generated room ${code}.`);
  }

  dom.generatedRoomUrl.textContent = inviteUrl;
  dom.generatedLinkPreview.classList.remove("hidden");
}

function handleJoinSessionSubmit(e) {
  e.preventDefault();
  dom.joinErrorText.classList.add("hidden");

  const code = extractRoomCode(dom.joinRoomInput.value);
  if (code.length < 4) {
    dom.joinErrorText.textContent = "Please enter a valid 5–6 character room code or invite link.";
    dom.joinErrorText.classList.remove("hidden");
    return;
  }

  joinWatchRoom(code);
}

/**
 * ============================================================================
 * 4. SERVERLESS PEERJS WATCH ROOM (HOST + GUEST SYNC)
 * ============================================================================
 */
function destroyPeer() {
  stopPlaybackClockLoop();
  if (state.countdownTimer) {
    clearInterval(state.countdownTimer);
    state.countdownTimer = null;
  }
  dom.syncCountdownOverlay.classList.add("hidden");
  dom.lateJoinSyncBanner.classList.add("hidden");
  dom.syncPlaybackBar.classList.add("hidden");

  if (state.hostConn) {
    try {
      state.hostConn.close();
    } catch {}
    state.hostConn = null;
  }

  for (const { conn } of state.guestConns.values()) {
    try {
      conn.close();
    } catch {}
  }
  state.guestConns.clear();

  if (state.peer) {
    try {
      state.peer.destroy();
    } catch {}
    state.peer = null;
  }
}

function setConnectionStatus(text, statusType = "normal") {
  dom.roomConnStatus.textContent = text;
  dom.roomConnStatus.classList.remove("is-connected", "is-error");
  if (statusType === "connected") dom.roomConnStatus.classList.add("is-connected");
  if (statusType === "error") dom.roomConnStatus.classList.add("is-error");
}

function createWatchRoom(roomCode, initialMedia = null) {
  if (typeof Peer === "undefined") {
    showToast("PeerJS library failed to load. Refresh the page.");
    return;
  }

  destroyPeer();

  state.isHost = true;
  state.roomCode = roomCode;
  state.currentMedia = initialMedia;
  state.currentEpisodes = [];
  state.chatHistory = [];
  state.members = [
    {
      peerId: `${CONFIG.PEER_PREFIX}${roomCode}`,
      username: state.user.username,
      isHost: true
    }
  ];

  // Update URL cleanly with ?room=CODE without reloading
  window.history.replaceState({}, "", `?room=${encodeURIComponent(roomCode)}`);

  setupRoomUI();
  setConnectionStatus("Creating room...", "normal");

  const peerId = `${CONFIG.PEER_PREFIX}${roomCode}`;
  const peer = new Peer(peerId, { debug: 1 });
  state.peer = peer;

  peer.on("open", () => {
    setConnectionStatus("Room Live", "connected");
    addSystemMessage(`Room ${roomCode} created. Share the invite link so friends can join.`);
    renderMembersList();
    if (state.currentMedia) {
      state.playback = {
        isPlaying: true,
        baseTimeSeconds: 0,
        updatedAt: Date.now(),
        durationSeconds: state.currentMedia.durationSeconds || (state.currentMedia.mediaType === "tv" ? 2700 : 5400)
      };
      startPlaybackClockLoop();
      applyMediaToTheater(state.currentMedia, true);
    } else {
      dom.hostMediaPanel.classList.remove("hidden");
    }
  });

  peer.on("connection", (conn) => {
    conn.on("data", (payload) => {
      handleHostIncomingData(conn, payload);
    });

    conn.on("close", () => {
      const entry = state.guestConns.get(conn.peer);
      if (entry) {
        state.guestConns.delete(conn.peer);
        state.members = state.members.filter((m) => m.peerId !== conn.peer);
        renderMembersList();
        const sysMsg = createSystemMessageObj(`${entry.username} left the watch party.`);
        appendChatMessage(sysMsg);
        broadcastToGuests({ type: "MEMBERS_UPDATE", members: state.members });
        broadcastToGuests({ type: "CHAT_MESSAGE", message: sysMsg });
      }
    });
  });

  peer.on("error", (err) => {
    console.error("Host PeerJS error:", err);
    if (err.type === "unavailable-id") {
      const freshCode = generateRoomCode(6);
      showToast(`Code ${roomCode} was in use. Switched to ${freshCode}.`);
      createWatchRoom(freshCode, initialMedia);
    } else {
      setConnectionStatus(`P2P Error (${err.type})`, "error");
    }
  });
}

function joinWatchRoom(roomCode) {
  if (typeof Peer === "undefined") {
    showToast("PeerJS library failed to load. Refresh the page.");
    return;
  }

  destroyPeer();

  state.isHost = false;
  state.roomCode = roomCode;
  state.currentMedia = null;
  state.currentEpisodes = [];
  state.chatHistory = [];
  state.members = [];

  window.history.replaceState({}, "", `?room=${encodeURIComponent(roomCode)}`);

  setupRoomUI();
  setConnectionStatus("Connecting to Host...", "normal");

  const guestId = `${CONFIG.PEER_PREFIX}guest-${Math.random().toString(36).slice(2, 9)}`;
  const peer = new Peer(guestId, { debug: 1 });
  state.peer = peer;

  peer.on("open", () => {
    const hostPeerId = `${CONFIG.PEER_PREFIX}${roomCode}`;
    const conn = peer.connect(hostPeerId, {
      reliable: true,
      metadata: { username: state.user.username }
    });
    state.hostConn = conn;

    conn.on("open", () => {
      setConnectionStatus("Connected to Host", "connected");
      conn.send({
        type: "JOIN",
        username: state.user.username
      });
    });

    conn.on("data", (payload) => {
      handleGuestIncomingData(payload);
    });

    conn.on("close", () => {
      setConnectionStatus("Host Disconnected", "error");
      appendChatMessage(createSystemMessageObj("Host ended the watch party or lost connection."));
    });

    conn.on("error", (err) => {
      console.error("Guest connection error:", err);
      setConnectionStatus("Connection Failed", "error");
    });
  });

  peer.on("error", (err) => {
    console.error("Guest PeerJS error:", err);
    if (err.type === "peer-unavailable") {
      setConnectionStatus("Room Not Found", "error");
      appendChatMessage(
        createSystemMessageObj(`Room ${roomCode} was not found or the Host is offline.`)
      );
      showToast(`Room ${roomCode} not found.`);
    } else {
      setConnectionStatus(`P2P Error (${err.type})`, "error");
    }
  });
}

function leaveWatchRoom(navigateToHub = true) {
  destroyPeer();
  state.roomCode = null;
  state.isHost = false;
  state.currentMedia = null;
  state.members = [];
  state.chatHistory = [];
  dom.playerIframe.src = "about:blank";
  dom.playerIframe.classList.add("hidden");
  dom.playerEmptyState.classList.remove("hidden");
  dom.episodeDrawer.classList.add("hidden");
  dom.hostMediaPanel.classList.add("hidden");

  // Clean URL query param
  window.history.replaceState({}, "", window.location.pathname);

  if (navigateToHub) {
    showHubSection();
  }
}

function setupRoomUI() {
  showRoomSection();
  dom.roomCodeDisplay.textContent = state.roomCode;
  dom.roomRoleLabel.textContent = state.isHost ? "Host" : "Viewer";
  dom.chatMessages.innerHTML = "";
  dom.membersList.innerHTML = "";
  dom.membersCount.textContent = "0";

  // Host-only controls visibility
  dom.hostActionGroup.classList.toggle("hidden", !state.isHost);
  dom.hostMediaPanel.classList.add("hidden");
  dom.btnNextEpisode.classList.add("hidden");

  if (state.isHost) {
    dom.nowPlayingSyncNote.textContent = "You control room playback";
    dom.playerEmptyHeading.textContent = "Pick a movie or show to start the party";
    dom.playerEmptyDesc.textContent = "Search TMDB or enter a TMDB ID below—all members will sync automatically.";
  } else {
    dom.nowPlayingSyncNote.textContent = "Synced to Room Host";
    dom.playerEmptyHeading.textContent = "Waiting for Host to pick a movie or show";
    dom.playerEmptyDesc.textContent = "Your video player will load automatically as soon as the Host selects a title.";
  }

  dom.nowPlayingType.textContent = "Watch Room";
  dom.nowPlayingTitle.textContent = "No media loaded yet";
  dom.nowPlayingEpisode.classList.add("hidden");
  dom.playerIframe.classList.add("hidden");
  dom.playerIframe.src = "about:blank";
  dom.playerEmptyState.classList.remove("hidden");
  dom.episodeDrawer.classList.add("hidden");
}

/* ---------- Host PeerJS Message Routing ---------- */
function broadcastToGuests(packet) {
  for (const { conn } of state.guestConns.values()) {
    if (conn.open) {
      conn.send(packet);
    }
  }
}

function handleHostIncomingData(conn, payload) {
  if (!payload || typeof payload !== "object") return;

  if (payload.type === "JOIN") {
    const username = String(payload.username || "Guest").slice(0, 32);
    state.guestConns.set(conn.peer, { conn, username });
    state.members = state.members.filter((m) => m.peerId !== conn.peer);
    state.members.push({ peerId: conn.peer, username, isHost: false });

    renderMembersList();

    const sysMsg = createSystemMessageObj(`${username} joined the watch party.`);
    appendChatMessage(sysMsg);

    // Send full initial state (including live playback timestamp) to late-joining guest
    const snapshotPlayback = state.currentMedia
      ? {
          ...state.playback,
          baseTimeSeconds: getLivePlaybackSeconds(),
          updatedAt: Date.now()
        }
      : state.playback;

    conn.send({
      type: "ROOM_STATE",
      members: state.members,
      media: state.currentMedia,
      playback: snapshotPlayback,
      chatHistory: state.chatHistory.slice(-50)
    });

    // Notify all other guests
    for (const [peerId, entry] of state.guestConns.entries()) {
      if (peerId !== conn.peer && entry.conn.open) {
        entry.conn.send({ type: "MEMBERS_UPDATE", members: state.members });
        entry.conn.send({ type: "CHAT_MESSAGE", message: sysMsg });
      }
    }
  } else if (payload.type === "CHAT") {
    const entry = state.guestConns.get(conn.peer);
    const senderName = entry ? entry.username : "Guest";
    const text = String(payload.text || "").trim().slice(0, 500);
    if (!text) return;

    const msgObj = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: "chat",
      sender: senderName,
      isHost: false,
      text,
      timestamp: Date.now()
    };

    appendChatMessage(msgObj);
    broadcastToGuests({ type: "CHAT_MESSAGE", message: msgObj });
  }
}

/* ---------- Guest PeerJS Message Routing ---------- */
function handleGuestIncomingData(payload) {
  if (!payload || typeof payload !== "object") return;

  if (payload.type === "ROOM_STATE") {
    state.members = payload.members || [];
    renderMembersList();

    dom.chatMessages.innerHTML = "";
    state.chatHistory = [];
    for (const msg of payload.chatHistory || []) {
      appendChatMessage(msg);
    }

    if (payload.playback) {
      state.playback = payload.playback;
      startPlaybackClockLoop();
    }

    if (payload.media) {
      applyMediaToTheater(payload.media, true);
      const liveSeconds = getLivePlaybackSeconds(state.playback);
      if (liveSeconds >= 3) {
        showLateJoinSyncBanner(liveSeconds);
        scheduleIframeSyncForLateJoiner(liveSeconds);
        appendChatMessage(
          createSystemMessageObj(`Party already in progress — synced clock to ${formatClock(liveSeconds)}.`)
        );
      }
    }
  } else if (payload.type === "MEMBERS_UPDATE") {
    state.members = payload.members || [];
    renderMembersList();
  } else if (payload.type === "CHAT_MESSAGE") {
    if (payload.message) {
      appendChatMessage(payload.message);
    }
  } else if (payload.type === "MEDIA_UPDATE") {
    if (payload.playback) {
      state.playback = payload.playback;
      startPlaybackClockLoop();
    }
    dom.lateJoinSyncBanner.classList.add("hidden");
    if (payload.media) {
      applyMediaToTheater(payload.media, Boolean(payload.reload));
    }
  } else if (payload.type === "PLAYBACK_SYNC") {
    if (payload.playback) {
      const prevSeconds = getLivePlaybackSeconds(state.playback);
      state.playback = payload.playback;
      startPlaybackClockLoop();
      renderPlaybackClockUI();
      const targetSeconds = getLivePlaybackSeconds(state.playback);
      attemptIframeTimeSync(targetSeconds, state.playback.isPlaying);

      if (payload.showSyncBanner || Math.abs(targetSeconds - prevSeconds) >= 5) {
        showLateJoinSyncBanner(targetSeconds);
      }
    }
  } else if (payload.type === "SYNC_COUNTDOWN") {
    runSyncCountdownOverlay(payload.startedBy || "Host");
  }
}

/* ---------- Live Room Sync Clock & Late-Joiner Alignment ---------- */
function startPlaybackClockLoop() {
  stopPlaybackClockLoop();
  renderPlaybackClockUI();
  state.clockInterval = setInterval(() => {
    renderPlaybackClockUI();
  }, 500);
}

function stopPlaybackClockLoop() {
  if (state.clockInterval) {
    clearInterval(state.clockInterval);
    state.clockInterval = null;
  }
}

function renderPlaybackClockUI() {
  if (!state.currentMedia) {
    dom.syncPlaybackBar.classList.add("hidden");
    return;
  }

  dom.syncPlaybackBar.classList.remove("hidden");
  const duration = Math.max(60, Number(state.playback.durationSeconds) || 2700);
  const current = getLivePlaybackSeconds(state.playback);

  dom.syncCurrentTime.textContent = formatClock(current);
  dom.syncDurationTime.textContent = formatClock(duration);
  dom.syncScrubRange.max = String(duration);
  if (!state.isScrubbing) {
    dom.syncScrubRange.value = String(current);
  }
  dom.syncScrubRange.disabled = !state.isHost;

  dom.btnHostPlayPause.classList.toggle("hidden", !state.isHost);
  dom.btnHostBack10.classList.toggle("hidden", !state.isHost);
  dom.btnHostFwd10.classList.toggle("hidden", !state.isHost);

  dom.btnHostPlayPause.textContent = state.playback.isPlaying ? "Pause Clock" : "Resume Clock";
  dom.syncStatusText.textContent = state.playback.isPlaying ? "Synced · Playing" : "Synced · Paused";

  if (!dom.lateJoinSyncBanner.classList.contains("hidden")) {
    dom.lateJoinTargetTime.textContent = formatClock(current);
  }
}

function showLateJoinSyncBanner(seconds) {
  dom.lateJoinTargetTime.textContent = formatClock(seconds);
  dom.lateJoinSyncBanner.classList.remove("hidden");
}

function attemptIframeTimeSync(targetSeconds, shouldPlay = true) {
  const win = dom.playerIframe && dom.playerIframe.contentWindow;
  if (!win) return;
  const sec = Math.max(0, Math.floor(Number(targetSeconds) || 0));
  const messages = [
    { event: "command", func: "seekTo", args: [sec, true] },
    { type: "seek", time: sec, currentTime: sec },
    { action: "seek", seconds: sec },
    { method: "setCurrentTime", value: sec },
    { event: shouldPlay ? "play" : "pause", time: sec }
  ];
  for (const msg of messages) {
    try {
      win.postMessage(msg, "*");
      win.postMessage(JSON.stringify(msg), "*");
    } catch {
      // Cross-origin embeds may ignore postMessage; visual sync banner stays accurate
    }
  }
}

function scheduleIframeSyncForLateJoiner(targetSeconds) {
  const onLoad = () => {
    setTimeout(() => {
      attemptIframeTimeSync(getLivePlaybackSeconds(), state.playback.isPlaying);
    }, 900);
    setTimeout(() => {
      attemptIframeTimeSync(getLivePlaybackSeconds(), state.playback.isPlaying);
    }, 2200);
  };
  dom.playerIframe.addEventListener("load", onLoad, { once: true });
  setTimeout(() => attemptIframeTimeSync(targetSeconds, state.playback.isPlaying), 1200);
}

function hostBroadcastPlayback(nextPlayback, { showSyncBanner = false, systemNote = null } = {}) {
  if (!state.isHost || !state.currentMedia) return;
  state.playback = nextPlayback;
  startPlaybackClockLoop();

  broadcastToGuests({
    type: "PLAYBACK_SYNC",
    playback: state.playback,
    showSyncBanner
  });

  if (systemNote) {
    const sysMsg = createSystemMessageObj(systemNote);
    appendChatMessage(sysMsg);
    broadcastToGuests({ type: "CHAT_MESSAGE", message: sysMsg });
  }
}

/* ---------- Host Media Broadcasting & Next Episode ---------- */
function hostSetMedia(mediaObj, forceReload = true) {
  if (!state.isHost) return;
  state.currentMedia = mediaObj;
  state.playback = {
    isPlaying: true,
    baseTimeSeconds: 0,
    updatedAt: Date.now(),
    durationSeconds: mediaObj.durationSeconds || (mediaObj.mediaType === "tv" ? 2700 : 5400)
  };
  dom.lateJoinSyncBanner.classList.add("hidden");
  startPlaybackClockLoop();
  applyMediaToTheater(mediaObj, forceReload);

  broadcastToGuests({
    type: "MEDIA_UPDATE",
    media: mediaObj,
    playback: state.playback,
    reload: forceReload
  });

  const label =
    mediaObj.mediaType === "tv"
      ? `${mediaObj.title} (S${mediaObj.season} Ep ${mediaObj.episode})`
      : mediaObj.title;
  const sysMsg = createSystemMessageObj(`${state.user.username} changed playback to ${label}.`);
  appendChatMessage(sysMsg);
  broadcastToGuests({ type: "CHAT_MESSAGE", message: sysMsg });
}

async function handleHostPlayNextEpisode() {
  if (!state.isHost || !state.currentMedia || state.currentMedia.mediaType !== "tv") return;

  const currentSeason = Number(state.currentMedia.season) || 1;
  const currentEpisode = Number(state.currentMedia.episode) || 1;
  const hasNextInSeason = state.currentEpisodes.some((e) => e.episode_number === currentEpisode + 1);

  let nextSeason = currentSeason;
  let nextEpisode = currentEpisode + 1;

  if (!hasNextInSeason) {
    const totalSeasons = Number(state.currentMedia.numberOfSeasons) || 1;
    if (currentSeason < totalSeasons) {
      nextSeason = currentSeason + 1;
      nextEpisode = 1;
    } else {
      showToast("You are already on the latest episode.");
      return;
    }
  }

  const updated = await buildMediaPayloadFromTmdb(
    state.currentMedia.tmdbId,
    "tv",
    nextSeason,
    nextEpisode
  );
  hostSetMedia(updated, true);
}

function handleHostSyncCountdown() {
  if (!state.isHost) return;
  if (!state.currentMedia) {
    showToast("Select a movie or TV show first before running Sync Play.");
    return;
  }

  broadcastToGuests({
    type: "SYNC_COUNTDOWN",
    startedBy: state.user.username
  });

  const sysMsg = createSystemMessageObj(`${state.user.username} started a 3... 2... 1... Sync Play countdown.`);
  appendChatMessage(sysMsg);
  broadcastToGuests({ type: "CHAT_MESSAGE", message: sysMsg });

  runSyncCountdownOverlay(state.user.username);
}

function runSyncCountdownOverlay(startedBy) {
  if (state.countdownTimer) {
    clearInterval(state.countdownTimer);
    state.countdownTimer = null;
  }

  let count = 3;
  dom.countdownNumber.textContent = String(count);
  dom.countdownCaption.textContent = "Get ready to press Play together";
  dom.countdownSub.textContent = `Triggered by ${startedBy}`;
  dom.syncCountdownOverlay.classList.remove("hidden");

  state.countdownTimer = setInterval(() => {
    count -= 1;
    if (count > 0) {
      dom.countdownNumber.textContent = String(count);
    } else if (count === 0) {
      dom.countdownNumber.textContent = "GO";
      dom.countdownCaption.textContent = "Press Play now!";
      if (state.isHost && state.currentMedia) {
        hostBroadcastPlayback({
          ...state.playback,
          isPlaying: true,
          baseTimeSeconds: getLivePlaybackSeconds(),
          updatedAt: Date.now()
        });
      }
    } else {
      clearInterval(state.countdownTimer);
      state.countdownTimer = null;
      dom.syncCountdownOverlay.classList.add("hidden");
    }
  }, 1000);
}

/**
 * ============================================================================
 * 5. VIDEO PLAYER, AD BLOCKER SANDBOX TOGGLE, & EPISODE GUIDE
 * ============================================================================
 */
function applySandboxMode() {
  if (state.adBlockEnabled) {
    // Omitting allow-popups & allow-top-navigation blocks popup ad redirects
    dom.playerIframe.setAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-forms allow-presentation"
    );
    dom.btnAdblockToggle.classList.add("is-on");
    dom.btnAdblockToggle.setAttribute("aria-pressed", "true");
    dom.adblockToggleLabel.textContent = "Ad Blocker: ON";
  } else {
    dom.playerIframe.removeAttribute("sandbox");
    dom.btnAdblockToggle.classList.remove("is-on");
    dom.btnAdblockToggle.setAttribute("aria-pressed", "false");
    dom.adblockToggleLabel.textContent = "Ad Blocker: OFF";
  }
}

function handleAdBlockToggle() {
  state.adBlockEnabled = !state.adBlockEnabled;
  applySandboxMode();
  if (state.currentMedia) {
    // Reload iframe so updated sandbox permissions take effect immediately
    const url = CONFIG.getEmbedUrl(state.currentMedia);
    dom.playerIframe.src = "about:blank";
    setTimeout(() => {
      dom.playerIframe.src = url;
    }, 60);
  }
  showToast(
    state.adBlockEnabled
      ? "Ad Blocker enabled (popups blocked)."
      : "Ad Blocker disabled for compatibility."
  );
}

async function applyMediaToTheater(mediaObj, reloadIframe = true) {
  state.currentMedia = mediaObj;
  const isTv = mediaObj.mediaType === "tv";

  dom.nowPlayingType.textContent = isTv ? "TV Series" : "Movie";
  dom.nowPlayingTitle.textContent = mediaObj.title || "Untitled";

  if (isTv) {
    dom.nowPlayingEpisode.textContent = `Season ${mediaObj.season}, Episode ${mediaObj.episode}${
      mediaObj.episodeName ? ` — "${mediaObj.episodeName}"` : ""
    }`;
    dom.nowPlayingEpisode.classList.remove("hidden");
    dom.btnNextEpisode.classList.toggle("hidden", !state.isHost);
  } else {
    dom.nowPlayingEpisode.classList.add("hidden");
    dom.btnNextEpisode.classList.add("hidden");
  }

  dom.playerEmptyState.classList.add("hidden");
  dom.playerIframe.classList.remove("hidden");
  applySandboxMode();

  const embedUrl = CONFIG.getEmbedUrl(mediaObj);
  if (reloadIframe || dom.playerIframe.src !== embedUrl) {
    dom.playerIframe.src = embedUrl;
  }

  if (isTv) {
    await renderEpisodeGuide(mediaObj);
  } else {
    dom.episodeDrawer.classList.add("hidden");
  }
}

async function renderEpisodeGuide(mediaObj) {
  dom.episodeDrawer.classList.remove("hidden");
  dom.episodeHostHint.textContent = state.isHost
    ? "Click any episode to sync all room members"
    : "Only the Room Host can change episodes";

  const totalSeasons = Math.max(1, Number(mediaObj.numberOfSeasons) || 1);
  const activeSeason = Number(mediaObj.season) || 1;
  const activeEpisode = Number(mediaObj.episode) || 1;

  // Render season buttons
  dom.seasonButtons.innerHTML = "";
  for (let s = 1; s <= totalSeasons; s++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `season-btn ${s === activeSeason ? "is-active" : ""}`;
    btn.textContent = `S${s}`;
    btn.disabled = !state.isHost;
    if (state.isHost) {
      btn.addEventListener("click", async () => {
        const nextMedia = await buildMediaPayloadFromTmdb(mediaObj.tmdbId, "tv", s, 1);
        hostSetMedia(nextMedia, true);
      });
    }
    dom.seasonButtons.appendChild(btn);
  }

  // Fetch and render episodes for active season
  dom.episodesGrid.innerHTML = `<p style="color: var(--text-secondary); font-size: 13px;">Loading Season ${activeSeason} episodes...</p>`;
  try {
    const data = await tmdbFetch(`/tv/${mediaObj.tmdbId}/season/${activeSeason}`);
    const episodes = data.episodes || [];
    state.currentEpisodes = episodes;

    if (episodes.length === 0) {
      dom.episodesGrid.innerHTML = `<p style="color: var(--text-secondary); font-size: 13px;">No episode metadata available for Season ${activeSeason}.</p>`;
      return;
    }

    dom.episodesGrid.innerHTML = "";
    for (const ep of episodes) {
      const isActive = ep.episode_number === activeEpisode;
      const stillUrl = ep.still_path ? `${CONFIG.TMDB_IMG_BASE}/w185${ep.still_path}` : "";

      const card = document.createElement("button");
      card.type = "button";
      card.className = `episode-card ${isActive ? "is-active" : ""}`;
      card.disabled = !state.isHost;

      const thumbHtml = stillUrl
        ? `<img class="episode-thumb" src="${escapeHtml(stillUrl)}" alt="${escapeHtml(ep.name)}" referrerpolicy="no-referrer" loading="lazy" />`
        : `<div class="episode-thumb"></div>`;

      card.innerHTML = `
        ${thumbHtml}
        <div class="episode-info">
          <div class="episode-num">Episode ${ep.episode_number}</div>
          <div class="episode-name">${escapeHtml(ep.name || `Episode ${ep.episode_number}`)}</div>
        </div>
      `;

      if (state.isHost) {
        card.addEventListener("click", () => {
          hostSetMedia(
            {
              ...mediaObj,
              season: activeSeason,
              episode: ep.episode_number,
              episodeName: ep.name || "",
              durationSeconds: Number(ep.runtime) ? Number(ep.runtime) * 60 : mediaObj.durationSeconds || 2700
            },
            true
          );
        });
      }

      dom.episodesGrid.appendChild(card);
    }
  } catch (err) {
    console.error("Failed to load season episodes:", err);
    dom.episodesGrid.innerHTML = `<p style="color: var(--text-secondary); font-size: 13px;">Could not load episode list from TMDB.</p>`;
  }
}

/**
 * ============================================================================
 * 6. SIDEBAR: CONNECTED MEMBERS & LIVE ROOM CHAT
 * ============================================================================
 */
function renderMembersList() {
  dom.membersCount.textContent = String(state.members.length);
  dom.membersList.innerHTML = "";

  for (const member of state.members) {
    const isSelf = state.user && member.username === state.user.username;
    const li = document.createElement("li");
    li.className = "member-row";

    li.innerHTML = `
      <div class="member-identity">
        <div class="member-avatar ${member.isHost ? "is-host" : ""}">${escapeHtml(member.username.charAt(0))}</div>
        <span class="member-name">${escapeHtml(member.username)}${isSelf ? " (You)" : ""}</span>
      </div>
      ${member.isHost ? `<span class="member-role">Host</span>` : ""}
    `;
    dom.membersList.appendChild(li);
  }
}

function createSystemMessageObj(text) {
  return {
    id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type: "system",
    text,
    timestamp: Date.now()
  };
}

function addSystemMessage(text) {
  const msg = createSystemMessageObj(text);
  appendChatMessage(msg);
}

function appendChatMessage(msg) {
  state.chatHistory.push(msg);

  const el = document.createElement("div");
  if (msg.type === "system") {
    el.className = "chat-system";
    el.textContent = `${formatTime(msg.timestamp)} · ${msg.text}`;
  } else {
    el.className = "chat-msg";
    el.innerHTML = `
      <div class="chat-msg-meta">
        <span class="chat-author ${msg.isHost ? "is-host" : ""}">${escapeHtml(msg.sender)}</span>
        ${msg.isHost ? `<span class="chat-host-tag">HOST</span>` : ""}
        <span class="chat-time mono">${escapeHtml(formatTime(msg.timestamp))}</span>
      </div>
      <div class="chat-body">${escapeHtml(msg.text)}</div>
    `;
  }

  dom.chatMessages.appendChild(el);
  dom.chatMessages.scrollTop = dom.chatMessages.scrollHeight;
}

function handleChatSubmit(e) {
  e.preventDefault();
  const text = dom.chatInput.value.trim();
  if (!text || !state.roomCode) return;

  dom.chatInput.value = "";

  if (state.isHost) {
    const msgObj = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: "chat",
      sender: state.user.username,
      isHost: true,
      text,
      timestamp: Date.now()
    };
    appendChatMessage(msgObj);
    broadcastToGuests({ type: "CHAT_MESSAGE", message: msgObj });
  } else if (state.hostConn && state.hostConn.open) {
    state.hostConn.send({
      type: "CHAT",
      text
    });
  } else {
    showToast("Not connected to Host yet.");
  }
}

/**
 * ============================================================================
 * 7. EVENT LISTENERS & BOOTSTRAP
 * ============================================================================
 */
function bindEvents() {
  // Login events
  dom.loginForm.addEventListener("submit", handleLoginSubmit);
  dom.btnLoginHelp.addEventListener("click", () => {
    dom.loginHelpDrawer.classList.toggle("hidden");
  });
  dom.btnLogout.addEventListener("click", handleLogout);

  // Topbar navigation
  dom.navBrandLink.addEventListener("click", (e) => {
    e.preventDefault();
    showHubSection();
  });
  dom.navLinkHub.addEventListener("click", showHubSection);
  dom.navLinkRoom.addEventListener("click", () => {
    if (state.roomCode) showRoomSection();
  });

  // Hub Create / Join
  dom.btnCreateSession.addEventListener("click", handleCreateSessionClick);
  dom.btnCreateCopyOnly.addEventListener("click", handleGenerateCopyOnly);
  dom.btnEnterGeneratedRoom.addEventListener("click", handleCreateSessionClick);
  dom.joinSessionForm.addEventListener("submit", handleJoinSessionSubmit);

  // Hub Search (live + submit + clear)
  dom.hubSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (state.hubSearchTimer) clearTimeout(state.hubSearchTimer);
    searchHubCatalog(dom.hubSearchInput.value);
  });
  dom.hubSearchInput.addEventListener("input", () => {
    const val = dom.hubSearchInput.value.trim();
    dom.btnHubSearchClear.classList.toggle("hidden", !val);
    if (state.hubSearchTimer) clearTimeout(state.hubSearchTimer);
    state.hubSearchTimer = setTimeout(() => {
      searchHubCatalog(val);
    }, 350);
  });
  dom.btnHubSearchClear.addEventListener("click", () => {
    dom.hubSearchInput.value = "";
    dom.btnHubSearchClear.classList.add("hidden");
    loadHubCatalog(state.catalogType);
  });

  // Hub Catalog tabs
  document.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      dom.hubSearchInput.value = "";
      dom.btnHubSearchClear.classList.add("hidden");
      loadHubCatalog(btn.dataset.catalog);
    });
  });

  // Room controls
  dom.btnCopyInvite.addEventListener("click", async () => {
    if (!state.roomCode) return;
    const link = buildInviteLink(state.roomCode);
    try {
      await copyTextToClipboard(link);
      dom.btnCopyInviteText.textContent = "Copied!";
      showToast(`Invite link copied: ?room=${state.roomCode}`);
      setTimeout(() => {
        dom.btnCopyInviteText.textContent = "Copy Invite Link";
      }, 2000);
    } catch {
      showToast("Copy failed—share the URL from your address bar.");
    }
  });

  dom.btnToggleSidebar.addEventListener("click", () => {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    dom.roomWorkspace.classList.toggle("sidebar-collapsed", state.sidebarCollapsed);
    dom.btnToggleSidebarText.textContent = state.sidebarCollapsed ? "Show Sidebar" : "Hide Sidebar";
  });

  dom.btnLeaveRoom.addEventListener("click", () => leaveWatchRoom(true));

  // Player & Host Controls
  dom.btnAdblockToggle.addEventListener("click", handleAdBlockToggle);
  dom.btnSyncCountdown.addEventListener("click", handleHostSyncCountdown);
  dom.btnNextEpisode.addEventListener("click", handleHostPlayNextEpisode);
  dom.btnToggleMediaPicker.addEventListener("click", () => {
    dom.hostMediaPanel.classList.toggle("hidden");
  });
  dom.btnResyncAll.addEventListener("click", () => {
    if (!state.isHost || !state.currentMedia) return;
    const live = getLivePlaybackSeconds();
    hostBroadcastPlayback(
      {
        ...state.playback,
        baseTimeSeconds: live,
        updatedAt: Date.now()
      },
      {
        showSyncBanner: true,
        systemNote: `${state.user.username} synced everyone to ${formatClock(live)}.`
      }
    );
    showToast(`Synced all room members to ${formatClock(live)}.`);
  });

  // Host Live Clock & Scrub Controls
  dom.btnHostPlayPause.addEventListener("click", () => {
    if (!state.isHost || !state.currentMedia) return;
    const current = getLivePlaybackSeconds();
    const nextPlaying = !state.playback.isPlaying;
    hostBroadcastPlayback(
      {
        ...state.playback,
        isPlaying: nextPlaying,
        baseTimeSeconds: current,
        updatedAt: Date.now()
      },
      {
        systemNote: `${state.user.username} ${nextPlaying ? "resumed" : "paused"} playback at ${formatClock(current)}.`
      }
    );
    attemptIframeTimeSync(current, nextPlaying);
  });

  const hostSeekDelta = (delta) => {
    if (!state.isHost || !state.currentMedia) return;
    const duration = Math.max(60, Number(state.playback.durationSeconds) || 2700);
    const nextSec = Math.min(duration, Math.max(0, getLivePlaybackSeconds() + delta));
    hostBroadcastPlayback(
      {
        ...state.playback,
        baseTimeSeconds: nextSec,
        updatedAt: Date.now()
      },
      {
        showSyncBanner: true,
        systemNote: `${state.user.username} jumped to ${formatClock(nextSec)}.`
      }
    );
    attemptIframeTimeSync(nextSec, state.playback.isPlaying);
  };

  dom.btnHostBack10.addEventListener("click", () => hostSeekDelta(-10));
  dom.btnHostFwd10.addEventListener("click", () => hostSeekDelta(10));

  dom.syncScrubRange.addEventListener("input", () => {
    if (!state.isHost) return;
    state.isScrubbing = true;
    dom.syncCurrentTime.textContent = formatClock(dom.syncScrubRange.value);
  });

  dom.syncScrubRange.addEventListener("change", () => {
    if (!state.isHost || !state.currentMedia) {
      state.isScrubbing = false;
      return;
    }
    state.isScrubbing = false;
    const targetSec = Math.max(0, Number(dom.syncScrubRange.value) || 0);
    hostBroadcastPlayback(
      {
        ...state.playback,
        baseTimeSeconds: targetSec,
        updatedAt: Date.now()
      },
      {
        showSyncBanner: true,
        systemNote: `${state.user.username} sought to ${formatClock(targetSec)}.`
      }
    );
    attemptIframeTimeSync(targetSec, state.playback.isPlaying);
  });

  // Late-Joiner Banner Actions
  dom.btnLateJoinResync.addEventListener("click", () => {
    const target = getLivePlaybackSeconds();
    attemptIframeTimeSync(target, state.playback.isPlaying);
    showToast(`Syncing player to ${formatClock(target)}...`);
  });
  dom.btnLateJoinDismiss.addEventListener("click", () => {
    dom.lateJoinSyncBanner.classList.add("hidden");
  });

  // Room Host Live Media Search
  dom.mediaSearchForm.addEventListener("submit", (e) => {
    if (state.roomSearchTimer) clearTimeout(state.roomSearchTimer);
    handleMediaSearch(e);
  });
  dom.mediaSearchInput.addEventListener("input", () => {
    const val = dom.mediaSearchInput.value.trim();
    if (state.roomSearchTimer) clearTimeout(state.roomSearchTimer);
    state.roomSearchTimer = setTimeout(() => {
      executeRoomMediaSearch(val);
    }, 350);
  });

  dom.directIdForm.addEventListener("submit", handleDirectIdLoad);
  dom.directMediaType.addEventListener("change", () => {
    const isTv = dom.directMediaType.value === "tv";
    dom.directSeason.classList.toggle("hidden", !isTv);
    dom.directEpisode.classList.toggle("hidden", !isTv);
  });

  // Chat
  dom.chatForm.addEventListener("submit", handleChatSubmit);

  // Clean up WebRTC on tab close
  window.addEventListener("beforeunload", () => {
    destroyPeer();
  });
}

function init() {
  const params = new URLSearchParams(window.location.search);
  const roomParam = extractRoomCode(params.get("room"));
  if (roomParam) {
    state.pendingRoomFromUrl = roomParam;
  }

  bindEvents();
  validateExistingSessionOnLoad();
}

document.addEventListener("DOMContentLoaded", init);
