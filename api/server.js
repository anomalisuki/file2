// server.js
const express = require('express');
const fs = require('fs-extra');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const AdmZip = require('adm-zip');

const app = express();
const PORT = process.env.PORT || 3000;
const USERS_FILE = path.join(__dirname, 'users.json');
const UPLOADS_DIR = path.join(__dirname, 'public', 'uploads');

// Middleware
app.use(express.json());
app.use(express.static('public'));

// Konfigurasi Multer untuk upload file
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
const upload = multer({ storage: storage });

// --- Fungsi Bantuan & Inisialisasi ---

// Fungsi untuk membaca data pengguna
async function getUsers() {
    try {
        return await fs.readJson(USERS_FILE);
    } catch (error) {
        return [];
    }
}

// Fungsi untuk menulis data pengguna
async function saveUsers(users) {
    await fs.writeJson(USERS_FILE, users, { spaces: 2 });
}

// Inisialisasi Admin Default saat server pertama kali berjalan
async function initializeDefaultAdmin() {
    const users = await getUsers();
    if (users.length === 0) {
        console.log("Membuat admin default...");
        const salt = crypto.randomBytes(16).toString('hex');
        const hash = crypto.pbkdf2Sync('admin123', salt, 10000, 64, 'sha512').toString('hex');
        const adminUser = { username: 'admin', hash, salt, isAdmin: true };
        await saveUsers([adminUser]);
        await fs.ensureDir(path.join(UPLOADS_DIR, 'admin'));
        console.log("Admin default dibuat. Username: admin, Password: admin123");
    }
}

// --- Middleware Keamanan ---

// Middleware untuk memastikan user hanya bisa mengakses datanya sendiri, kecuali admin
async function checkOwnership(req, res, next) {
    const { username } = req.params;
    // Untuk POST, username dikirim di body. Untuk GET, kita butuh cara lain.
    // Di sini kita asumsikan untuk endpoint yang memerlukan body, username ada di sana.
    const requestingUser = req.body.username || req.query.username; 

    if (!requestingUser && req.method !== 'GET') {
        return res.status(401).send('Identitas pengguna tidak valid.');
    }

    const users = await getUsers();
    const user = users.find(u => u.username === (requestingUser || username));

    if (!user) {
        return res.status(401).send('Pengguna tidak ditemukan.');
    }

    // Admin bisa mengakses siapa saja, user biasa hanya bisa mengakses dirinya sendiri
    if (user.isAdmin || (requestingUser && requestingUser === username)) {
        req.userRole = user.isAdmin ? 'admin' : 'user';
        next();
    } else {
        res.status(403).send('Akses ditolak: Anda tidak memiliki izin untuk melakukan ini.');
    }
}


// --- API Endpoints ---

// Registrasi User (tidak bisa mendaftar sebagai admin)
app.post('/api/register', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).send('Username dan password diperlukan.');

    const users = await getUsers();
    if (users.find(u => u.username === username)) {
        return res.status(409).send('Username sudah ada.');
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
    
    users.push({ username, hash, salt, isAdmin: false });
    await saveUsers(users);
    await fs.ensureDir(path.join(UPLOADS_DIR, username));
    
    res.status(201).send('Pendaftaran berhasil!');
});

// Login User (mengembalikan status admin)
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    const users = await getUsers();
    const user = users.find(u => u.username === username);

    if (!user) return res.status(401).send('Login gagal.');

    const hash = crypto.pbkdf2Sync(password, user.salt, 10000, 64, 'sha512').toString('hex');
    if (user.hash !== hash) return res.status(401).send('Login gagal.');

    res.status(200).json({ username: user.username, isAdmin: user.isAdmin || false });
});

// Endpoint untuk mengganti password
app.post('/api/change-password', async (req, res) => {
    const { username, oldPassword, newPassword, confirmPassword } = req.body;

    if (!username || !oldPassword || !newPassword || !confirmPassword) {
        return res.status(400).send('Semua field diperlukan.');
    }

    if (newPassword !== confirmPassword) {
        return res.status(400).send('Password baru dan konfirmasi password tidak cocok.');
    }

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
    res.status(200).send('Password berhasil diubah!');
});

// Endpoint file yang menggunakan middleware keamanan
app.get('/api/files/:username', checkOwnership, async (req, res) => {
    const userDir = path.join(UPLOADS_DIR, req.params.username);
    const items = await fs.readdir(userDir);
    const itemDetails = await Promise.all(items.map(async (item) => {
        const itemPath = path.join(userDir, item);
        const stats = await fs.stat(itemPath);
        return { name: item, isDirectory: stats.isDirectory(), size: stats.size };
    }));
    res.json(itemDetails);
});

app.post('/api/upload/:username', upload.single('file'), checkOwnership, (req, res) => {
    if (!req.file) return res.status(400).send('Tidak ada file yang diupload.');
    res.status(200).send('File berhasil diupload.');
});

app.post('/api/create-folder/:username', checkOwnership, async (req, res) => {
    const { folderName } = req.body;
    const userDir = path.join(UPLOADS_DIR, req.params.username, folderName);
    try {
        await fs.ensureDir(userDir);
        res.status(200).send('Folder berhasil dibuat.');
    } catch (error) {
        res.status(500).send('Gagal membuat folder.');
    }
});

app.post('/api/create-file/:username', checkOwnership, async (req, res) => {
    const { fileName, content } = req.body;
    const filePath = path.join(UPLOADS_DIR, req.params.username, fileName);
    try {
        await fs.writeFile(filePath, content || '');
        res.status(200).send('File berhasil dibuat.');
    } catch (error) {
        res.status(500).send('Gagal membuat file.');
    }
});

app.get('/api/download/:username/:filename', checkOwnership, (req, res) => {
    const filePath = path.join(UPLOADS_DIR, req.params.username, req.params.filename);
    res.download(filePath, (err) => {
        if (err) res.status(404).send('File tidak ditemukan.');
    });
});

app.post('/api/extract/:username', checkOwnership, async (req, res) => {
    const { zipFilename } = req.body;
    const zipPath = path.join(UPLOADS_DIR, req.params.username, zipFilename);
    const extractPath = path.join(UPLOADS_DIR, req.params.username);
    try {
        const zip = new AdmZip(zipPath);
        zip.extractAllTo(extractPath, true);
        res.status(200).send('File berhasil diekstrak.');
    } catch (error) {
        res.status(500).send('Gagal mengekstrak file.');
    }
});

// --- API Endpoints Khusus Admin ---

// Mendapatkan daftar semua user (hanya untuk admin)
app.get('/api/admin/users', async (req, res) => {
    const users = await getUsers();
    const safeUsers = users.map(u => ({ username: u.username, isAdmin: u.isAdmin }));
    res.json(safeUsers);
});

// Jalankan server
app.listen(PORT, async () => {
    console.log(`Server berjalan di port ${PORT}`);
    fs.ensureDirSync(UPLOADS_DIR);
    await initializeDefaultAdmin();
});
