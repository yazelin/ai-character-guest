# 第 7 集：用 Google Meet、VDO.Ninja 通話

做完會得到：把通話網址給角色，它自己進去，用聲音聊天。對方看到的鏡頭，就是會動嘴的角色圖。不用裝虛擬音效卡，也不用設定麥克風。

先做好第 6 集的 `npm install` 和 `node call/voice.mjs setup`，還要有第 4 集的 `groq-key.txt`。

## Google Meet

1. 執行 `node chrome.mjs login`，登入**角色自己的** Google 帳號，再把那個視窗整個關掉。登入過就跳過。
2. 你開好會議，把網址給它：

```
node 07-web-call/call.mjs https://meet.google.com/xxx-xxxx-xxx
```

3. 會議裡跳出有人要加入，按「允許」。

它進去會先說自己是 AI、會把聲音轉成文字。會議結束它就離開，要它先走就按 Ctrl+C。

沒登入帳號時，Meet 的訪客入口只給真人用，所以角色一定要登入。

## VDO.Ninja

VDO.Ninja 是免費的網頁通話，很多 VTuber 連動時用它把畫面送進 OBS。不用註冊。

```
node 07-web-call/call.mjs vdo
```

它會印出兩個網址：

- **給對方加入的網址**：傳給對方，他打開就能跟角色說話。
- **角色畫面的網址**：貼進 OBS 的「瀏覽器」來源。背景是綠色，加上「色度鍵」濾鏡就會去背。

對方已經有房間，就請他給你來賓網址，直接 `node 07-web-call/call.mjs "<網址>"`。

## 先知道

- 預設用 Codex 想。想回得更快，最後加 `--groq`，差別看[第 6 集的比較](../06-discord-voice/README.md#用-codex-想還是用-groq-想)。
- 網頁通話分不出是誰在說話，它只知道「有人」說了什麼。人多時請大家先叫它的名字。要分得出人，用第 6 集的 Discord。
- 你和角色用同一台電腦時，你自己從平常的瀏覽器進會議，戴上耳機。角色的 Chrome 不會出聲。
- Meet 改版時按鈕的字可能會變。它停在門口，就請你的 AI 助手看 `call.mjs` 裡的 `look`。
