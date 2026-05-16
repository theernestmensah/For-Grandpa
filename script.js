const TRIBUTE_KEY = "ekowMensahTributes_v5_clear";
const CANDLE_KEY = "ekowMensahCandles_v4";
const CANDLE_LIT_KEY = "ekowMensahCandleLit_v4";

const sampleTributes = [];

const galleryData = [
  { label: "A life beautifully lived" },
  { label: "Family moments" },
  { label: "Grace and remembrance" },
  { label: "Forever in our hearts" }
];

const state = {
  firebaseOnline: false,
  tributes: sampleTributes,
  candles: 0
};

let firebaseApi = null;

const tributeForm = document.getElementById("tributeForm");
const tributeWall = document.getElementById("tributeWall");
const formNote = document.getElementById("formNote");
const lightCandle = document.getElementById("lightCandle");
const candleCount = document.getElementById("candleCount");
const photoUpload = document.getElementById("photoUpload");
const galleryGrid = document.getElementById("galleryGrid");
const navToggle = document.getElementById("navToggle");
const navLinks = document.getElementById("navLinks");
const candleScene = document.getElementById("candleScene");
const candleHeading = document.getElementById("candleHeading");
const candleSubtext = document.getElementById("candleSubtext");
const cursorDot = document.getElementById("cursorDot");
const cursorRing = document.getElementById("cursorRing");
const bgCanvas = document.getElementById("bgCanvas");
const liveStatus = document.getElementById("liveStatus");

function setLiveStatus(online) {
  state.firebaseOnline = online;
  if (!liveStatus) return;
  liveStatus.textContent = online ? "Live memorial" : "Private preview";
  liveStatus.classList.toggle("is-online", online);
}

function withTimeout(promise, ms = 4500) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      window.setTimeout(() => reject(new Error("Connection timed out.")), ms);
    })
  ]);
}

async function loadFirebaseApi() {
  if (firebaseApi) return firebaseApi;
  firebaseApi = await withTimeout(import("./firebase-app.js"), 4500);
  return firebaseApi;
}

function readLocalTributes() {
  try {
    const raw = localStorage.getItem(TRIBUTE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  localStorage.setItem(TRIBUTE_KEY, JSON.stringify([]));
  return [];
}

function saveLocalTributes(list) {
  localStorage.setItem(TRIBUTE_KEY, JSON.stringify(list));
}

function readLocalCandles() {
  return Number(localStorage.getItem(CANDLE_KEY)) || 0;
}

function saveLocalCandles(count) {
  localStorage.setItem(CANDLE_KEY, String(count));
}

function isCandleLit() {
  return localStorage.getItem(CANDLE_LIT_KEY) === "true";
}

function setCandleLit(value) {
  localStorage.setItem(CANDLE_LIT_KEY, String(value));
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function loadFirebaseBackedState() {
  try {
    const api = await loadFirebaseApi();
    const firebaseState = await withTimeout(api.seedFirebaseIfEmpty(sampleTributes));
    state.tributes = firebaseState.tributes.length ? firebaseState.tributes : sampleTributes;
    state.candles = Number(firebaseState.candles || 0);
    setLiveStatus(true);
  } catch (_) {
    state.tributes = readLocalTributes();
    state.candles = readLocalCandles();
    setLiveStatus(false);
  }

  renderTributes();
  updateCandleCount(state.candles);
}

function renderTributes() {
  if (!tributeWall) return;
  if (!state.tributes.length) {
    tributeWall.innerHTML = `
      <div class="tribute-empty">
        <span class="empty-mark">EM</span>
        <p>No tributes have been posted yet.</p>
        <small>Be the first to leave a memory for the family.</small>
      </div>
    `;
    return;
  }
  tributeWall.innerHTML = state.tributes.map((t, i) => {
    const rel = t.relationship || "Loved one";
    return `
      <article class="tribute-card" style="animation-delay: ${i * 0.08}s">
        <blockquote>${escapeHtml(t.message)}</blockquote>
        <div class="tribute-meta">
          <div>
            <strong>${escapeHtml(t.name)}</strong>
            <span>${escapeHtml(rel)}</span>
          </div>
          <span class="tribute-date">${escapeHtml(t.date)}</span>
        </div>
      </article>
    `;
  }).join("");
}

function updateCandleCount(count) {
  state.candles = Number(count) || 0;
  if (candleCount) candleCount.textContent = state.candles.toLocaleString();
}

function applyLitState(lit) {
  if (!lit || !candleScene || !lightCandle) return;
  candleScene.classList.add("is-lit");
  if (candleHeading) candleHeading.textContent = "A flame burns for him";
  if (candleSubtext) candleSubtext.textContent = "Your light joins many others in his memory.";
  lightCandle.textContent = "Candle lit";
  lightCandle.disabled = true;
  lightCandle.classList.add("lit");
}

function renderGallery() {
  if (!galleryGrid) return;
  galleryGrid.innerHTML = galleryData.map((g, i) => `
    <figure class="gallery-item">
      <div class="gallery-placeholder">
        <div class="g-num">${String(i + 1).padStart(2, "0")}</div>
        <span class="g-lbl">${g.label}</span>
      </div>
    </figure>
  `).join("");
}

function addUploadedPhotos(files) {
  if (!galleryGrid) return;
  Array.from(files).forEach(file => {
    if (!file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      const fig = document.createElement("figure");
      fig.className = "gallery-item";
      fig.innerHTML = `<img src="${reader.result}" alt="Memory photo of Mr. Ekow Mensah">`;
      galleryGrid.prepend(fig);
    };
    reader.readAsDataURL(file);
  });
}

function sparkCandle() {
  for (let i = 0; i < 30; i += 1) {
    particles.push({
      x: window.innerWidth / 2,
      y: window.innerHeight - 200,
      size: Math.random() * 3 + 1,
      speedY: Math.random() * 5 + 2,
      speedX: (Math.random() - 0.5) * 5,
      opacity: 1,
      oscillationSpeed: 0,
      oscillationOffset: 0
    });
  }
}

tributeForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const data = new FormData(tributeForm);
  const name = String(data.get("name") || "").trim();
  const relationship = String(data.get("relationship") || "").trim();
  const message = String(data.get("message") || "").trim();

  if (!name || !message) {
    formNote.textContent = "Please add your name and tribute.";
    formNote.style.color = "#e07a5f";
    return;
  }

  formNote.textContent = "Placing your tribute on the wall...";
  formNote.style.color = "var(--gold-bright)";

  try {
    if (state.firebaseOnline) {
      const api = await loadFirebaseApi();
      state.tributes = await api.saveFirebaseTribute({ name, relationship, message });
    } else {
      const tribute = {
        name,
        relationship,
        message,
        date: new Date().toLocaleDateString("en", { month: "short", year: "numeric" })
      };
      state.tributes = [tribute, ...readLocalTributes()];
      saveLocalTributes(state.tributes);
    }

    renderTributes();
    tributeForm.reset();
    formNote.textContent = state.firebaseOnline
      ? "Your tribute is now live for every visitor."
      : "Your tribute has been added on this device.";
  } catch (error) {
    formNote.textContent = error.message || "We could not post that tribute just now.";
    formNote.style.color = "#e07a5f";
  }
});

lightCandle?.addEventListener("click", async () => {
  if (isCandleLit()) return;
  setCandleLit(true);
  applyLitState(true);

  try {
    if (state.firebaseOnline) {
      const api = await loadFirebaseApi();
      updateCandleCount(await api.lightFirebaseCandle());
    } else {
      const nextCount = readLocalCandles() + 1;
      saveLocalCandles(nextCount);
      updateCandleCount(nextCount);
    }
  } catch (_) {
    const nextCount = state.candles + 1;
    updateCandleCount(nextCount);
  }

  sparkCandle();
});

photoUpload?.addEventListener("change", event => {
  addUploadedPhotos(event.target.files);
  event.target.value = "";
});

navToggle?.addEventListener("click", () => {
  const open = navLinks.classList.toggle("open");
  navToggle.setAttribute("aria-expanded", String(open));
});

navLinks?.querySelectorAll("a").forEach(link => {
  link.addEventListener("click", () => {
    navLinks.classList.remove("open");
    navToggle?.setAttribute("aria-expanded", "false");
  });
});

const nav = document.querySelector(".site-nav");
window.addEventListener("scroll", () => {
  if (window.scrollY > 50) nav?.classList.add("scrolled");
  else nav?.classList.remove("scrolled");
}, { passive: true });

let mouseX = window.innerWidth / 2;
let mouseY = window.innerHeight / 2;
let ringX = mouseX;
let ringY = mouseY;

window.addEventListener("mousemove", event => {
  mouseX = event.clientX;
  mouseY = event.clientY;
  if (cursorDot) cursorDot.style.transform = `translate(${mouseX}px, ${mouseY}px)`;
});

function animateCursor() {
  ringX += (mouseX - ringX) * 0.15;
  ringY += (mouseY - ringY) * 0.15;
  if (cursorRing) cursorRing.style.transform = `translate(${ringX}px, ${ringY}px)`;
  requestAnimationFrame(animateCursor);
}
animateCursor();

document.querySelectorAll("a, button, input, textarea, label").forEach(el => {
  el.addEventListener("mouseenter", () => {
    cursorRing?.classList.add("hovered");
    cursorDot?.classList.add("hovered");
  });
  el.addEventListener("mouseleave", () => {
    cursorRing?.classList.remove("hovered");
    cursorDot?.classList.remove("hovered");
  });
});

if (typeof gsap !== "undefined") {
  document.querySelectorAll(".btn").forEach(btn => {
    btn.addEventListener("mousemove", event => {
      const rect = btn.getBoundingClientRect();
      const x = event.clientX - rect.left - rect.width / 2;
      const y = event.clientY - rect.top - rect.height / 2;
      gsap.to(btn, { x: x * 0.3, y: y * 0.3, duration: 0.6, ease: "power3.out" });
    });

    btn.addEventListener("mouseleave", () => {
      gsap.to(btn, { x: 0, y: 0, duration: 0.6, ease: "elastic.out(1, 0.3)" });
    });
  });

  gsap.to(".hero-portrait-col", {
    yPercent: 15,
    ease: "none",
    scrollTrigger: {
      trigger: ".hero",
      start: "top top",
      end: "bottom top",
      scrub: true
    }
  });

  document.querySelectorAll(".reveal").forEach(el => {
    gsap.fromTo(el, { opacity: 0, y: 50 }, {
      opacity: 1,
      y: 0,
      duration: 1.2,
      ease: "power3.out",
      scrollTrigger: {
        trigger: el,
        start: "top 85%",
        toggleActions: "play none none none"
      }
    });
  });
} else {
  document.querySelectorAll(".reveal").forEach(el => el.classList.add("visible"));
}

const ctx = bgCanvas?.getContext("2d");
let particles = [];
let width = window.innerWidth;
let height = window.innerHeight;

function initCanvas() {
  if (!bgCanvas || !ctx) return;
  width = window.innerWidth;
  height = window.innerHeight;
  bgCanvas.width = width;
  bgCanvas.height = height;
  particles = [];
  const numParticles = window.innerWidth < 768 ? 30 : 70;

  for (let i = 0; i < numParticles; i += 1) {
    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      size: Math.random() * 2 + 0.5,
      speedY: Math.random() * 0.5 + 0.1,
      speedX: (Math.random() - 0.5) * 0.3,
      opacity: Math.random() * 0.5 + 0.1,
      oscillationSpeed: Math.random() * 0.02 + 0.01,
      oscillationOffset: Math.random() * Math.PI * 2
    });
  }
}

function animateCanvas() {
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  const time = Date.now();

  particles.forEach(particle => {
    particle.y -= particle.speedY;
    particle.x += Math.sin(time * particle.oscillationSpeed + particle.oscillationOffset) * 0.5 + particle.speedX;

    if (particle.y < -10) {
      particle.y = height + 10;
      particle.x = Math.random() * width;
    }
    if (particle.x < -10) particle.x = width + 10;
    if (particle.x > width + 10) particle.x = -10;

    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(226, 175, 101, ${particle.opacity})`;
    ctx.fill();
  });

  requestAnimationFrame(animateCanvas);
}

window.addEventListener("resize", initCanvas);
initCanvas();
animateCanvas();

renderGallery();
state.tributes = readLocalTributes();
state.candles = readLocalCandles();
renderTributes();
updateCandleCount(state.candles);
setLiveStatus(false);
if (isCandleLit()) applyLitState(true);
