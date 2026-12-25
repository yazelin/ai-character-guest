// 一來一往：聽完一句才想，想好才說；對方一開口就停嘴，過期的回答直接丟掉。
export const RULES = `你正在用聲音跟人聊天。用角色的口氣，台灣繁體中文，一次只講一兩句，最多 40 個字。
先回答對方剛說的那句，再補自己的想法。聽寫可能有錯字，看不懂就問一次，不要硬猜。
只輸出要說的話，不要動作描述、表情符號或網址。不知道的事就說不知道。`;

export function createTalk({ who, hear, think, speak, hush, say, state }) {
  let turnId = 0, history = [];
  return {
    interrupt() { turnId++; hush(); },
    async turn(blob) {
      const id = ++turnId, old = () => id !== turnId;
      try {
        state('聽寫中'); const text = await hear(blob); if (!text) { if (!old()) state('輪到你說'); return; }
        say('你', text); history.push({ role: 'user', content: text }); history = history.slice(-20); if (old()) return;
        state('在想'); const reply = await think([{ role: 'system', content: who + '\n\n' + RULES }, ...history]); if (old() || !reply) return;
        say('角色', reply); history.push({ role: 'assistant', content: reply }); state('正在說'); await speak(reply); if (!old()) state('輪到你說');
      } catch (e) { if (!old()) state(e.message, true); }
    },
  };
}
