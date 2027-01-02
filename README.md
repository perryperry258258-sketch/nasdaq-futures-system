# nasdaq-futures-system

NQ Signal：納斯達克期貨訊號 App。

## H1a 紙上交易（只模擬，不下單）

H1a 是伺服器端前瞻紙上測試，規則對齊研究引擎：

- NQ 5 分 K；開盤區間 09:30–09:45 ET
- 日線 EMA20 順勢：前一日收盤在 EMA20 之上只做多，之下只做空
- 5 分 K 收盤突破區間後，下一根開盤進場；停損在區間對側；未停損則以 15:55 ET 那根收盤平倉
- 每日最多 1 筆；略過週末與 2021–2027 美股全天休市
- 紙上帳戶：起始 $5,000、1 口 MNQ（$2/點）、手續費 $0.85/邊、市價/停損滑價 1 tick；同時記錄 NQ 等效損益

排程由 GitHub Actions 在交易日執行，日誌寫在 `paper-h1a-journal` 分支的 `data/paper-h1a/state.json` 與 `journal.json`。管理頁：`/admin`。

### 需要的環境變數

- Vercel：`ADMIN_PASSWORD`（管理頁登入密碼）
- GitHub Actions 使用內建 `GITHUB_TOKEN`（workflow 已設 `contents: write`），不必另加 PAT
- 讀取公開日誌分支不必在 Vercel 放 `GITHUB_TOKEN`；若要提高 GitHub API 額度可以加

本系統僅供決策參考，不構成投資建議，不保證獲利。
