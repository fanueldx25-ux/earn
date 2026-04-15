const express = require('express');
const fs = require('fs');
const path = require('path');
const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static('public'));

// --- DATABASE CONFIG ---
const DB_FILE = path.join(__dirname, 'db.json');

const initialData = {
    users: [],
    tasks: [
        { id: 't1', title: 'Join our WhatsApp Channel', reward: 500, link: 'https://whatsapp.com' },
        { id: 't2', title: 'Follow VIG on Facebook', reward: 500, link: 'https://facebook.com' }
    ],
    transactions: []
};

// Initialize DB if file is missing or empty
function initDB() {
    if (!fs.existsSync(DB_FILE) || fs.statSync(DB_FILE).size === 0) {
        fs.writeFileSync(DB_FILE, JSON.stringify(initialData, null, 2));
        console.log("Database initialized successfully.");
    }
}

function readDB() {
    try {
        const data = fs.readFileSync(DB_FILE, 'utf8');
        return JSON.parse(data || JSON.stringify(initialData));
    } catch (err) {
        return initialData;
    }
}

function writeDB(data) {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
}

initDB();

// --- HELPER: ID GENERATOR ---
function generateShortId() {
    return 'VIG-' + Math.random().toString(36).substr(2, 4).toUpperCase();
}

// --- USER AUTH ROUTES ---

app.post('/api/auth/register', (req, res) => {
    const { name, username, email, password, refBy } = req.body;
    const db = readDB();

    if (db.users.find(u => u.email.toLowerCase() === email.toLowerCase())) {
        return res.json({ success: false, message: 'Email already exists' });
    }
    if (db.users.find(u => u.username.toLowerCase() === username.toLowerCase())) {
        return res.json({ success: false, message: 'Username taken' });
    }

    const newUser = {
        id: generateShortId(),
        name,
        username: username.toLowerCase(),
        email: email.toLowerCase(),
        password,
        balance: 0,
        isActivated: false,
        refBy: refBy || null,
        completedTasks: [],
        createdAt: new Date().toISOString()
    };

    db.users.push(newUser);
    writeDB(db);
    res.json({ success: true, userId: newUser.id });
});

app.post('/api/auth/login', (req, res) => {
    const { loginKey, password } = req.body;
    const db = readDB();
    const user = db.users.find(u => 
        (u.email.toLowerCase() === loginKey.toLowerCase() || u.username.toLowerCase() === loginKey.toLowerCase()) 
        && u.password === password
    );

    if (user) {
        res.json({ success: true, userId: user.id });
    } else {
        res.status(401).json({ success: false, message: 'Invalid credentials' });
    }
});

app.get('/api/user/:id', (req, res) => {
    const db = readDB();
    const user = db.users.find(u => u.id === req.params.id);
    if (user) {
        const referrals = db.users.filter(u => u.refBy === user.id).length;
        const { password, ...safeUser } = user;
        res.json({ ...safeUser, referrals });
    } else {
        res.status(404).json({ message: 'User not found' });
    }
});

// --- TRANSACTION ROUTES ---

app.post('/api/request-activation', (req, res) => {
    const { userId, txRef } = req.body;
    const db = readDB();
    
    db.transactions.push({
        id: 'TX' + Date.now(),
        userId,
        type: 'PAYMENT',
        amount: 2500,
        txRef,
        status: 'PENDING',
        createdAt: new Date().toISOString()
    });
    writeDB(db);
    res.json({ success: true });
});

app.post('/api/withdraw', (req, res) => {
    const { userId, amount, method, account } = req.body;
    const db = readDB();
    const user = db.users.find(u => u.id === userId);

    if (user && user.isActivated && user.balance >= amount && amount >= 1000) {
        user.balance -= amount;
        db.transactions.push({
            id: 'WD' + Date.now(),
            userId,
            type: 'WITHDRAWAL',
            amount: parseInt(amount),
            method,
            account,
            status: 'PENDING',
            createdAt: new Date().toISOString()
        });
        writeDB(db);
        res.json({ success: true });
    } else {
        res.status(400).json({ success: false, message: 'Withdrawal failed. Check balance or activation.' });
    }
});

// --- ADMIN SYSTEM ROUTES ---

// Admin Login
app.post('/api/admin/login', (req, res) => {
    const { username, password } = req.body;
    if (username === 'admin' && password === 'VIG_ADMIN_2026') {
        res.json({ success: true });
    } else {
        res.status(401).json({ success: false, message: 'Unauthorized' });
    }
});

// Get Pending Approvals
app.get('/api/admin/pending', (req, res) => {
    const db = readDB();
    const pending = db.transactions.filter(t => t.status === 'PENDING');
    res.json(pending);
});

// Handle Approval/Decline
app.post('/api/admin/approve', (req, res) => {
    const { txId, action } = req.body;
    const db = readDB();
    const txIndex = db.transactions.findIndex(t => t.id === txId);
    
    if (txIndex === -1) return res.status(404).json({ message: 'Transaction not found' });
    
    const tx = db.transactions[txIndex];
    tx.status = action;

    if (action === 'APPROVED') {
        const user = db.users.find(u => u.id === tx.userId);
        if (user) {
            if (tx.type === 'PAYMENT') {
                user.isActivated = true;
                // Reward Referrer
                if (user.refBy) {
                    const referrer = db.users.find(u => u.id === user.refBy);
                    if (referrer) referrer.balance += 1000;
                }
            }
            // If Withdrawal is approved, balance is already deducted at request time
        }
    } else if (action === 'DECLINED') {
        // Refund if withdrawal is declined
        if (tx.type === 'WITHDRAWAL') {
            const user = db.users.find(u => u.id === tx.userId);
            if (user) user.balance += tx.amount;
        }
    }

    writeDB(db);
    res.json({ success: true });
});

// Admin Task Management
app.get('/api/admin/tasks', (req, res) => {
    res.json(readDB().tasks);
});

app.post('/api/admin/add-task', (req, res) => {
    const db = readDB();
    const newTask = { 
        id: 'T' + Date.now(), 
        title: req.body.title, 
        reward: parseInt(req.body.reward), 
        link: req.body.link 
    };
    db.tasks.push(newTask);
    writeDB(db);
    res.json({ success: true });
});

app.delete('/api/admin/tasks/:id', (req, res) => {
    const db = readDB();
    db.tasks = db.tasks.filter(t => t.id !== req.params.id);
    writeDB(db);
    res.json({ success: true });
});

// --- TASK COMPLETION ---

app.post('/api/complete-task', (req, res) => {
    const { userId, taskId } = req.body;
    const db = readDB();
    const user = db.users.find(u => u.id === userId);
    const task = db.tasks.find(t => t.id === taskId);

    if (user && task && !user.completedTasks.includes(taskId)) {
        if (!user.isActivated) return res.status(403).json({ message: 'Activate account first' });
        
        user.balance += task.reward;
        user.completedTasks.push(taskId);

        // Record in transaction history
        db.transactions.push({
            id: 'TK' + Date.now(),
            userId,
            type: 'TASK_REWARD',
            title: task.title,
            amount: task.reward,
            status: 'APPROVED',
            createdAt: new Date().toISOString()
        });

        writeDB(db);
        res.json({ success: true });
    } else {
        res.status(400).json({ success: false, message: 'Invalid task or already completed' });
    }
});
//----admin view users system for testing purposes only, not used in frontend----
// --- ADMIN: GET ALL USERS WITH STATS ---
app.get('/api/admin/users', (req, res) => {
    const db = readDB();
    const usersWithStats = db.users.map(user => {
        const referralCount = db.users.filter(u => u.refBy === user.id).length;
        const { password, ...safeUser } = user; // Security: Remove password
        return { 
            ...safeUser, 
            referralCount 
        };
    });
    res.json(usersWithStats);
});


// This is likely what's missing in your backend!
app.get('/api/tasks', (req, res) => {
    const db = readDB();
    res.json(db.tasks);
});

// --- ADMIN: GET GLOBAL TRANSACTION HISTORY ---
app.get('/api/admin/history', (req, res) => {
    const db = readDB();
    
    // Map through transactions to attach usernames so Admin knows who is who
    const globalHistory = db.transactions.map(tx => {
        const user = db.users.find(u => u.id === tx.userId);
        return {
            ...tx,
            username: user ? user.username : 'Deleted User'
        };
    }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)); // Newest first

    res.json(globalHistory);
});

// --- UPDATE: TASK COMPLETION HISTORY ---
// Update your existing /api/complete-task to record a transaction log


// ----history route for testing purposes only, not used in frontend----
// --- USER HISTORY ---
app.get('/api/user/history/:userId', (req, res) => {
    const { userId } = req.params;
    const db = readDB();
    
    // Filter transactions and sort by date (newest first)
    const history = db.transactions
        .filter(t => t.userId === userId)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    
    res.json(history);
});

app.listen(PORT, () => {
    console.log(`
    =========================================
    VIG NETWORK SERVER IS LIVE
    URL: http://localhost:${PORT}
    Admin Path: http://localhost:${PORT}/admin.html
    Admin User: admin
    Admin Pass: VIG_ADMIN_2026
    =========================================
    `);
});