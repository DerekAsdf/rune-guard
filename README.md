# Rune Guard 符文守衛

用手指在畫面上畫符文、戳破氣球，別讓還掛著氣球的敵人落地。純 HTML + Canvas + JavaScript，沒有外部素材，可加入 iPhone 主畫面當 PWA。

**Play:** https://derekasdf.github.io/rune-guard/

## 玩法
- 敵人掛在氣球下降落，畫出氣球上的符文就能戳破所有同符文的氣球（一次擊殺多名有連殺加分）。
- 主畫面可調五種敵人的速度（0.1–5.0，落地秒數 = 5 ÷ 速度）。
- 下方四個按鈕用金幣買法術，買了之後畫出按鈕上的符文施放：緩速（螺旋）、閃電、火焰（愛心）、反向（Ω）。
- 每 45 秒右側飛來寶箱，打 6 次掉落得 20 金幣；累計擊殺 100 名士兵後國王登場。

## 檔案
- `js/runes.js` — 17 個符文的形狀與 $P 點雲辨識（不做旋轉校正、不分筆順方向）。
- `js/game.js` — 遊戲邏輯、繪圖、輸入；數值集中在檔案開頭的 `CFG`。
- `sw.js`、`manifest.webmanifest` — PWA 離線快取。

本機執行：`python -m http.server -d .` 後開 http://localhost:8000
