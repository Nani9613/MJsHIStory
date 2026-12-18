# 麥可傑克森HIStory｜繁體中文生涯時間軸
英文名稱：Michael Jackson: the HIStory Timeline

## 檔案用途
- index.html：網站首頁（版面骨架、標題與作者文字）
- css/style.css：外觀（顏色、字體、排版、各種動畫）
- js/app.js：程式（讀取 JSON、產生時間軸、搜尋、篩選、進站動畫、進度條）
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
  "source": "來源名稱",
  "source_url": "https://...",
  "image": "images/1984-grammys.webp"
}
- 必填欄位只有 date、title_zh、category。
- era（所屬時期）可以不寫：網站會依 date 自動歸到對應的時期（見下方「時期的日期定義」）。要強制歸到某個時期才寫 era，例如逝世後的紀念事件要歸在最後一個時期。
- title（英文名稱）、source、source_url、image 都是選填，不需要的可以整行刪掉（記得保持前一行結尾的逗號正確）。
- 網站預設只顯示日期與中文名稱，滑鼠移上去（手機點一下）才顯示英文名稱、圖片與來源。
- date 只知道年份就寫 "1984"，只知道月份寫 "1984-02"，不要編造日期。
- category 必須是檔案上方 categories 的名稱之一；若有寫 era，必須是 eras 的 id 之一。
- 順序不用管，網站會自動依日期排序。
- 每筆事件之間用逗號分隔，最後一筆後面不能有逗號。

## 時期（eras）的日期定義
每個時期用 start（開始日）與 end（結束日）定義精確的日期範圍，兩個日期都包含在內：
{ "id": "jackson5", "name": "The Jackson 5", "name_zh": "傑克森五兄弟", "icon": "group",
  "start": "1964", "end": "1975-06-30" },
{ "id": "legacy", "name": "Legacy", "name_zh": "身後", "icon": "heart",
  "start": "2009-06-26" }
- 格式與事件的 date 相同："1979"、"1979-08"、"1979-08-10"。
- start 只寫年份 = 該年 1/1；只寫年月 = 該月 1 日。
- end 只寫年份 = 該年 12/31；只寫年月 = 該月最後一天。
- 最後一個時期（持續到現在）不寫 end，或寫 "present"。
- 時期之間日期要連續、不重疊：下一個時期的 start 接在上一個 end 的隔天。
- 畫面只顯示年份，由程式自動產生（例如「1964–1975」、「2009–今」）。有 start 的時期不再使用舊的 "years" 文字欄位，可以刪掉。
- eras 在 JSON 裡的順序不用管，網站會依 start 自動由早到晚排好。
- 只寫年份或年月的事件，歸屬時以該年／該月的第一天計算；剛好落在時期邊界的事件，建議寫完整日期。
- 資料有問題時，瀏覽器主控台（F12）會顯示警告：時期日期重疊、start 晚於 end、事件不在指定時期的範圍內、事件找不到對應時期、era 的 id 不存在。改完資料請打開看一下。
- 沒有 start 的時期仍可使用（照舊顯示 "years" 文字，也不做自動歸屬），所以可以一個一個慢慢改。

## 網站標題與英文名稱
- 瀏覽器分頁標題與分享標題：麥可傑克森HIStory｜繁體中文生涯時間軸
  在 index.html 搜尋「繁體中文生涯時間軸」：<title>、og:title、twitter:title、og:image:alt。
- 英文名稱 Michael Jackson: the HIStory Timeline：
  顯示在首頁的英文副標題（class="mast-en"）與網頁說明（description）。js/app.js 裡預載字體用的同一句英文也要一起改（搜尋 the HIStory Timeline）。
- 首頁大標題是「麥可傑克森」（中文）加上 HIStory（英文大字），副標題是「繁體中文生涯時間軸」。
- 修改首頁標題或副標題時，js/app.js 裡預載字體的文字也要同步（搜尋 startParticleText），否則粒子取樣的字型可能還沒載入。

## 加圖片
1. 圖片先壓縮（建議 WebP、寬度約 1000px，可用 squoosh.app）。
2. 放進 images/ 資料夾，檔名用英文與數字，例如 1984-grammys.webp。
3. 在該事件加上 "image": "images/1984-grammys.webp"。
也可以直接填外部圖片網址（要是圖片本身的網址）。

## 字體與作者署名
- 字體（Noto Sans TC、Noto Serif TC、Bodoni Moda、Oswald）由 Google Fonts 載入，需要網路；沒網路時會自動改用系統字體。
- 作者共兩位：
  - 哪尼 Christina　@mjj.58_christina
  - 麥可傑克森 臺灣粉絲團　@mjjtaiwan
- 署名在 index.html 內，搜尋「哪尼 Christina」與「臺灣粉絲團」即可修改（首頁與頁尾各一處，另外 meta 的 author、description 也有）。

## 網站設定（最後更新日期）
在 data/timeline.json 最上方的 "site" 區塊：
- "updated"：最後更新日期（顯示在網頁最底部），格式 "2026-12-13"。每次更新事件後，記得自己改這一行。
- "update_note"：這次更新了什麼（選填，不要就整行刪掉）。
- "banner_image"：現在不是首頁背景了（首頁背景是虛空星空），它會成為首頁飛過的照片之一。先把照片放進 images/ 資料夾，再填 "images/banner.webp"。留空就不會出現。
- "banner_position"：舊版頁首照片的對齊設定，目前沒有作用，可以保留或刪除。

## 標籤（例如「台灣」）
- 標籤和分類是兩回事：每個事件只有一個分類，但可以同時有 0 個、1 個或多個標籤。
- 標籤定義在 timeline.json 的 "tags" 區塊（目前有 "taiwan"）。
- 要讓事件顯示「台灣」標籤，在該事件加上這一行（注意前一行結尾要有逗號）：
  "tags": ["taiwan"],
- 要新增別的標籤，在 "tags" 區塊複製一行，換新的英文代號與中文名稱、顏色，事件裡再用新代號即可。
- 篩選時，分類可複選（符合其中之一即可）；標籤與分類同時選取時，只顯示「兩邊都符合」的事件。

## 時間軸的年份
網站會自動在「年份改變」時，於時間軸上標出年份，年份在時間線的左邊；事件左側只顯示月日。只填年份的事件會顯示「日期未詳」。

## 時間軸進度條（金色滑塊）
時間軸旁有一條金色滑塊，拖曳可以快速移動整條時間軸。
- 拖曳或捲動時，滑塊左邊會浮出大年份，顯示滑塊對到的那一年。
- 滑塊只會待在時間軸線的範圍內，不會超出線的起點與終點。
- 時間軸太短（可捲動距離不足）時不會出現。
- 已針對 iPad／觸控裝置最佳化：拖曳時只用快取的位置計算，不會逐次重新量版面。

## 深色模式
網站右下角有「深色模式／淺色模式」按鈕，可隨時切換，並會記住選擇。預設是淺色。
- 切換時有日夜轉換動畫：新主題從按鈕位置以圓形向外擴散。不支援的瀏覽器改成顏色漸變；系統設定「減少動態效果」時會直接切換。
- 分類或標籤在深色模式下想用不同顏色，可以在 timeline.json 加上 "color_dark"（例如 award 與 taiwan 已經設定）。

## 左側選單與手機選單
- 「時期」「分類」「標籤」的標題都可以點一下垂直收合／展開，網站會記住你的選擇。
- 手機版：上方的「選擇時期」與「搜尋／篩選」下拉選單是半透明毛玻璃圓角卡片，有展開／收起動畫（項目依序淡入）。
- 想調整質感：css/style.css 的 :root 裡 --glass（背景透明度）、--glass-line（邊框）、--glass-sep（分隔線）；模糊程度在 backdrop-filter 的 blur(...)。

## 事件的選填欄位（全部都可以不填）
{
  "date": "1993-09-04",
  "title": "English title",
  "title_zh": "中文名稱",
  "category": "tour",
  "tags": ["taiwan"],
  "summary": "簡介文字，會顯示在英文名稱與圖片下面。可以用 \n 換行。",
  "youtube": "https://www.youtube.com/watch?v=影片ID",
  "image": "images/檔名.webp",
  "source": "來源名稱", "source_url": "https://..."
}
（需要時再加 "era": "dangerous" 強制指定時期。）
- summary：簡介。
- youtube：貼 YouTube 網址或 11 碼影片 ID 都可以。先顯示縮圖，點了才載入影片。
- image：點圖片可以放大。

## 每年的代表照片
1. 照片放進 images/years/ 資料夾，例如 1983.png。
2. 在 timeline.json 的 "year_images" 填上：
   "year_images": { "1983": "images/years/1983.png", "1984": "images/years/1984.png" },
3. 寬螢幕：照片會出現在該年時間線的右邊，跟著那一年一起捲動，進場動畫和時間軸一樣，點一下可以放大。窄螢幕與手機：照片放在年份旁邊。
沒有填的年份就不會有照片。全部都沒填，這個功能就不會出現。
這些照片也會出現在首頁的飛行畫面中。

## 頁首的 Threads 與 Instagram 連結
在 index.html 搜尋 threads.com，把網址換成你的就可以（首頁與頁尾各一處）。

## 時期的小圖示
在 timeline.json 的每個時期加上 "icon"：
- 內建圖示名稱：mic（麥克風）、group（團體）、bowtie（領結）、glove（手套）、fedora（紳士帽）、mask（面具）、book（書）、shield（盾牌）、hourglass（沙漏）、heart（愛心）、blood（血滴，用於 Blood on the Dance Floor 時期）
- 也可以填自己的圖片路徑，例如 "images/icons/thriller.svg"（圖片是原色，不會跟著深淺色主題變色；建議正方形、透明背景）
- 或直接填 emoji，例如 "🧤"
- 要新增內建圖示：在 js/app.js 的 ICONS 加一行，例如 star: '<path d="..."/>'。圖示畫在 24×24 的畫布上，只放 path／circle／rect 線條，不要寫 fill 或 stroke。名稱就是 JSON 裡 icon 要填的字。
圖示會顯示在左邊選單，以及時間軸上時期名稱的旁邊。
注意：era 的 id 和 icon 是兩個不同的欄位，即使名稱相同（例如都叫 blood）也互不影響。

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

還要做一件事：打開 index.html，搜尋 your-site.example，把所有地方都換成你網站的實際網址（結尾要有 /）。
分享縮圖一定要用完整網址，所以這一步不能省。

## 進站畫面（首頁）
網站分兩階段：先看到進站畫面，點一下畫面任何地方（或按 Enter）才進入時間軸。
- 畫面是在虛空中向前飛行：星點與照片從遠方飛向鏡頭，飛過後回到遠方，照片會循環。照片來源是 timeline.json 的 site.banner_image、year_images 與所有事件的 image（隨機輪流）。
- 標題「麥可傑克森HIStory」與副標題由粒子組成，游標靠近會把粒子推開（手機版副標題是一般文字）。手機會用陀螺儀（傾斜手機）取代游標；iOS 需要按一下「開啟傾斜控制」授權。
- 進入時：星空加速、標題粒子往四周噴開、淡出進站畫面，同時時間軸淡入。資料還沒讀完時會繼續飛到讀完為止（最多等 8 秒）。
- 返回首頁：時間軸最上方有「← 返回首頁」按鈕。進站畫面會先帶著閃光淡入，星空從高速減速，標題粒子重新聚合；之後可再次進入。
- 進站畫面的文字在 index.html 的 id="intro" 區塊，可以直接修改。
- 如果網址後面帶有 #（例如分享某個時期的連結），會直接略過進站畫面。
- 作者與 Threads／Instagram 連結，頁尾也有一份。
- 系統設定「減少動態效果」的使用者：不播星空、粒子與進出動畫，標題顯示為一般文字，直接切換。
- 效能：開頭幾秒如果偵測到裝置太慢，會自動降低畫質（解析度降為 1 倍、星點與照片減半）。想調整數量，在 js/app.js 的 warpStart 裡改 nStars（星點）、nCards（照片）；照片透明度在 warpFrame 裡。
