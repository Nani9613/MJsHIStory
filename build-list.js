// 部署時自動列出 images/intro/ 裡的照片，寫成 list.json 給首頁讀取（不用手動執行）
const fs = require("fs");
const path = require("path");
const dir = path.join(__dirname, "images", "intro");
fs.mkdirSync(dir, { recursive: true });
const files = fs.readdirSync(dir).filter((f) => !f.startsWith(".") && /\.(jpe?g|png|webp|gif)$/i.test(f));
fs.writeFileSync(path.join(dir, "list.json"), JSON.stringify(files));
console.log(`首頁照片：${files.length} 張`);
