# AI Nexus

校內 AI 工作平台：私人對話、知識庫、專案、成果文件與分享，模型可同時路由到 Google AI 與地端 Ollama。後端是 ASP.NET Core 10 模組化單體（Minimal API、vertical slice、EF Core／SQL Server），前端是 Angular 22，部署在單一 IIS 網站，以 AD 登入。

## 快速啟動

需要 Node 26.5.0、npm 11.6.1、.NET SDK 10.0.401、PowerShell 7.4 以上。在專案根目錄執行：

```powershell
./scripts/Restore.ps1
./scripts/Configure-Local.ps1      # 建立 .local 設定，遮蔽輸入 SQL／AD 密碼與 Google key
dotnet dev-certs https --trust     # 開發機首次
./scripts/Start-Local.ps1          # 一個程序同時提供前端與 API
```

開啟 https://localhost:5080/ 。熱更新用 `./scripts/Start-Dev.ps1`（Angular 4200＋API 5080）；送 PR 前跑 `./scripts/Verify.ps1`。不確定該跑哪支腳本時用 `./scripts/Show-Scripts.ps1`：依分類列出用途，填參數後執行。每支腳本的參數也可以用 `Get-Help ./scripts/<名稱>.ps1 -Detailed` 查看。詳見 [開發與執行](docs/development/development.md)。

## 資料夾地圖

| 項目 | 用途 |
| --- | --- |
| `backend/` | 後端方案 `AiNexus.slnx`：`src/` 有主機 `AiNexus.Host`、業務模組 `AiNexus.Features`、資料表對應 `AiNexus.Data`、共用基礎 `AiNexus.Platform`，`tests/` 有單元、整合與架構測試；NuGet 版本集中在 `Directory.Packages.props` |
| `frontend/` | Angular 前端，唯一的 npm 根目錄（Node 版本寫在 `package.json` 的 `engines`）；`src/app` 分為 `core`、`shared`、`features`，`e2e/` 是對發布後網站執行的 Playwright 測試 |
| `database/` | 資料庫結構：`App/` 是開發庫以 `Export-Database.ps1` 匯出的物件檔（不手改），建成 dacpac；另有不進 dacpac 的 `FullText/`（全文目錄與索引）與手寫的 `Seed/`（見 [資料庫](docs/architecture/database.md)） |
| `contracts/` | 由後端產生的 API 合約 `openapi.json`（前端型別來源、合約測試比對） |
| `deploy/` | 部署素材：`sql/` 是交給外部來源 DBA 的授權 view 範本；部署步驟在 `docs/operations/` |
| `docs/` | 長期文件，依讀者分子資料夾（見下方文件地圖） |
| `scripts/` | PowerShell 入口：還原、建置、啟動、驗證、發布；共用函式在 `AiNexus/` 模組，腳本與文件檢查在 `tests/` |
| `tooling/` | 非建置必需的工具：`embeddings/` 比較 embedding 模型與實測本地 Ollama |
| `.github/` | 手動觸發的 CI，以及每月一次、依生態系合併成一個 PR 的 Dependabot |
| `.config/dotnet-tools.json` | 固定 SqlPackage 版本（`dotnet tool restore`） |
| `global.json` | 固定 .NET SDK 版本與測試執行器 |
| `.editorconfig`、`.gitattributes`、`.gitignore` | 縮排與分析器規則、換行正規化、不進 Git 的檔案 |
| `CLAUDE.md` | 給 AI 程式助手的規則、指令與「改什麼讀哪份」索引 |
| `.local/`、`artifacts/` | 本機產生、不進 Git：本機設定與秘密、建置與測試輸出，見 [本機產生的資料夾](docs/development/local-folders.md) |

## 文件地圖

| 資料夾 | 讀者與內容 |
| --- | --- |
| [`docs/architecture/`](docs/architecture/architecture.md) | 改後端的人：架構總覽、模組邊界、撰寫慣例、資料庫、授權、安全、錯誤與日誌、生成與背景任務、SSE |
| [`docs/development/`](docs/development/development.md) | 開發者：啟動與驗證、設定與秘密、測試、本機資料夾、fork 新產品 |
| [`docs/operations/`](docs/operations/iis-deployment.md) | 維運：IIS 部署、設定、驗收、更新、備份還原、診斷日誌 |
| `docs/features/` | 使用者與管理員：各功能的操作與規則（見下方功能表） |
| `docs/decisions/` | 長期有效的架構決定與原因（ADR），例如 [單一 IIS 與程序內鎖](docs/decisions/0001-single-iis-in-process-locks.md)、[vertical slice 與單一 Features 專案](docs/decisions/0002-vertical-slice-single-features-project.md) |
| `docs/research/` | 研究與評估：[向量架構](docs/research/vector-architecture.md)、[embedding 比較](docs/research/embedding-models.md)、[本地 AI](docs/research/local-ai.md)、[檢索驗收](docs/research/retrieval-testing.md) |
| `docs/frontend/` | 前端：[共用邊界與讀寫](docs/frontend/frontend-boundaries.md)、[介面模式](docs/frontend/ui-patterns.md)、[設計系統](docs/frontend/design-system.md)、[形狀](docs/frontend/shapes.md)、[線條](docs/frontend/lines.md)、[並排對齊](docs/frontend/alignment.md)、[聊天渲染](docs/frontend/chat-rendering.md) |

## 功能

| 工作區 | 能力 | 文件 |
| --- | --- | --- |
| 總覽 | 各功能區塊卡片、三種風格（含 3D）、可拖曳自訂版面、日期篩選、每次／全對話／使用者費用、價格版本與 CSV | [總覽](docs/features/dashboard.md)、[費用](docs/features/billing.md)、[名詞與統計](docs/features/terminology.md) |
| 對話 | 文件／圖片分析、分支、停止與斷線恢復、範本、搜尋、收藏／封存／標籤、草稿、文字備份、快捷指令 | [對話](docs/features/chat.md)、[文件與圖片](docs/features/attachments.md) |
| 個人設定 | 當頁設定視窗、主題、閱讀與密度、通知、草稿、用量、快捷鍵 | [個人設定](docs/features/settings.md) |
| 帳號安全 | 通知信箱與 AD 同步、步升驗證、自助設定本地登入 | [帳號安全](docs/features/account-security.md) |
| 工作階段鎖定 | 閒置或太久沒驗證時鎖定、輸入密碼回到原畫面、12 小時後重新登入 | [工作階段鎖定](docs/features/session-lock.md) |
| 檔案庫 | 對話／知識／專案原檔、搜尋篩選、重用、容量 | [檔案庫](docs/features/files.md)、[附件保存](docs/features/attachment-storage.md) |
| 知識庫 | ACL、OCR 與索引、SQL 向量檢索、引用與原文核對、背景任務 | [知識庫](docs/features/knowledge.md) |
| 專案 | 共用指示、文件、範本與成果，提問仍屬個人 | [專案](docs/features/projects.md) |
| 成果文件 | 共用編輯、不可變版本、段落工具、Word／PDF | [成果](docs/features/artifacts.md) |
| 分享 | 具名收件人、版本快照、附件授權、到期與撤銷 | [分享](docs/features/sharing.md) |
| 品質評測 | 私人回饋、固定題庫、模型與指令比較、人工評分 | [品質](docs/features/quality.md) |
| 程式庫 | 用個人 Gitea 權限閱讀程式碼、提交、議題與 PR；帶入對話、資料夾匯入知識庫、AI 檢閱並可貼回 PR | [Gitea](docs/features/gitea.md)、[程式碼 review](docs/features/code-review.md) |
| 儲存庫權限 | Gitea 儲存庫逐人授權：申請走簽核、負責人直接授予、到期與同步、未登記協作者 | [儲存庫權限](docs/features/repository-access.md) |
| 連網搜尋 | 手動開啟、SearXNG／Brave、來源與時間、配額 | [網路搜尋](docs/features/web-search.md) |
| 通知 | 共用通知中心、未讀、進度與分享事件、瀏覽器通知 | [通知](docs/features/notifications.md) |
| 存取管理 | 帳號（含從 AD 匯入與更新）、角色／群組／功能、模型政策與配額、測試身分、個人用量與唯讀對話 | [存取管理](docs/features/administration.md)、[從 AD 匯入](docs/features/directory-import.md)、[模型政策](docs/features/model-policy.md)、[測試身分](docs/features/test-identity.md) |
| 外部系統驗證 | 其他系統以金鑰呼叫 AD 帳密驗證；金鑰只顯示一次、重新產生即輪替、最近使用 | [外部系統](docs/features/api-clients.md) |
| 組織 | 部門樹、人員所屬與主管（可從公文系統匯入）；資料範圍的依據，不授予功能 | [組織](docs/features/organization.md) |
| 出勤打卡 | 卡號持有期間、接手、待指派卡號、在出勤紀錄隱藏、刷卡匯入、假日設定、出勤紀錄、舊資料轉移 | [出勤打卡](docs/features/attendance.md) |
| Google 日曆同步 | 假單與出差單同步到 Google 共用日曆、退避重試、安全閥、狀態與執行紀錄 | [日曆同步](docs/features/calendar-sync.md) |
| 簽核 | 待我審核、我的申請、核准退回與代審；各種申請的流程與條件設定 | [簽核](docs/features/flow.md) |
| 平台營運 | 全平台用量、知識檢索索引、模型與工具價格；與存取管理分開授權 | [平台營運](docs/features/operations.md)、[費用](docs/features/billing.md) |
| 活動稽核 | 每個請求的登入、查閱、異動與拒絕紀錄、前後差異、與日誌互查 | [活動稽核](docs/features/activity-audit.md) |
| 功能使用量 | 依稽核統計各功能的使用人數、次數與失敗 | [功能使用量](docs/features/feature-usage.md) |
| 系統日誌 | 查證代碼、錯誤與耗時、關聯流程；查詢／詳情／匯出分別授權 | [系統日誌](docs/features/system-logs.md) |
| 背景作業 | 排程任務的倒數、執行中進度與最近幾輪結果，手動執行／停止／暫停；全部使用者的佇列工作 | [背景作業](docs/features/scheduling.md) |
| 即時監控 | 在線人員與工作階段、API／SQL／HTTP 負載、操作時間軸 | [監控](docs/features/monitoring.md) |
| 版本 | 使用者選單的版本與本版更新、新版提示、版本對照、正式機結構異動與並排差異、部署歷史 | [版本與結構異動](docs/features/releases.md) |
| 郵件 | 系統信 outbox、SMTP／Google relay、重試與暫停、寄送紀錄、重寄與測試信 | [郵件寄送](docs/features/mail.md) |
| 介面元件 | 管理員檢視實際元件、主題、鍵盤與動畫 | [設計系統](docs/frontend/design-system.md) |

各功能的新增、刪除、保存與權限對照見 [資源操作](docs/features/feature-lifecycle.md)。
