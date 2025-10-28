// api/server.js
const express = require('express');
const fs = require('fs-extra');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const AdmZip = require('adm-zip');

const app = express();
const USERS_FILE = path.join(__dirname, '..', 'users.json');
const UPLOADS_DIR = path.join(__dirname, '..', 'public', 'uploads');

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const userDir = path.join(UPLOADS_DIR, req.params.username);
    fs.ensureDirSync(userDir);
    cb(null, userDir);
  },
  filename: (req, file, cb) => {
    cb(null, file.originalname);
  }
});
const upload = multer({ storage });

// Fungsi bantu
async function getUsers() {
  try {
    return await fs.readJson(USERS_FILE);
  } catch {
    return [];
  }
}

async function saveUsers(users) {
  await fs.writeJson(USERS_FILE, users, { spaces: 2 });
}

async function initializeDefaultAdmin() {
  const users = await getUsers();
  if (users.length === 0) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync('admin123', salt, 10000, 64, 'sha512').toString('hex');
    const adminUser = { username: 'admin', hash, salt, isAdmin: true };
    await saveUsers([adminUser]);
    await fs.ensureDir(path.join(UPLOADS_DIR, 'admin'));
    console.log("Admin default dibuat (admin / admin123)");
  }
}

// Middleware kepemilikan
async function checkOwnership(req, res, next) {
  const { username } = req.params;
  const requestingUser = req.body.username || req.query.username;
  if (!requestingUser && req.method !== 'GET') return res.status(401).send('Identitas tidak valid.');

  const users = await getUsers();
  const user = users.find(u => u.username === (requestingUser || username));
  if (!user) return res.status(401).send('Pengguna tidak ditemukan.');

  if (user.isAdmin || requestingUser === username) {
    req.userRole = user.isAdmin ? 'admin' : 'user';
    return next();
  }
  res.status(403).send('Akses ditolak.');
}

// Endpoint register
app.post('/api/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).send('Username dan password diperlukan.');

  const users = await getUsers();
  if (users.find(u => u.username === username)) return res.status(409).send('Username sudah ada.');

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
  users.push({ username, hash, salt, isAdmin: false });
  await saveUsers(users);
  await fs.ensureDir(path.join(UPLOADS_DIR, username));
  res.status(201).send('Pendaftaran berhasil!');
});

// Endpoint login
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  const users = await getUsers();
  const user = users.find(u => u.username === username);
  if (!user) return res.status(401).send('Login gagal.');
  const hash = crypto.pbkdf2Sync(password, user.salt, 10000, 64, 'sha512').toString('hex');
  if (user.hash !== hash) return res.status(401).send('Login gagal.');
  res.status(200).json({ username: user.username, isAdmin: user.isAdmin || false });
});

// Ganti password
app.post('/api/change-password', async (req, res) => {
  const { username, oldPassword, newPassword, confirmPassword } = req.body;
  if (!username || !oldPassword || !newPassword || !confirmPassword)
    return res.status(400).send('Semua field diperlukan.');
  if (newPassword !== confirmPassword)
    return res.status(400).send('Konfirmasi password tidak cocok.');

  const users = await getUsers();
  const user = users.find(u => u.username === username);
  if (!user) return res.status(404).send('Pengguna tidak ditemukan.');
  const oldHash = crypto.pbkdf2Sync(oldPassword, user.salt, 10000, 64, 'sha512').toString('hex');
  if (user.hash !== oldHash) return res.status(401).send('Password lama salah.');

  const newSalt = crypto.randomBytes(16).toString('hex');
  const newHash = crypto.pbkdf2Sync(newPassword, newSalt, 10000, 64, 'sha512').toString('hex');
  user.salt = newSalt;
  user.hash = newHash;
  await saveUsers(users);
  res.send('Password berhasil diubah!');
});

// Upload
app.post('/api/upload/:username', upload.single('file'), checkOwnership, (req, res) => {
  if (!req.file) return res.status(400).send('Tidak ada file.');
  res.send('Upload berhasil.');
});

// List file
app.get('/api/files/:username', checkOwnership, async (req, res) => {
  const dir = path.join(UPLOADS_DIR, req.params.username);
  const items = await fs.readdir(dir);
  const details = await Promise.all(items.map(async name => {
    const stat = await fs.stat(path.join(dir, name));
    return { name, size: stat.size, isDirectory: stat.isDirectory() };
  }));
  res.json(details);
});

// Admin list user
app.get('/api/admin/users', async (req, res) => {
  const users = await getUsers();
  res.json(users.map(u => ({ username: u.username, isAdmin: u.isAdmin })));
});

// Inisialisasi admin default
initializeDefaultAdmin();

module.exports = app;
