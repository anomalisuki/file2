document.addEventListener('DOMContentLoaded', () => {
    // Elemen Halaman
    const loginPage = document.getElementById('loginPage');
    const registerPage = document.getElementById('registerPage');
    const fileManagerPage = document.getElementById('fileManagerPage');
    const adminPage = document.getElementById('adminPage');

    // Elemen Navigasi
    const showRegisterLink = document.getElementById('showRegisterLink');
    const showLoginLink = document.getElementById('showLoginLink');
    const logoutLink = document.getElementById('logoutLink');
    const logoutLinkAdmin = document.getElementById('logoutLinkAdmin');

    // Elemen Form
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');

    // Elemen File Manager (User)
    const currentUserSpan = document.getElementById('currentUser');
    const fileList = document.getElementById('fileList');
    const uploadBtn = document.getElementById('uploadBtn');
    const fileInput = document.getElementById('fileInput');
    const createFolderBtn = document.getElementById('createFolderBtn');
    const createFileBtn = document.getElementById('createFileBtn');

    // Elemen Admin Dashboard
    const adminUserList = document.getElementById('adminUserList');
    const adminFileList = document.getElementById('adminFileList');
    const viewingUserTitle = document.getElementById('viewingUserTitle');

    // Elemen Modal Ganti Password
    const changePasswordBtn = document.getElementById('changePasswordBtn');
    const changePasswordModal = document.getElementById('changePasswordModal');
    const changePasswordForm = document.getElementById('changePasswordForm');
    const closeBtn = document.querySelector('.close-btn');

    let currentUser = null;
    let isAdmin = false;

    // --- Fungsi Navigasi Halaman ---
    function showPage(page) {
        document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
        page.classList.add('active');
    }

    showRegisterLink.addEventListener('click', (e) => { e.preventDefault(); showPage(registerPage); });
    showLoginLink.addEventListener('click', (e) => { e.preventDefault(); showPage(loginPage); });
    
    const logout = () => {
        currentUser = null;
        isAdmin = false;
        showPage(loginPage);
    };
    logoutLink.addEventListener('click', (e) => { e.preventDefault(); logout(); });
    logoutLinkAdmin.addEventListener('click', (e) => { e.preventDefault(); logout(); });

    // --- Logika Registrasi ---
    registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('regUsername').value;
        const password = document.getElementById('regPassword').value;
        const confirmPassword = document.getElementById('regConfirmPassword').value;
        if (password !== confirmPassword) { alert('Password tidak cocok!'); return; }

        const response = await fetch('/api/register', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        alert(await response.text());
        if (response.ok) { showPage(loginPage); registerForm.reset(); }
    });

    // --- Logika Login ---
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('loginUsername').value;
        const password = document.getElementById('loginPassword').value;

        const response = await fetch('/api/login', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });

        if (response.ok) {
            const data = await response.json();
            currentUser = data.username;
            isAdmin = data.isAdmin;
            
            if (isAdmin) {
                showPage(adminPage);
                loadAdminDashboard();
            } else {
                currentUserSpan.textContent = currentUser;
                showPage(fileManagerPage);
                loadFiles();
            }
        } else {
            alert(await response.text());
        }
    });

    // --- Logika File Manager (User Biasa) ---
    async function loadFiles() {
        if (!currentUser) return;
        const response = await fetch(`/api/files/${currentUser}`);
        const items = await response.json();
        renderFileList(items, fileList, currentUser);
    }

    // --- Logika Admin Dashboard ---
    async function loadAdminDashboard() {
        const usersResponse = await fetch('/api/admin/users');
        const users = await usersResponse.json();
        adminUserList.innerHTML = '';
        users.forEach(user => {
            const li = document.createElement('li');
            li.textContent = `${user.username} ${user.isAdmin ? '(Admin)' : ''}`;
            li.onclick = () => {
                document.querySelectorAll('#adminUserList li').forEach(l => l.classList.remove('active'));
                li.classList.add('active');
                viewingUserTitle.textContent = user.username;
                loadAdminFilesForUser(user.username);
            };
            adminUserList.appendChild(li);
        });
        if (users.length > 0) {
            adminUserList.firstChild.click();
        }
    }

    async function loadAdminFilesForUser(username) {
        const response = await fetch(`/api/files/${username}`);
        const items = await response.json();
        renderFileList(items, adminFileList, username, true);
    }

    // --- Fungsi Pembantu untuk Render File List ---
    function renderFileList(items, listElement, username, is_admin = false) {
        listElement.innerHTML = '';
        items.forEach(item => {
            const fileItem = document.createElement('div');
            fileItem.className = 'file-item';
            
            const fileInfo = document.createElement('div');
            fileInfo.className = 'file-info';
            fileInfo.innerHTML = `
                <span class="file-name">${item.isDirectory ? '📁' : '📄'} ${item.name}</span>
                ${!item.isDirectory ? `<span class="file-size">(${(item.size / 1024).toFixed(2)} KB)</span>` : ''}
            `;
            fileItem.appendChild(fileInfo);

            const fileActions = document.createElement('div');
            fileActions.className = 'file-actions';

            if (!item.isDirectory) {
                const downloadBtn = document.createElement('button');
                downloadBtn.textContent = 'Download';
                downloadBtn.onclick = () => window.location.href = `/api/download/${username}/${item.name}`;
                fileActions.appendChild(downloadBtn);

                if (/\.(jpg|jpeg|png|gif)$/i.test(item.name)) {
                    const img = document.createElement('img');
                    img.src = `/uploads/${username}/${item.name}`;
                    img.className = 'file-image-preview';
                    fileInfo.appendChild(img);
                }
                
                if (/\.zip$/i.test(item.name) && !is_admin) {
                    const extractBtn = document.createElement('button');
                    extractBtn.textContent = 'Ekstrak';
                    extractBtn.onclick = () => extractFile(item.name);
                    fileActions.appendChild(extractBtn);
                }
            }
            fileItem.appendChild(fileActions);
            listElement.appendChild(fileItem);
        });
    }

    // --- Event Handlers untuk User Biasa ---
    uploadBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
        const file = fileInput.files[0]; if (!file) return;
        const formData = new FormData();
        formData.append('file', file);
        const response = await fetch(`/api/upload/${currentUser}`, { method: 'POST', body: formData });
        alert(await response.text()); if (response.ok) loadFiles();
    });

    createFolderBtn.addEventListener('click', async () => {
        const folderName = prompt('Masukkan nama folder:'); if (!folderName) return;
        const response = await fetch(`/api/create-folder/${currentUser}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser, folderName })
        });
        alert(await response.text()); if (response.ok) loadFiles();
    });

    createFileBtn.addEventListener('click', async () => {
        const fileName = prompt('Masukkan nama file:'); if (!fileName) return;
        const response = await fetch(`/api/create-file/${currentUser}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser, fileName, content: '' })
        });
        alert(await response.text()); if (response.ok) loadFiles();
    });
    
    async function extractFile(filename) {
        const response = await fetch(`/api/extract/${currentUser}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser, zipFilename: filename })
        });
        alert(await response.text()); if (response.ok) loadFiles();
    }

    // --- Logika Ganti Password ---
    changePasswordBtn.addEventListener('click', () => changePasswordModal.classList.add('active'));
    closeBtn.addEventListener('click', () => { changePasswordModal.classList.remove('active'); changePasswordForm.reset(); });
    window.addEventListener('click', (event) => {
        if (event.target == changePasswordModal) {
            changePasswordModal.classList.remove('active');
            changePasswordForm.reset();
        }
    });

    changePasswordForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const oldPassword = document.getElementById('oldPassword').value;
        const newPassword = document.getElementById('newPassword').value;
        const confirmNewPassword = document.getElementById('confirmNewPassword').value;

        const response = await fetch('/api/change-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser, oldPassword, newPassword, confirmPassword: confirmNewPassword })
        });

        const message = await response.text();
        alert(message);
        if (response.ok) {
            changePasswordModal.classList.remove('active');
            changePasswordForm.reset();
        }
    });
});