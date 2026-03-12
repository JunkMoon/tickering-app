const express = require('express');
const cors = require('cors');
const http = require('http');
const socketIO = require('socket.io');
const mysql = require('mysql2/promise');
const { GoogleGenerativeAI } = require("@google/generative-ai");

// Initialize Gemini with the 2026 stable alias
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const app = express();
app.use(cors());
app.use(express.json());

const dbConfig = {
  host: (process.env.DB_HOST || 'db'),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || 'rootpassword',
  database: process.env.MYSQL_DATABASE || 'ticketing_db',
};

// Global pool variable
let pool;

async function initDB() {
  let connected = false;
  let attempts = 0;

  while (!connected && attempts < 10) {
    try {
      pool = mysql.createPool(dbConfig);
      await pool.query('SELECT 1'); 
      console.log('✅ Connected to MySQL database');
      connected = true;

      // 1. Users Table (With Role) - Create if not exists
      await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
          UserID INT AUTO_INCREMENT PRIMARY KEY,
          UserName VARCHAR(255) NOT NULL,
          UserEmail VARCHAR(255) UNIQUE NOT NULL,
          UserPassword VARCHAR(255) NOT NULL,
          Role ENUM('user', 'technician') DEFAULT 'user',
          CreatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // 2. Add Role column if it doesn't exist (for older databases)
      try {
        await pool.query(`
          ALTER TABLE users 
          ADD COLUMN Role ENUM('user', 'technician') DEFAULT 'user' AFTER UserPassword
        `);
        console.log('✅ Added Role column to users table');
      } catch (err) {
        // Column likely already exists - ignore error
        if (!err.message.includes('Duplicate column')) {
          console.log('Note: Role column may already exist', err.message);
        }
      }

      // 3. Tickets Table
      await pool.query(`
        CREATE TABLE IF NOT EXISTS tickets (
          ticket_id VARCHAR(255) PRIMARY KEY,
          user_id INT NOT NULL,
          subject TEXT,
          status ENUM('ai_chatting', 'pending_tech', 'in_progress', 'resolved') DEFAULT 'ai_chatting',
          assigned_tech_id INT DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(UserID)
        )
      `);

      // 4. Chat Messages
      await pool.query(`
        CREATE TABLE IF NOT EXISTS chat_messages (
          id INT AUTO_INCREMENT PRIMARY KEY,
          ticket_id VARCHAR(255) NOT NULL,
          role ENUM('user', 'assistant', 'technician') NOT NULL,
          message TEXT NOT NULL,
          metadata JSON DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX (ticket_id)
        )
      `);
      
      console.log('✅ MySQL tables verified');
    } catch (err) {
      attempts++;
      console.log(`❌ Connection failed: ${err.message}`);
      await new Promise(res => setTimeout(res, 5000));
    }
  }
}

const server = http.createServer(app);
const io = socketIO(server, {
  cors: { origin: "*", methods: ["GET", "POST"] }
});

io.on('connection', (socket) => {
  socket.on('joinChat', async (data) => {
    const { ticketID, UserID } = data;
    socket.join(ticketID);
    try {
      let [results] = await pool.query(
        "SELECT * FROM chat_messages WHERE ticket_id = ? ORDER BY created_at ASC", 
        [ticketID]
      );

      if (results.length === 0) {
        const [welcomeResult] = await pool.query(
          "INSERT INTO chat_messages (ticket_id, role, message) VALUES (?, 'assistant', ?)",
          [ticketID, "Welcome! What is the problem you are having today?"]
        );
        results = [{
          id: welcomeResult.insertId,
          ticket_id: ticketID,
          role: 'assistant',
          message: "Welcome! What is the problem you are having today?",
          created_at: new Date()
        }];
      }

      socket.emit('chatHistory', results);
    } catch (err) {
      console.error('Error loading history:', err);
    }
  });

  socket.on('sendMessage', async (data) => {
    const { ticketID, UserID, role, message, metadata } = data;
    
    try {
      const metaObj = typeof metadata === 'string' ? JSON.parse(metadata) : metadata;

      await pool.query(
        "INSERT IGNORE INTO tickets (ticket_id, user_id, subject) VALUES (?, ?, ?)",
        [ticketID, UserID, metaObj?.subject || "New Support Request"]
      );

      const [result] = await pool.query(
        "INSERT INTO chat_messages (ticket_id, role, message, metadata) VALUES (?, ?, ?, ?)", 
        [ticketID, role, message, metadata ? JSON.stringify(metadata) : null]
      );
      
      io.to(ticketID).emit('newMessage', {
        id: result.insertId,
        ticketID, 
        role, 
        message, 
        metadata,
        timestamp: new Date().toISOString()
      });

      if (metaObj?.type === 'description') {
        await pool.query("UPDATE tickets SET subject = ? WHERE ticket_id = ?", [message, ticketID]);
      }

      let assistantReply = null;
      if (metaObj?.type === 'description') {
        assistantReply = "What is your device or system? (e.g. Windows, iPhone)";
      } else if (metaObj?.type === 'deviceInfo') {
        assistantReply = "Is this a hardware or software issue?";
      }

      if (assistantReply) {
        const [aiResult] = await pool.query(
          "INSERT INTO chat_messages (ticket_id, role, message) VALUES (?, 'assistant', ?)",
          [ticketID, assistantReply]
        );
        io.to(ticketID).emit('newMessage', {
          id: aiResult.insertId,
          ticketID,
          role: 'assistant',
          message: assistantReply,
          timestamp: new Date().toISOString()
        });
      }

      if (message.toLowerCase().includes("talk to a human") || message.toLowerCase().includes("technician")) {
          await pool.query("UPDATE tickets SET status = 'pending_tech' WHERE ticket_id = ?", [ticketID]);
          io.emit('ticketStatusUpdate', { ticketID, status: 'pending_tech' });
      }

      if (role === 'user' && metaObj?.type === 'category') {
        const [history] = await pool.query(
          "SELECT role, message FROM chat_messages WHERE ticket_id = ? ORDER BY created_at ASC",
          [ticketID]
        );

        const model = genAI.getGenerativeModel({ model: "gemini-flash-latest" });
        const chatContext = history.map(m => `${m.role}: ${m.message}`).join("\n");
        const prompt = `You are a helpful IT Support Assistant. 
        The user provided: \n${chatContext}\n
        Provide a troubleshooting response. 
        Note: If you cannot solve this or the user is frustrated, include the word [HANDOFF] in your response.`;

        const aiResult = await model.generateContent(prompt);
        const aiResponse = aiResult.response.text();

        if (aiResponse.includes("[HANDOFF]")) {
            await pool.query("UPDATE tickets SET status = 'pending_tech' WHERE ticket_id = ?", [ticketID]);
            io.emit('ticketStatusUpdate', { ticketID, status: 'pending_tech' });
        }

        const [aiDbResult] = await pool.query(
          "INSERT INTO chat_messages (ticket_id, role, message) VALUES (?, ?, ?)", 
          [ticketID, 'assistant', aiResponse]
        );

        io.to(ticketID).emit('newMessage', {
          id: aiDbResult.insertId,
          ticketID,
          role: 'assistant',
          message: aiResponse,
          timestamp: new Date().toISOString()
        });
      }
      
    } catch (err) {
      console.error('❌ Error in sendMessage:', err);
    }
  });
});

// LOGIN & SIGNUP ENDPOINTS
app.post('/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const [rows] = await pool.query("SELECT * FROM users WHERE UserEmail = ? AND UserPassword = ?", [email, password]);
    if (rows.length === 0) return res.status(401).json({ message: "Invalid credentials" });
    res.status(200).json({ message: "Login successful", user: rows[0] });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post('/signup', async (req, res) => {
  const { name, email, password } = req.body;
  try {
    // Determine role based on email domain
    const role = email.toLowerCase().endsWith('@chaiteaxt.com') ? 'technician' : 'user';
    
    await pool.query(
      "INSERT INTO users (UserName, UserEmail, UserPassword, Role) VALUES (?, ?, ?, ?)",
      [name, email, password, role]
    );
    res.status(201).json({ message: "User created", role });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// TECHNICIAN ENDPOINT
app.get('/api/technician/tickets', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT t.*, u.UserName as userName 
      FROM tickets t
      JOIN users u ON t.user_id = u.UserID
      WHERE t.status = 'pending_tech'
      ORDER BY t.created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// USER TICKETS ENDPOINT
app.get('/api/tickets/user/:userId', async (req, res) => {
  const { userId } = req.params;
  try {
    const [rows] = await pool.query(`
      SELECT 
        t.ticket_id,
        t.subject,
        t.status,
        t.created_at,
        (SELECT message FROM chat_messages 
         WHERE ticket_id = t.ticket_id AND role = 'user' 
         ORDER BY created_at ASC LIMIT 1) as first_message,
        (SELECT message FROM chat_messages 
         WHERE ticket_id = t.ticket_id AND role = 'user' 
           AND JSON_EXTRACT(metadata, '$.type') = 'deviceInfo'
         ORDER BY created_at ASC LIMIT 1) as device_message,
        (SELECT message FROM chat_messages 
         WHERE ticket_id = t.ticket_id AND role = 'user' 
           AND JSON_EXTRACT(metadata, '$.type') = 'category'
         ORDER BY created_at ASC LIMIT 1) as category_message
      FROM tickets t
      WHERE t.user_id = ?
      ORDER BY t.created_at DESC
    `, [userId]);

    const tickets = rows.map(row => ({
      ticketID: row.ticket_id,
      description: row.first_message || row.subject || 'Support Request',
      deviceInfo: row.device_message || '',
      category: row.category_message || '',
      status: row.status,
      createdAt: row.created_at
    }));

    res.json({ success: true, tickets });
  } catch (err) {
    console.error('Error fetching user tickets:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// USER PROFILE UPDATE ENDPOINT
app.put('/api/user/:userId', async (req, res) => {
  const { userId } = req.params;
  const { name, email, oldPassword, password } = req.body;

  try {
    if (password) {
      if (!oldPassword) {
        return res.status(400).json({ success: false, message: 'Old password required' });
      }
      const [rows] = await pool.query('SELECT UserPassword FROM users WHERE UserID = ?', [userId]);
      if (rows.length === 0) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }
      if (rows[0].UserPassword !== oldPassword) {
        return res.status(401).json({ success: false, message: 'Old password incorrect' });
      }
      await pool.query('UPDATE users SET UserPassword = ? WHERE UserID = ?', [password, userId]);
    }

    if (name) {
      await pool.query('UPDATE users SET UserName = ? WHERE UserID = ?', [name, userId]);
    }
    if (email) {
      await pool.query('UPDATE users SET UserEmail = ? WHERE UserID = ?', [email, userId]);
    }

    res.json({ success: true, message: 'Profile updated' });
  } catch (err) {
    console.error('Error updating user:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Start server after DB is ready
(async () => {
  await initDB();
  server.listen(8000, '0.0.0.0', () => {
    console.log("✅ Backend running on port 8000");
  });
})();