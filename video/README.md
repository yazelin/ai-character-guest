# 教學影片怎麼做的

旁白是格莉奇。聲音來源：王免（AI 合成）。旁白稿在 `ep/<集>.json`，畫面在 `ep/<集>.html`。

    node voice.mjs 2          配音，再用聽寫逐句比對
    node shots.mjs            拍第 3、4 集的網頁示意圖
    node still.mjs 2 <資料夾>  先看每一格的版面
    node render.mjs <輸出.mp4> 2

這些程式用到作者電腦上的語音服務和角色模型，別人的電腦不能直接跑，留著當參考。
