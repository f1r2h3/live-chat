// public/code.js
document.addEventListener("DOMContentLoaded", () => {
  const socket = io();
  let uname = null;
  let profilePic = null;

  const splash = document.getElementById("splash-screen");
  const authScreen = document.getElementById("auth-screen");
  const chatScreen = document.getElementById("chat-screen");
  const sidebar = document.getElementById("sidebar");

  // Splash => auth
  setTimeout(() => {
    splash.classList.add("fade-out");
    setTimeout(() => {
      splash.style.display = "none";
      authScreen.style.display = "flex";
    }, 600);
  }, 3000);

  function transitionToChat() {
    authScreen.classList.add("fade-out");
    setTimeout(() => {
      authScreen.style.display = "none";
      chatScreen.style.display = "flex";
    }, 600);
  }

  // Tabs
  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", function() {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      this.classList.add("active");
      const tab = this.dataset.tab;
      document.querySelectorAll(".tab-content").forEach(tc => tc.classList.add("hidden"));
      document.getElementById(tab).classList.remove("hidden");
    });
  });

  // Signup (auto-login)
  document.getElementById("signup-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await fetch("/signup", { method: "POST", body: fd });
      const data = await res.json();
      if (res.ok && data.success) {
        uname = data.user.name;
        profilePic = data.user.profilePic;
        document.getElementById("myProfilePic").src = profilePic ? `/uploads/${profilePic}` : "/default.png";
        socket.emit("join", { username: uname, profilePic, online: true });
        transitionToChat();
        loadMessages();
      } else {
        alert(data.error || "Signup failed");
      }
    } catch (err) {
      console.error("Signup error", err);
      alert("Signup failed");
    }
  });

  // Login
  document.getElementById("login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const body = new URLSearchParams(new FormData(e.target)).toString();
    try {
      const res = await fetch("/login", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      const data = await res.json();
      if (res.ok && data.success) {
        uname = data.user.name;
        profilePic = data.user.profilePic;
        document.getElementById("myProfilePic").src = profilePic ? `/uploads/${profilePic}` : "/default.png";
        socket.emit("join", { username: uname, profilePic, online: true });
        transitionToChat();
        loadMessages();
      } else {
        alert(data.error || "Login failed");
      }
    } catch (err) {
      console.error("Login error", err);
      alert("Login failed");
    }
  });

  async function loadMessages() {
    try {
      const res = await fetch("/messages");
      if (res.ok) {
        const msgs = await res.json();
        msgs.forEach(m => renderMessage(m.username === uname ? "my" : "other", m));
      }
    } catch (err) {
      console.error("loadMessages error", err);
    }
  }

  // Send
  document.getElementById("send-message")?.addEventListener("click", () => {
    const input = document.getElementById("message-input");
    if (!input.value.trim()) return;
    const msg = { username: uname, text: input.value.trim(), profilePic };
    renderMessage("my", msg);
    socket.emit("chat", msg);
    input.value = "";
  });

  function renderMessage(type, message) {
    const container = document.getElementById("messages");
    if (!container) return;
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const el = document.createElement("div");
    el.className = "message " + (type === "my" ? "my-message" : "other-message");
    el.innerHTML = `
      <div><strong>${type === "my" ? "You" : escapeHtml(message.username)}:</strong> ${escapeHtml(message.text)}</div>
      <div class="time">${time}</div>
    `;
    container.appendChild(el);
    container.scrollTop = container.scrollHeight;
  }
  function escapeHtml(s){ return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;"); }

  // Sockets
  socket.on("chat", (m) => { if (m.username !== uname) renderMessage("other", m); });
  socket.on("userlist", (users) => {
    const list = document.getElementById("users-list");
    if (!list) return;
    list.innerHTML = "";
    Object.values(users).forEach(u => {
      const li = document.createElement("li");
      li.innerHTML = `
        <img src="/uploads/${u.profilePic || "default.png"}" alt="avatar"/>
        <span>${escapeHtml(u.name)}</span>
        <span class="${u.online ? "online" : "offline"}">●</span>
      `;
      list.appendChild(li);
    });
  });
  socket.on("typing", (username) => { const el = document.getElementById("typing-indicator"); if (el) el.innerText = `${username} typing...`; });
  socket.on("stoptyping", () => { const el = document.getElementById("typing-indicator"); if (el) el.innerText = ""; });

  // Sidebar open/close (mobile)
  document.getElementById("sidebar-toggle")?.addEventListener("click", () => { sidebar.classList.toggle("open"); });
  document.getElementById("sidebar-close")?.addEventListener("click", () => { sidebar.classList.remove("open"); });

  // Help modal
  const helpModal = document.getElementById("help-modal");
  document.getElementById("help-btn")?.addEventListener("click", () => { helpModal.classList.remove("hidden"); });
  helpModal?.querySelector(".close")?.addEventListener("click", () => { helpModal.classList.add("hidden"); });

  // Settings modal open
  const settingsModal = document.getElementById("settings-modal");
  const settingsBtn = document.getElementById("settings-btn");
  settingsBtn?.addEventListener("click", () => {
    if (!settingsModal) return;
    settingsModal.classList.remove("hidden");
    // populate current values
    document.getElementById("settings-pic").src = profilePic ? `/uploads/${profilePic}` : "/default.png";
    document.getElementById("settings-name").innerText = uname || "";
    document.getElementById("current-name").value = uname || "";
  });
  settingsModal?.querySelector(".close")?.addEventListener("click", () => { settingsModal.classList.add("hidden"); });

  // Update profile form submit
  document.getElementById("update-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    // append current name
    fd.append("name", document.getElementById("current-name").value);
    try {
      const res = await fetch("/update-profile", { method: "POST", body: fd });
      const data = await res.json();
      if (res.ok && data.success) {
        // update local vars
        const newName = data.user.name;
        const newPic = data.user.profilePic;
        if (newName) uname = newName;
        if (newPic) profilePic = newPic;
        document.getElementById("myProfilePic").src = profilePic ? `/uploads/${profilePic}` : "/default.png";
        document.getElementById("settings-pic").src = profilePic ? `/uploads/${profilePic}` : "/default.png";
        document.getElementById("settings-name").innerText = uname;
        document.getElementById("current-name").value = uname;
        alert("Profile updated");
        settingsModal.classList.add("hidden");
        // re-emit join to update server-side online state if needed
        socket.emit("join", { username: uname, profilePic, online: true });
      } else {
        alert(data.error || "Update failed");
      }
    } catch (err) {
      console.error("update-profile error", err);
      alert("Update failed");
    }
  });

  // Logout: call server and reload
  document.getElementById("logout")?.addEventListener("click", async () => {
    if (!uname) return location.reload();
    try {
      await fetch("/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: uname }) });
    } catch (err) {
      console.warn("logout request failed", err);
    } finally {
      location.reload();
    }
  });
});
