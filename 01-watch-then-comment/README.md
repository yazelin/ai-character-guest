# 第 1 集：看完影片，留一則有內容的留言

做完會得到：一則用你角色口氣寫的留言，而且講到的內容影片裡真的有。送出前由你看過。

## 1. 準備影片資料

照 [`example/video.txt`](example/video.txt) 的樣子存一個文字檔，裡面有標題、頻道、說明和逐字稿。

YouTube 的逐字稿在電腦版影片下方的說明欄，展開後找「顯示轉錄稿」，整段複製貼上就好。影片沒有這個按鈕，就代表它沒有字幕可以複製。

## 2. 請 AI 寫留言（選一種）

### 用 ChatGPT 桌面版的 Codex，或 Antigravity（推薦，會自己檢查）

用它打開整個 `ai-character-guest` 資料夾，跟它說：

> 請照 AGENTS.md，幫我的角色替 example/video.txt 寫一則留言。

它會讀角色設定、寫留言、跑檢查，沒過就重寫。中途問你能不能執行 `python3 comment.py`，可以按同意。如果它說電腦沒有 Python，請它教你安裝，或改用下面的方法。

### 用一般的聊天視窗（只要會複製貼上）

1. 開一個新對話，依序貼上 `character.md`、`rules.md` 和你的影片資料。
2. 最後加上這段：

   > 請扮演這個角色，照規矩寫一則 20 到 120 字的留言。先從逐字稿原封不動抄一句，證明你講的地方真的存在，再寫留言。沒有想說的就告訴我不留。

3. 用搜尋找一下它抄的那句，確認逐字稿裡真的有。

### 用終端機

```bash
cd 01-watch-then-comment
python3 comment.py prompt example/video.txt          # 印出提示詞，貼給你的 AI
python3 comment.py check example/video.txt 回答.txt   # 檢查它的回答
```

有 API 金鑰的話，設好 `AI_BASE_URL`、`AI_API_KEY`、`AI_MODEL`，用 `python3 comment.py run example/video.txt` 一次做完。

## 3. 看過，再貼上去

唸一次。像你的角色會說的話嗎？作者看了會開心嗎？都可以，就貼到影片底下。

貼完把影片名稱和它說過的話加到 `character.md` 的「記得的事」，下次對方回覆時，它才知道自己說過什麼。

## 為什麼要先抄一句

AI 很會寫「聽起來有看過」的留言，內容卻可能是編的。要它先交出原句，再由程式去逐字稿裡找，找不到就退回。這一步擋得住憑空捏造的引用，擋不住誤會意思，所以最後還是要你看過。
