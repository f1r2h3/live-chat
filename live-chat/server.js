// server.js
const express = require("express");
const path = require("path");
const http = require("http");
const multer = require("multer");
const bcrypt = require("bcrypt");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Serve static
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(path.join(__dirname, "public/uploads")));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// In-memory store (replace with DB later)
let users = {};   // { username: { name, passwordHash, profilePic, online } }
let messages = []; // { username, text, profilePic, time }

// Ensure upload directory exists
const uploadDir = path.join(__dirname, "public/uploads");
const upload = multer({ dest: uploadDir });

// --- Signup ---
app.post("/signup", upload.single("profilePic"), async (req, res) => {
  try {
    const { name, password } = req.body;
    if (!name || !password) return res.status(400).json({ error: "Missing fields" });
    if (users[name]) return res.status(400).json({ error: "Username already exists" });

    const passwordHash = await bcrypt.hash(password, 10);
    const profilePic = req.file ? req.file.filename : null;

    users[name] = { name, passwordHash, profilePic, online: false };
    console.log("Signed up:", name);

    // return user data for auto-login
    res.json({ success: true, user: { name, profilePic } });
  } catch (err) {
    console.error("Signup error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// --- Login ---
app.post("/login", async (req, res) => {
  try {
    const { name, password } = req.body;
    const user = users[name];
    if (!user) return res.status(400).json({ error: "User not found" });

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) return res.status(400).json({ error: "Invalid password" });

    // mark online — actual socket join will also set online true when socket emits join
    user.online = true;
    io.emit("userlist", users);

    console.log("Logged in:", name);
    res.json({ success: true, user: { name, profilePic: user.profilePic } });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// --- Update profile ---
app.post("/update-profile", upload.single("profilePic"), async (req, res) => {
  try {
    // expects: name (current username), optional newName, optional newPassword, optional profilePic file
    const { name, newName, newPassword } = req.body;
    if (!name) return res.status(400).json({ error: "Missing current name" });

    const user = users[name];
    if (!user) return res.status(400).json({ error: "User not found" });

    // rename if requested
    let finalName = name;
    if (newName && newName !== name) {
      if (users[newName]) return res.status(400).json({ error: "New username already taken" });
      // copy and delete old key
      users[newName] = { ...user, name: newName };
      delete users[name];
      finalName = newName;
    }

    // update password
    if (newPassword && newPassword.trim().length > 0) {
      const hash = await bcrypt.hash(newPassword, 10);
      users[finalName].passwordHash = hash;
    }

    // update profile pic
    if (req.file) {
      users[finalName].profilePic = req.file.filename;
    }

    // make sure online flag remains
    users[finalName].online = users[finalName].online || false;

    // broadcast updated userlist
    io.emit("userlist", users);

    res.json({ success: true, user: { name: finalName, profilePic: users[finalName].profilePic } });
  } catch (err) {
    console.error("Update-profile error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// --- Logout endpoint ---
app.post("/logout", (req, res) => {
  try {
    const { name } = req.body;
    if (name && users[name]) {
      users[name].online = false;
      io.emit("userlist", users);
    }
    res.json({ success: true });
  } catch (err) {
    console.error("Logout error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// --- Get messages ---
app.get("/messages", (req, res) => {
  res.json(messages);
});

// --- Socket.io ---
io.on("connection", (socket) => {
  console.log("Socket connected:", socket.id);

  socket.on("join", (data) => {
    if (data && data.username && users[data.username]) {
      users[data.username].online = true;
      // broadcast updated list
      io.emit("userlist", users);
    }
  });

  socket.on("chat", (msg) => {
    if (!msg || !msg.username || !msg.text) return;
    const newMsg = {
      username: msg.username,
      text: msg.text,
      profilePic: msg.profilePic || null,
      time: Date.now()
    };
    messages.push(newMsg);
    io.emit("chat", newMsg);
  });

  socket.on("typing", (username) => {
    socket.broadcast.emit("typing", username);
  });
  socket.on("stoptyping", () => {
    socket.broadcast.emit("stoptyping");
  });

  socket.on("disconnect", () => {
    // mark everyone offline conservatively (without socket->user mapping it's approximate)
    for (const u in users) users[u].online = users[u].online && users[u].online; // keep as is (we don't map sockets)
    io.emit("userlist", users);
    console.log("Socket disconnected:", socket.id);
  });
});

// Start server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
