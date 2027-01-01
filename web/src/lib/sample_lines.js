import { i18nState } from "./i18n";

/** What the voices say in the Samples window, in each language it offers:
 *  [code, name, the same three lines]. */
export const SAMPLE_LANGUAGES = [
    ["en", "English", [
        "Oh my gosh, you're back! I was just thinking about you. So, how was your day? Tell me everything!",
        "Hmm, okay. Come here, sit down for a second. You sound tired. Do you want to talk about it?",
        "Right, here's the plan. We get in, we grab the treasure, and we leave before the dragon wakes up.",
    ]],
    ["ja", "日本語", [
        "わあ、おかえり！ちょうどあなたのことを考えてたんだ。ねえ、今日はどうだった？全部聞かせて！",
        "うーん、そっか。こっちに来て、ちょっと座って。疲れてるみたいだね。話してみる？",
        "よし、作戦はこう。中に入って、宝を取って、ドラゴンが起きる前に逃げる。",
    ]],
    ["fr", "Français", [
        "Oh, te revoilà ! Je pensais justement à toi. Alors, c'était comment ta journée ? Raconte-moi tout !",
        "Hmm, d'accord. Viens là, assieds-toi une seconde. Tu as la voix fatiguée. Tu veux en parler ?",
        "Bon, voilà le plan. On entre, on prend le trésor, et on repart avant que le dragon se réveille.",
    ]],
    ["de", "Deutsch", [
        "Oh, du bist wieder da! Ich hab gerade an dich gedacht. Und, wie war dein Tag? Erzähl mir alles!",
        "Hm, okay. Komm her, setz dich kurz hin. Du klingst müde. Willst du darüber reden?",
        "Also, hier ist der Plan. Wir gehen rein, schnappen uns den Schatz und verschwinden, bevor der Drache aufwacht.",
    ]],
    ["es", "Español", [
        "¡Anda, has vuelto! Justo estaba pensando en ti. Bueno, ¿qué tal tu día? ¡Cuéntamelo todo!",
        "Mmm, vale. Ven aquí, siéntate un momento. Te noto la voz cansada. ¿Quieres hablar de ello?",
        "Bien, este es el plan. Entramos, cogemos el tesoro y nos vamos antes de que despierte el dragón.",
    ]],
    ["it", "Italiano", [
        "Oh, eccoti qui! Stavo proprio pensando a te. Allora, com'è andata la giornata? Raccontami tutto!",
        "Mmm, va bene. Vieni qui, siediti un attimo. Hai la voce stanca. Ti va di parlarne?",
        "Bene, ecco il piano. Entriamo, prendiamo il tesoro e ce ne andiamo prima che il drago si svegli.",
    ]],
    ["pt", "Português", [
        "Nossa, você voltou! Eu estava pensando em você agora mesmo. E aí, como foi o seu dia? Me conta tudo!",
        "Hum, tudo bem. Vem cá, senta um pouquinho. Sua voz parece cansada. Quer falar sobre isso?",
        "Certo, o plano é este. A gente entra, pega o tesouro e sai antes que o dragão acorde.",
    ]],
    ["ko", "한국어", [
        "와, 왔구나! 마침 네 생각 하고 있었어. 그래서, 오늘 하루 어땠어? 전부 얘기해 줘!",
        "음, 그래. 이리 와서 잠깐 앉아 봐. 목소리가 피곤해 보이네. 얘기해 볼래?",
        "자, 계획은 이래. 들어가서, 보물을 챙기고, 용이 깨기 전에 나오는 거야.",
    ]],
    ["zh", "中文", [
        "哇，你回来啦！我刚刚还在想你呢。今天过得怎么样？全都告诉我吧！",
        "嗯，好吧。过来，先坐一会儿。你听起来很累。想聊聊吗？",
        "好，计划是这样的。我们进去，拿走宝藏，在龙醒来之前离开。",
    ]],
];

/** `text`, a test line in the app's language - or, for a voice model that
 *  doesn't speak it, a sample line in a language it does. `voices`: the
 *  engine's list (TtsEngine.voices). */
export function testLine(voices, text) {
    const spoken = voices?.[0]?.[2]?.languages;
    if (!spoken || spoken.includes(i18nState.locale)) return text;
    return SAMPLE_LANGUAGES.find(([code]) => spoken.includes(code))?.[2][0] || text;
}
