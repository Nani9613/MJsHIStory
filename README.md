# Michael Jackson 生涯時間軸

## 檔案用途
- index.html：網站首頁（版面骨架）
- css/style.css：外觀（顏色、字體、排版）
- js/app.js：程式（讀取 JSON、產生時間軸、搜尋、篩選）
- data/timeline.json：所有事件資料（日常只需要改這個）

## 本機測試
1. 開啟終端機，進入此資料夾：cd mj-timeline
2. 執行：python3 -m http.server 8000（Windows 可用：py -m http.server 8000）
3. 瀏覽器開啟 http://localhost:8000
（不能直接雙擊 index.html，瀏覽器會擋住 JSON 讀取）

## 新增一筆事件
在 data/timeline.json 的 "events" 中，最後一筆 } 後面加逗號，再貼上：
{
  "date": "1984-02-28",
  "title": "English title",
  "title_zh": "中文名稱",
  "category": "award",
  "era": "thriller",
  "source": "來源名稱",
  "source_url": "https://...",
  "image": "images/1984-grammys.webp"
}
- source、source_url、image 都是選填，不需要的可以整行刪掉（記得保持前一行結尾的逗號正確）。
- 必填欄位只有 date、title_zh、category、era；title（英文名稱）、source、source_url、image 都是選填。
- 網站預設只顯示日期與中文名稱，滑鼠移上去（手機點一下）才顯示英文名稱、圖片與來源。
- date 只知道年份就寫 "1984"，只知道月份寫 "1984-02"，不要編造日期。
- category 必須是檔案上方 categories 的名稱之一；era 必須是 eras 的 id 之一。
- 順序不用管，網站會自動依日期排序。
- 每筆事件之間用逗號分隔，最後一筆後面不能有逗號。

## 加圖片
1. 圖片先壓縮（建議 WebP、寬度約 1000px，可用 squoosh.app）。
2. 放進 images/ 資料夾，檔名用英文與數字，例如 1984-grammys.webp。
3. 在該事件加上 "image": "images/1984-grammys.webp"。
也可以直接填外部圖片網址（要是圖片本身的網址）。

## 字體與作者署名
- 字體（Noto Sans TC、Bodoni Moda）由 Google Fonts 載入，需要網路；沒網路時會自動改用系統字體。
- 作者署名在 index.html 內，搜尋「哪尼 Christina」即可修改（頁首與頁尾各一處）。

## 網站設定（頁首照片、最後更新日期）
在 data/timeline.json 最上方的 "site" 區塊：
- "banner_image"：頁首背景照片。先把照片放進 images/ 資料夾，再填 "images/banner.jpg"。留空就是純黑底。
- "banner_position"：照片對齊位置，例如 "center"、"center top"、"center 30%"。
- "updated"：最後更新日期（顯示在網頁最底部），格式 "2026-12-13"。每次更新事件後，記得自己改這一行。
- "update_note"：這次更新了什麼（選填，不要就整行刪掉）。
照片建議橫式、寬度 1600px 以上、壓縮成 WebP 或 JPG。文字會自動加上暗色遮罩，確保看得清楚。
