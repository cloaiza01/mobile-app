const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const secret = crypto.createHash("sha256").update("mipremiumx.com-mip-app-secret-default").digest("hex");
const token = jwt.sign({ user: "compras@mipremiumx.com" }, secret, { expiresIn: "1h" });
console.log("Token generated");
fetch("http://localhost:3000/api/nextcloud/app-password", {
  method: "POST",
  headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token }
}).then(r => { console.log("Status:", r.status); return r.text(); }).then(t => console.log("Response:", t)).catch(e => console.log("Error:", e.message));
