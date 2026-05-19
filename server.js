const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 4173);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const UPLOADS_DIR = path.join(ROOT, "uploads");
const VIDEO_UPLOADS_DIR = path.join(UPLOADS_DIR, "videos");
const PHOTO_UPLOADS_DIR = path.join(UPLOADS_DIR, "photos");
const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "change-this-review-key";
const ALLOWED_ADMIN_EMAILS = new Set(
  (process.env.ADMIN_EMAILS || "eanmensah@gmail.com,uriahmensah@gmail.com")
    .split(",")
    .map(email => email.trim().toLowerCase())
    .filter(Boolean)
);
const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID || "";
const R2_BUCKET = process.env.R2_BUCKET || "";
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID || "";
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY || "";
const R2_PUBLIC_BASE_URL = String(process.env.R2_PUBLIC_BASE_URL || "").replace(/\/$/, "");
const R2_ENDPOINT = R2_ACCOUNT_ID ? `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : "";

const seedTributes = [
  {
    id: "seed-ama",
    name: "Ama Mensah",
    relationship: "Daughter",
    message: "Your wisdom was calm, steady, and full of love. We will carry your lessons in every room we enter. The world is quieter without you, but your voice still guides us.",
    date: "May 2026",
    createdAt: "2026-05-01T00:00:00.000Z"
  },
  {
    id: "seed-kwame",
    name: "Kwame Boateng",
    relationship: "Family friend",
    message: "Mr. Mensah had a way of making people feel seen. His kindness remains a blessing to all of us. I count myself lucky to have known him.",
    date: "May 2026",
    createdAt: "2026-05-02T00:00:00.000Z"
  },
  {
    id: "seed-esi",
    name: "Esi Armah",
    relationship: "Niece",
    message: "A gentle voice, a generous heart, and a legacy that will keep speaking through the lives he touched. Uncle, you made us believe the best of ourselves.",
    date: "May 2026",
    createdAt: "2026-05-03T00:00:00.000Z"
  },
  {
    id: "seed-kofi",
    name: "Kofi Annan-Boadu",
    relationship: "Colleague",
    message: "Forty years we worked side by side. He never once raised his voice and never once failed to give his best. The office will never feel the same.",
    date: "May 2026",
    createdAt: "2026-05-04T00:00:00.000Z"
  }
];

const defaultDb = {
  tributes: [],
  videoTributes: [],
  photos: [],
  candles: {
    count: 0,
    litAt: []
  }
};

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml; charset=utf-8",
  ".ico": "image/x-icon",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".m4v": "video/x-m4v"
};

function ensureDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(VIDEO_UPLOADS_DIR, { recursive: true });
  fs.mkdirSync(PHOTO_UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(defaultDb, null, 2));
  }
}

function readDb() {
  ensureDb();
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    return {
      tributes: Array.isArray(parsed.tributes) ? parsed.tributes : defaultDb.tributes,
      videoTributes: Array.isArray(parsed.videoTributes) ? parsed.videoTributes : defaultDb.videoTributes,
      photos: Array.isArray(parsed.photos) ? parsed.photos : defaultDb.photos,
      candles: parsed.candles && typeof parsed.candles.count === "number" ? parsed.candles : defaultDb.candles
    };
  } catch (error) {
    return structuredClone(defaultDb);
  }
}

function writeDb(db) {
  ensureDb();
  const tempFile = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(db, null, 2));
  fs.renameSync(tempFile, DB_FILE);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function sendText(res, status, text) {
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(text)
  });
  res.end(text);
}

function readBody(req, maxBytes = 1024 * 64) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (Buffer.byteLength(body) > maxBytes) {
        reject(Object.assign(new Error("Payload too large"), { statusCode: 413 }));
        req.destroy();
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function cleanText(value, maxLength) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function r2Enabled() {
  return Boolean(R2_ACCOUNT_ID && R2_BUCKET && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY);
}

function hmac(key, value, encoding) {
  return crypto.createHmac("sha256", key).update(value).digest(encoding);
}

function sha256(value, encoding = "hex") {
  return crypto.createHash("sha256").update(value).digest(encoding);
}

function encodeR2Key(key) {
  return String(key).split("/").map(segment => encodeURIComponent(segment)).join("/");
}

function r2SigningKey(dateStamp) {
  const kDate = hmac(`AWS4${R2_SECRET_ACCESS_KEY}`, dateStamp);
  const kRegion = hmac(kDate, "auto");
  const kService = hmac(kRegion, "s3");
  return hmac(kService, "aws4_request");
}

function r2SignedRequest({ method, key, body = Buffer.alloc(0), contentType = "application/octet-stream" }) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const host = `${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const payloadHash = sha256(body);
  const canonicalUri = `/${R2_BUCKET}/${encodeR2Key(key)}`;
  const headers = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate
  };

  if (contentType) headers["content-type"] = contentType;

  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.keys(headers)
    .sort()
    .map(header => `${header}:${headers[header]}\n`)
    .join("");
  const canonicalRequest = [
    method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join("\n");
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256(canonicalRequest)
  ].join("\n");
  const signature = hmac(r2SigningKey(dateStamp), stringToSign, "hex");

  return {
    url: `${R2_ENDPOINT}${canonicalUri}`,
    headers: {
      ...headers,
      Authorization: `AWS4-HMAC-SHA256 Credential=${R2_ACCESS_KEY_ID}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
    }
  };
}

async function putR2Object(key, buffer, contentType) {
  const request = r2SignedRequest({ method: "PUT", key, body: buffer, contentType });
  const response = await fetch(request.url, {
    method: "PUT",
    headers: request.headers,
    body: buffer
  });
  if (!response.ok) {
    throw new Error(`R2 upload failed with status ${response.status}.`);
  }
}

async function deleteR2Object(key) {
  const request = r2SignedRequest({ method: "DELETE", key, contentType: "" });
  const response = await fetch(request.url, {
    method: "DELETE",
    headers: request.headers
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`R2 delete failed with status ${response.status}.`);
  }
}

async function getR2Object(key) {
  const request = r2SignedRequest({ method: "GET", key, contentType: "" });
  return fetch(request.url, {
    method: "GET",
    headers: request.headers
  });
}

async function storeMediaObject({ kind, storedName, buffer, mimeType }) {
  const objectKey = `${kind}/${storedName}`;

  if (r2Enabled()) {
    await putR2Object(objectKey, buffer, mimeType);
    return {
      storage: "r2",
      objectKey,
      url: R2_PUBLIC_BASE_URL ? `${R2_PUBLIC_BASE_URL}/${objectKey}` : `/media/${objectKey}`
    };
  }

  const directory = kind === "videos" ? VIDEO_UPLOADS_DIR : PHOTO_UPLOADS_DIR;
  fs.writeFileSync(path.join(directory, storedName), buffer);
  return {
    storage: "local",
    objectKey,
    url: `/uploads/${objectKey}`
  };
}

function videoExtension(fileName, mimeType) {
  const ext = path.extname(String(fileName || "")).toLowerCase();
  if ([".mp4", ".webm", ".mov", ".m4v"].includes(ext)) return ext;
  if (mimeType === "video/webm") return ".webm";
  if (mimeType === "video/quicktime") return ".mov";
  if (mimeType === "video/x-m4v") return ".m4v";
  return ".mp4";
}

function parseBase64Video(data) {
  const value = String(data || "");
  const match = value.match(/^data:(video\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (!match) return null;
  return {
    mimeType: match[1].toLowerCase(),
    buffer: Buffer.from(match[2], "base64")
  };
}

function parseBase64Image(data) {
  const value = String(data || "");
  const match = value.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (!match) return null;
  return {
    mimeType: match[1].toLowerCase(),
    buffer: Buffer.from(match[2], "base64")
  };
}

function imageExtension(fileName, mimeType) {
  const ext = path.extname(String(fileName || "")).toLowerCase();
  if ([".jpg", ".jpeg", ".png", ".webp"].includes(ext)) return ext;
  if (mimeType === "image/png") return ".png";
  if (mimeType === "image/webp") return ".webp";
  return ".jpg";
}

function approvedOnly(items) {
  return items.filter(item => item.status === "approved");
}

function base64UrlToJson(value) {
  try {
    const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    return JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
  } catch (_) {
    return null;
  }
}

function emailFromBearer(req) {
  const auth = String(req.headers.authorization || "");
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) return "";
  const [, payload] = match[1].split(".");
  const parsed = base64UrlToJson(payload);
  return String(parsed?.email || "").toLowerCase();
}

function requireAdmin(req, res) {
  const email = emailFromBearer(req);
  if (email && ALLOWED_ADMIN_EMAILS.has(email)) return true;

  const token = req.headers["x-admin-token"];
  if (!ADMIN_TOKEN || token !== ADMIN_TOKEN) {
    sendJson(res, 401, { error: "Approved Google admin login is required." });
    return false;
  }
  return true;
}

function submissionList(db) {
  return [
    ...db.tributes.map(item => ({ ...item, type: "tribute" })),
    ...db.videoTributes.map(item => ({ ...item, type: "video" })),
    ...db.photos.map(item => ({ ...item, type: "photo" }))
  ].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

function collectionForType(db, type) {
  if (type === "tribute") return db.tributes;
  if (type === "video") return db.videoTributes;
  if (type === "photo") return db.photos;
  return null;
}

async function deleteUploadIfRejected(item) {
  if (item.storage === "r2" && item.objectKey) {
    await deleteR2Object(item.objectKey);
    return;
  }

  const publicPath = item.videoUrl || item.imageUrl;
  if (!publicPath || !publicPath.startsWith("/uploads/")) return;
  const filePath = path.normalize(path.join(ROOT, publicPath));
  if (!filePath.startsWith(UPLOADS_DIR)) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (_) {}
}

function isApiPath(pathname) {
  return pathname === "/api/health" ||
    pathname === "/api/tributes" ||
    pathname === "/api/video-tributes" ||
    pathname === "/api/photos" ||
    pathname === "/api/admin/submissions" ||
    pathname === "/api/admin/review" ||
    pathname === "/api/candles";
}

async function serveR2Media(req, res, pathname) {
  if (!r2Enabled()) {
    sendText(res, 404, "R2 is not configured.");
    return;
  }

  const objectKey = decodeURIComponent(pathname.replace(/^\/media\//, ""));
  if (!objectKey || objectKey.includes("..") || !/^(photos|videos)\//.test(objectKey)) {
    sendText(res, 404, "Media not found.");
    return;
  }

  const response = await getR2Object(objectKey);
  if (!response.ok || !response.body) {
    sendText(res, response.status === 404 ? 404 : 502, "Media not found.");
    return;
  }

  const ext = path.extname(objectKey).toLowerCase();
  const contentType = response.headers.get("content-type") || mimeTypes[ext] || "application/octet-stream";
  const contentLength = response.headers.get("content-length");
  res.writeHead(200, {
    "Content-Type": contentType,
    ...(contentLength ? { "Content-Length": contentLength } : {}),
    "Cache-Control": "public, max-age=3600"
  });

  const { Readable } = require("stream");
  Readable.fromWeb(response.body).pipe(res);
}

async function handleApi(req, res, pathname) {
  if (pathname === "/api/health" && req.method === "GET") {
    const db = readDb();
    return sendJson(res, 200, {
      ok: true,
      tributes: approvedOnly(db.tributes).length,
      pendingTributes: db.tributes.filter(item => item.status === "pending").length,
      videoTributes: approvedOnly(db.videoTributes).length,
      pendingVideoTributes: db.videoTributes.filter(item => item.status === "pending").length,
      photos: approvedOnly(db.photos).length,
      pendingPhotos: db.photos.filter(item => item.status === "pending").length,
      candles: db.candles.count
    });
  }

  if (pathname === "/api/tributes" && req.method === "GET") {
    const db = readDb();
    return sendJson(res, 200, { tributes: approvedOnly(db.tributes) });
  }

  if (pathname === "/api/tributes" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse(await readBody(req));
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { error: "Invalid tribute payload." });
    }

    const name = cleanText(payload.name, 80);
    const relationship = cleanText(payload.relationship, 80);
    const message = cleanText(payload.message, 900);

    if (!name || !message) {
      return sendJson(res, 422, { error: "Name and tribute are required." });
    }

    const tribute = {
      id: crypto.randomUUID(),
      name,
      relationship,
      message,
      status: "pending",
      date: new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(new Date()),
      createdAt: new Date().toISOString()
    };

    const db = readDb();
    db.tributes = [tribute, ...db.tributes].slice(0, 250);
    writeDb(db);
    return sendJson(res, 201, { tribute, pending: true });
  }

  if (pathname === "/api/video-tributes" && req.method === "GET") {
    const db = readDb();
    return sendJson(res, 200, { videoTributes: approvedOnly(db.videoTributes) });
  }

  if (pathname === "/api/video-tributes" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse(await readBody(req, MAX_VIDEO_BYTES * 2));
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { error: "Invalid video tribute payload." });
    }

    const name = cleanText(payload.name, 80);
    const relationship = cleanText(payload.relationship, 80);
    const message = cleanText(payload.message, 400);
    const parsedVideo = parseBase64Video(payload.videoData);

    if (!name || !parsedVideo) {
      return sendJson(res, 422, { error: "Name and video are required." });
    }

    if (!["video/mp4", "video/webm", "video/quicktime", "video/x-m4v"].includes(parsedVideo.mimeType)) {
      return sendJson(res, 415, { error: "Please upload an MP4, WebM, MOV, or M4V video." });
    }

    if (parsedVideo.buffer.length > MAX_VIDEO_BYTES) {
      return sendJson(res, 413, { error: "Video must be 80MB or smaller." });
    }

    const id = crypto.randomUUID();
    const ext = videoExtension(payload.fileName, parsedVideo.mimeType);
    const storedName = `${id}${ext}`;
    const storedVideo = await storeMediaObject({
      kind: "videos",
      storedName,
      buffer: parsedVideo.buffer,
      mimeType: parsedVideo.mimeType
    });

    const videoTribute = {
      id,
      name,
      relationship,
      message,
      videoUrl: storedVideo.url,
      storage: storedVideo.storage,
      objectKey: storedVideo.objectKey,
      mimeType: parsedVideo.mimeType,
      size: parsedVideo.buffer.length,
      status: "pending",
      date: new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(new Date()),
      createdAt: new Date().toISOString()
    };

    const db = readDb();
    db.videoTributes = [videoTribute, ...db.videoTributes].slice(0, 100);
    writeDb(db);
    return sendJson(res, 201, { videoTribute, pending: true });
  }

  if (pathname === "/api/photos" && req.method === "GET") {
    const db = readDb();
    return sendJson(res, 200, { photos: approvedOnly(db.photos) });
  }

  if (pathname === "/api/photos" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse(await readBody(req, MAX_PHOTO_BYTES * 2));
    } catch (error) {
      return sendJson(res, error.statusCode || 400, { error: "Invalid photo payload." });
    }

    const name = cleanText(payload.name, 80);
    const caption = cleanText(payload.caption, 180);
    const parsedPhoto = parseBase64Image(payload.photoData);

    if (!parsedPhoto) {
      return sendJson(res, 422, { error: "Photo is required." });
    }

    if (!["image/jpeg", "image/png", "image/webp"].includes(parsedPhoto.mimeType)) {
      return sendJson(res, 415, { error: "Please upload a JPG, PNG, or WebP image." });
    }

    if (parsedPhoto.buffer.length > MAX_PHOTO_BYTES) {
      return sendJson(res, 413, { error: "Photo must be 8MB or smaller." });
    }

    const id = crypto.randomUUID();
    const ext = imageExtension(payload.fileName, parsedPhoto.mimeType);
    const storedName = `${id}${ext}`;
    const storedPhoto = await storeMediaObject({
      kind: "photos",
      storedName,
      buffer: parsedPhoto.buffer,
      mimeType: parsedPhoto.mimeType
    });

    const photo = {
      id,
      name,
      caption,
      imageUrl: storedPhoto.url,
      storage: storedPhoto.storage,
      objectKey: storedPhoto.objectKey,
      mimeType: parsedPhoto.mimeType,
      size: parsedPhoto.buffer.length,
      status: "pending",
      date: new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(new Date()),
      createdAt: new Date().toISOString()
    };

    const db = readDb();
    db.photos = [photo, ...db.photos].slice(0, 300);
    writeDb(db);
    return sendJson(res, 201, { photo, pending: true });
  }

  if (pathname === "/api/admin/submissions" && req.method === "GET") {
    if (!requireAdmin(req, res)) return;
    const status = new URL(req.url, `http://${req.headers.host || "localhost"}`).searchParams.get("status");
    const db = readDb();
    const submissions = submissionList(db).filter(item => !status || item.status === status);
    return sendJson(res, 200, { submissions });
  }

  if (pathname === "/api/admin/review" && req.method === "POST") {
    if (!requireAdmin(req, res)) return;
    let payload;
    try {
      payload = JSON.parse(await readBody(req));
    } catch (error) {
      return sendJson(res, 400, { error: "Invalid review payload." });
    }

    const type = cleanText(payload.type, 20);
    const id = cleanText(payload.id, 80);
    const status = cleanText(payload.status, 20);

    if (!["approved", "rejected"].includes(status)) {
      return sendJson(res, 422, { error: "Review status must be approved or rejected." });
    }

    const db = readDb();
    const collection = collectionForType(db, type);
    const item = collection?.find(entry => entry.id === id);
    if (!item) return sendJson(res, 404, { error: "Submission not found." });

    item.status = status;
    item.reviewedAt = new Date().toISOString();
    if (status === "rejected") await deleteUploadIfRejected(item);
    writeDb(db);
    return sendJson(res, 200, { submission: { ...item, type } });
  }

  if (pathname === "/api/candles" && req.method === "GET") {
    const db = readDb();
    return sendJson(res, 200, { count: db.candles.count });
  }

  if (pathname === "/api/candles" && req.method === "POST") {
    const db = readDb();
    db.candles.count += 1;
    db.candles.litAt = [new Date().toISOString(), ...(db.candles.litAt || [])].slice(0, 1000);
    writeDb(db);
    return sendJson(res, 201, { count: db.candles.count });
  }

  return sendJson(res, 404, { error: "API route not found." });
}

function serveStatic(req, res, pathname) {
  const requested = pathname === "/" ? "/index.html" : decodeURIComponent(pathname);
  const filePath = path.normalize(path.join(ROOT, requested));

  if (!filePath.startsWith(ROOT) || filePath.includes(`${path.sep}data${path.sep}`)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const headers = {
      "Content-Type": mimeTypes[ext] || "application/octet-stream",
      "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=3600"
    };
    if (path.basename(filePath) === "admin.html") {
      headers["X-Robots-Tag"] = "noindex, nofollow, noarchive";
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (isApiPath(url.pathname)) {
    handleApi(req, res, url.pathname).catch(error => {
      console.error(error);
      sendJson(res, 500, { error: "Something went wrong." });
    });
    return;
  }

  if (url.pathname.startsWith("/media/")) {
    serveR2Media(req, res, url.pathname).catch(error => {
      console.error(error);
      sendText(res, 500, "Media unavailable.");
    });
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    res.end("Method not allowed");
    return;
  }

  serveStatic(req, res, url.pathname);
});

ensureDb();
server.listen(PORT, () => {
  console.log(`Ekow Mensah memorial running at http://127.0.0.1:${PORT}`);
});
