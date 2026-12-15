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
- "banner_image"：頁首背景照片。先把照片放進 images/ 資料夾，再填 "images/banner.webp"。留空就是純黑底。
- "banner_position"：照片對齊位置，例如 "center"、"center top"、"center 30%"。
- "updated"：最後更新日期（顯示在網頁最底部），格式 "2026-12-13"。每次更新事件後，記得自己改這一行。
- "update_note"：這次更新了什麼（選填，不要就整行刪掉）。
照片建議橫式、寬度 1600px 以上、壓縮成 WebP 或 JPG。文字會自動加上暗色遮罩，確保看得清楚。

## 標籤（例如「台灣」）
- 標籤和分類是兩回事：每個事件只有一個分類，但可以同時有 0 個、1 個或多個標籤。
- 標籤定義在 timeline.json 的 "tags" 區塊（目前有 "taiwan"）。
- 要讓事件顯示「台灣」標籤，在該事件加上這一行（注意前一行結尾要有逗號）：
  "tags": ["taiwan"],
- 要新增別的標籤，在 "tags" 區塊複製一行，換新的英文代號與中文名稱、顏色，事件裡再用新代號即可。
- 篩選時，分類可複選（符合其中之一即可）；標籤與分類同時選取時，只顯示「兩邊都符合」的事件。

## 時間軸的年份
網站會自動在「年份改變」時，於時間軸上標出年份；事件左側只顯示月日。只填年份的事件會顯示「日期未詳」。

## 頁首照片（banner）
把你的照片命名為 banner.webp，放進 images/ 資料夾即可（timeline.json 裡已經設定為 "images/banner.webp"）。
如果還沒放照片，頁首會顯示純黑底，不會壞掉。

## 深色模式
網站右下角有「深色模式／淺色模式」按鈕，可隨時切換，並會記住選擇。預設是淺色。
分類或標籤在深色模式下想用不同顏色，可以在 timeline.json 加上 "color_dark"（例如 award 與 taiwan 已經設定）。

## 左側選單
「時期」「分類」「標籤」的標題都可以點一下垂直收合／展開，網站會記住你的選擇。

## 事件的選填欄位（全部都可以不填）
{
  "date": "1993-09-04",
  "title": "English title",
  "title_zh": "中文名稱",
  "category": "tour", "era": "dangerous",
  "tags": ["taiwan"],
  "summary": "簡介文字，會顯示在英文名稱與圖片下面。可以用 \n 換行。",
  "youtube": "https://www.youtube.com/watch?v=影片ID",
  "image": "images/檔名.webp",
  "source": "來源名稱", "source_url": "https://..."
}
- summary：簡介。
- youtube：貼 YouTube 網址或 11 碼影片 ID 都可以。先顯示縮圖，點了才載入影片。
- image：點圖片可以放大。

## 每年的代表照片
1. 照片放進 images/years/ 資料夾，例如 1983.png。
2. 在 timeline.json 的 "year_images" 填上：
   "year_images": { "1983": "images/years/1983.png", "1984": "images/years/1984.png" },
3. 寬螢幕：照片會出現在該年時間線的右邊，跟著那一年一起捲動，進場動畫和時間軸一樣，點一下可以放大。窄螢幕與手機：照片放在年份旁邊。
沒有填的年份就不會有照片。全部都沒填，這個功能就不會出現。

## 頁首的 Threads 與 Instagram 連結
在 index.html 搜尋 threads.com，把網址換成你的就可以。

## 時期的小圖示
在 timeline.json 的每個時期加上 "icon"：
- 內建圖示名稱：mic（麥克風）、group（團體）、bowtie（領結）、glove（手套）、fedora（紳士帽）、mask（面具）、book（書）、shield（盾牌）、hourglass（沙漏）、heart（愛心）
- 也可以填自己的圖片路徑，例如 "images/icons/thriller.svg"
- 或直接填 emoji，例如 "🧤"
圖示會顯示在左邊選單，以及時間軸上時期名稱的旁邊。

## 範例內容
目前有幾筆事件放了範例的簡介、圖片、YouTube 影片，以及 4 個年份的範例代表照片（都是空白的範例圖）。
用自己的照片取代時，只要用同樣的檔名覆蓋 images/ 裡的檔案，或在 timeline.json 改路徑即可。

## 照片背景透明
事件照片、年度照片都不再加底色或相框，只顯示照片本身。想要透明背景，請使用 PNG 或 WebP（有透明度）的檔案。
目前的範例照片就是透明背景的 PNG（只有虛線框與文字）。

## 時期收合
點時間軸上的時期名稱（旁邊有小箭頭），可以把整段時期收起來，再點一次展開，網站會記住你的選擇。

## 網站圖示與分享縮圖（圖片請自己做）
需要的檔案與位置：
  favicon.ico                          放在最外層，跟 index.html 同一個位置（16/32/48px 的 ico）
  images/site/favicon-32.png           32 x 32
  images/site/apple-touch-icon.png     180 x 180（iPhone 加入主畫面）
  images/site/icon-192.png             192 x 192
  images/site/icon-512.png             512 x 512
  images/site/og-image.jpg             1200 x 630（分享縮圖）
檔名必須完全一樣，這樣程式不用改。

還要做一件事：打開 index.html，搜尋 your-site.example，把 4 個地方都換成你網站的實際網址（結尾要有 /）。
分享縮圖一定要用完整網址，所以這一步不能省。

## 進站畫面
網站分兩階段：先看到進站畫面（標題、作者資訊、Threads／Instagram），按「進入時間軸」才會看到時間線，進站畫面會像布幕一樣往上收起。上方的橫幅已經取消。
- 進站畫面的文字在 index.html 的 id="intro" 區塊，可以直接修改。
- 背景使用 timeline.json 的 site.banner_image（目前是 images/banner.webp），照片上會自動蓋一層暗色遮罩；沒有照片就是純黑底。
- 如果網址後面帶有 #（例如分享某個時期的連結），會直接略過進站畫面。
- 作者與 Threads／Instagram 連結，頁尾也有一份。
