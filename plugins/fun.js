const { cmd } = require("../command");
const axios = require("axios");

const jokes = [
  "Why don't scientists trust atoms? Because they make up everything!",
  "I told my computer I needed a break. Now it won't stop sending me KitKat ads.",
  "Why do programmers prefer dark mode? Because light attracts bugs!",
  "There are 10 types of people: those who understand binary and those who don't.",
  "Why did the developer go broke? Because he used up all his cache.",
  "😂 ගුරුවරයා: ඇයි පරක්කු?\nළමයා: සර් හීනෙන් ඉස්කෝලේ ආවා. නැගිටිනකොට පරක්කුයි!",
  "🤣 අම්මා: පාඩම් කළාද?\nපුතා: ඔව් අම්මේ, පොත දිහා පැය දෙකක් බලාගෙන හිටියා!",
  "😂 යාළුවා: උඹට කෙල්ලෙක් ඉන්නවද?\nමම: ඔව්, හීනෙන් නම් හතරක් ඉන්නවා!",
  "🤣 දොස්තර: ඔයාට මතකය අඩුද?\nමම: කාටද?",
  "😂 අම්මා: කාමරේ අස් කළාද?\nපුතා: ඔව්, දොර වහලා!",
  "🤣 ගුරුවරයා: ලෝකයේ වේගවත්ම දේ මොකක්ද?\nළමයා: අම්මාගේ කනට යන ඕපාදූප!",
  "😂 මම ජිම් යන්න හිතුවා. ඒත් ජිම් එක මට එන්න කිව්වේ නෑ!",
  "🤣 WiFi නැති ගෙදරක ජීවත් වෙන එක හරියට ගල් යුගයේ ඉන්නවා වගේ!",
  "😂 මගේ බැංකු ගිණුමත් මගේ හිත වගේම හිස්!",
  "🤣 අම්මා: ෆෝන් එක පැත්තකින් තියන්න.\nමම: අම්මේ, ෆෝන් එකටත් දුක හිතෙයි!",
  "😂 මදුරුවෙක් මට කිව්වා ලේ දෙන්න කියලා. මම කිව්වා සල්ලි නැතුව බෑ කියලා!",
  "🤣 මගේ ආදර කතාව පටන් ගන්නත් කලින් අවසන් වුණා!",
  "😂 කන්න ආසයි, උයන්න කම්මැලියි. ඒක තමයි මගේ ජීවිතේ!",
  "🤣 අම්මා: උදේම නැගිටින්න.\nමම: අම්මේ, හෙට ඉඳන් අලුත් ජීවිතයක්!",
  "😂 මගේ ෆෝන් එකට බැටරි නැහැ. මගේ ජීවිතේටත් එහෙමයි!",
  "🤣 යාළුවා: උඹ සතුටින්ද?\nමම: ණය නැති දවසට!",
  "😂 මම කම්මැලි නෑ. මම ශක්තිය ඉතිරි කරනවා!",
  "🤣 කෙල්ල: මට තරු ගෙනත් දෙන්න.\nකොල්ලා: Google එකෙන් බලලා දෙන්නම්!",
  "😂 මගේ හීන ලොකුයි. ඒත් නිදාගන්න වෙලාව ඊටත් වඩා ලොකුයි!",
  "🤣 බල්ලා මට බුරනවා. මමත් ඌට හිනා වෙනවා!",
  "😂 විභාගෙට ලියන්න ගියාම පෑනටත් මාව විශ්වාස නෑ!",
  "🤣 මගේ ආදරේ WiFi වගේ. Signal තියෙනවා, Connection නෑ!",
  "😂 අම්මාගේ කේන්තියට Google Maps එකටවත් පාර හොයාගන්න බෑ!",
  "🤣 මම උදේට නැගිටින්නේ නැහැ. ඇඳ තමයි මාව අතාරින්නේ නැත්තේ!",
  "😂 සල්ලි තියෙනකොට යාළුවෝ ගොඩයි. සල්ලි නැතිකොට මමත් නැහැ!",
  "🤣 මගේ ජීවිතේ Password එක මටම අමතකයි!",
  "😂 කෙල්ලෙක් මට හිනා වුණා. පස්සේ දැනගත්තේ මගේ පිටිපස්සේ කෙනෙක් හිටියා කියලා!",
  "🤣 මම Diet කරනවා. ඒත් කෑම මට ආදරෙයි!",
  "😂 අම්මා: ෆෝන් එකෙන් මොනවද කරන්නේ?\nමම: අම්මේ, ලෝකයත් එක්ක සම්බන්ධ වෙනවා!",
  "🤣 මගේ වාසනාව දැක්කම කපුටෙක්වත් හිනා වෙනවා!",
  "😂 යාළුවා: උඹේ Plan එක මොකක්ද?\nමම: මුලින් නිදාගන්නවා, පස්සේ බලමු!",
  "🤣 මගේ හිත හොඳයි. ඒත් මගේ Wallet එක නරකයි!",
  "😂 කෙල්ල: මාව අමතක කරන්න එපා.\nකොල්ලා: මගේ Memory එක Full!",
  "🤣 මම ඉගෙන ගන්නවා. පොත නම් මාව බලන්නෙත් නෑ!",
  "😂 අම්මා: ගෙදර වැඩ කරන්න.\nමම: මම මානසිකව සූදානම් වෙනවා!",
  "🤣 මගේ ආදරේට End එකක් නෑ. මොකද Start එකක්වත් නෑ!",
  "😂 බඩගින්නට බෙහෙත් තියෙනවද? මගේ බඩ හැමදාම ලෙඩින්!",
  "🤣 මම සල්ලි ඉතුරු කරනවා. ඒත් සල්ලි මගෙන් පැනලා යනවා!",
  "😂 ගුරුවරයා: නිශ්ශබ්ද වෙන්න.\nළමයා: සර් මගේ කටටත් නිවාඩුවක් දෙන්න!",
  "🤣 මගේ හිතේ ඉන්න කෙල්ල මගේ හිතෙන් එළියට එන්න කැමති නෑ!",
  "😂 මම හොඳට වැඩ කරනවා. හැබැයි හිතෙන් විතරයි!",
  "🤣 යාළුවා: උඹට මොනවද ඕනේ?\nමම: සල්ලි, සතුට, නිවාඩුව!",
  "😂 මගේ නින්දත් මට වඩා ජනප්‍රියයි!",
  "🤣 අම්මා කතා කළාම ෆෝන් එකත් Silent වෙනවා!",
  "😂 මම හෙට ඉඳන් වෙනස් වෙනවා. ඒ හෙට තාම ආවේ නෑ!",
  "🤣 මගේ Luck එක දැක්කම අවාසනාවත් බය වෙනවා!",
  "😂 කන්න දුන්නොත් මම ඕනෑම ප්‍රශ්නයකට උත්තර දෙනවා!",
  "🤣 මගේ ජීවිතේ Loading... 99% ගිහින් හිරවෙලා!",
  "😂 ආදරේ කියන්නේ ලස්සන දෙයක්. ඒත් මට තාම Demo එකවත් නෑ!",
  "🤣 මගේ Wallet එකේ හුළං විතරයි!",
  "😂 යාළුවා: උඹ කොච්චර Smart ද?\nමම: Phone එක වගේ Smart!",
  "🤣 මම කතා නොකර ඉන්නේ මට කියන්න දෙයක් නැති නිසා නෙවෙයි. අහන්න කෙනෙක් නැති නිසා!",
  "😂 මගේ බඩට කෑම ඕනේ. මගේ හිතට නිවාඩු ඕනේ!",
  "🤣 කෙල්ල: මම ලස්සනද?\nකොල්ලා: මගේ ඇස් දෙකම වැඩ කරනවා!",
  "😂 මම වැඩ පටන් ගන්න කලින්ම මහන්සි වෙනවා!",
  "🤣 අම්මාගේ එක බැල්මක් ඇති මගේ මුළු ජීවිතේම වෙනස් කරන්න!",
  "😂 මගේ හීනවලටත් Alarm එකක් දාන්න ඕනේ!",
  "🤣 සල්ලි නැති වෙලාවට Online Shopping කරන එක තමයි මගේ විනෝදාංශය!",
  "😂 මම නිදාගන්න ගියාම ලෝකෙම ප්‍රශ්න මතක් වෙනවා!",
  "🤣 මගේ ආදරේට Battery එකක් තිබුණා නම් දැන්ම Dead!",
  "😂 යාළුවා: උඹට කේන්ති යනවද?\nමම: නෑ, මම නිකන් පුපුරනවා!",
  "🤣 මගේ කාමරේ අස් කරන්න ගියාම පුරාවිද්‍යාත්මක දේවල් හම්බවෙනවා!",
  "😂 මම කම්මැලි නෑ. මම Energy Saving Mode එකේ!",
  "🤣 මගේ හිතේ ප්‍රශ්න ගොඩයි. උත්තර නම් Stock Out!",
  "😂 මගේ ෆෝන් එකේ Storage Full. මගේ ඔළුවේත් එහෙමයි!",
  "🤣 කෙල්ලෙක් මගෙන් ඇහුවා මම Single ද කියලා. මම කිව්වා මම Unique කියලා!",
  "😂 මගේ අනාගතය හොඳයි. හැබැයි මට ඒක පේන්නේ නෑ!",
  "🤣 අම්මා: කෑම කෑවද?\nමම: ඔව්. හීනෙන්!",
  "😂 මම සල්ලි හොයන්න යනවා. සල්ලි මාව හොයන්න එන්නේ නෑ!",
  "🤣 මගේ නින්දට බාධා කරන අයට මම සමාව දෙන්නේ නෑ!",
  "😂 මගේ හිතේ ඉන්න කෙනා මාව දන්නේවත් නෑ!",
  "🤣 මම හොඳටම Serious. ඒත් මගේ මූණට හිනා යනවා!",
  "😂 කෑම දැක්කම මගේ Diet එක මාව දාලා යනවා!",
  "🤣 මගේ ජීවිතේට Update එකක් ඕනේ!",
  "😂 මම පොහොසත් වෙන්න හිතුවා. ඒත් සල්ලි මගේ අදහසට කැමති නෑ!",
  "🤣 යාළුවෝ එක්ක ඉන්නකොට වෙලාව පියාඹනවා. ගෙදර වැඩ කරනකොට වෙලාව නවතිනවා!",
  "😂 මගේ හිත Google වගේ. ප්‍රශ්න ගොඩක් Search කරනවා!",
  "🤣 මම කාටවත් ණය නෑ. හැබැයි හැමෝටම ණයයි!",
  "😂 මගේ ජීවිතේට Hero කෙනෙක් ඕනේ. ඒත් මමම Villain වෙලා!",
  "🤣 කෙල්ල: මට Gift එකක් ඕනේ.\nකොල්ලා: මගේ ආදරේ ගන්න!",
  "😂 මම උදේ නැගිටිනකොට හවස වෙලා!",
  "🤣 මගේ බඩට කිසිම දවසක නිවාඩුවක් නෑ!",
  "😂 මගේ වාසනාවට Lottery එකක්වත් දුක හිතලා දිනුම දෙන්නේ නෑ!",
  "🤣 මම හිතන දේවල් Google එකටත් හොයාගන්න බෑ!",
  "😂 මගේ හිතේ ආදරේ තියෙනවා. ඒත් Airtel Signal නෑ!",
  "🤣 මම කතා කරනකොට හැමෝම අහනවා. සල්ලි ඉල්ලනකොට හැමෝම Busy!",
  "😂 මගේ ජීවිතේට Restart Button එකක් තිබුණා නම්!",
  "🤣 මම නිදාගන්නෙ හෙට දවස ලස්සන වෙන්න කියලා. උදේටත් ඒකමයි!",
  "😂 මගේ Wallet එකේ සල්ලි නැති වුණාට හීනවල නම් කෝටිපතියෙක්!",
  "🤣 මගේ ආදරේට Address එකක් නෑ. ඒක තාම හොයනවා!",
  "😂 අම්මාගේ කටහඬ ඇහුණාම මගේ Internet Speed එකත් වැඩි වෙනවා!",
  "🤣 මම ජීවිතේ දිනන්න යනවා. මුලින් Alarm එකට දිනන්න ඕනේ!",
  "😂 මගේ හිත හොඳයි. ඒත් මගේ Luck එකට මාව පේන්න බෑ!",
  "🤣 මම Single නෙවෙයි. මගේ තනිකමත් එක්ක Relationship එකක ඉන්නේ!",
  "😂 මට සල්ලි එපා කියන්න පුළුවන්. හැබැයි සල්ලි මට එපා කියන්න බෑ!",
  "🤣 මගේ ජීවිතේ ලොකුම Achievement එක තමයි අදත් ජීවත් වෙන එක!",
  "😂 හිනාවෙන්න අමතක කරන්න එපා. මොකද දත් තියෙන්නේ ඒකටනේ! 😁"
];

let shuffledJokes = [];
let jokeIndex = 0;

function nextJoke() {
  if (jokeIndex >= shuffledJokes.length) {
    shuffledJokes = [...jokes];
    for (let index = shuffledJokes.length - 1; index > 0; index--) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [shuffledJokes[index], shuffledJokes[swapIndex]] =
        [shuffledJokes[swapIndex], shuffledJokes[index]];
    }
    jokeIndex = 0;
  }
  return shuffledJokes[jokeIndex++];
}

const quotes = [
  "The only way to do great work is to love what you do. — Steve Jobs",
  "Success is not final, failure is not fatal. — Winston Churchill",
  "Believe you can and you're halfway there. — Theodore Roosevelt",
  "The future belongs to those who believe in their dreams. — Eleanor Roosevelt"
];

cmd({
  pattern: "joke",
  react: "😂",
  desc: "Random joke",
  category: "fun",
  filename: __filename
}, async (conn, mek, m, { reply }) => {
  await reply(`😂 *Joke:*\n\n${nextJoke()}`);
});

cmd({
  pattern: "quote",
  react: "💭",
  desc: "Random quote",
  category: "fun",
  filename: __filename
}, async (conn, mek, m, { reply }) => {
  await reply(`💭 *Quote:*\n\n${quotes[Math.floor(Math.random() * quotes.length)]}`);
});

cmd({
  pattern: "truth",
  react: "🎭",
  desc: "Truth question",
  category: "fun",
  filename: __filename
}, async (conn, mek, m, { reply }) => {
  const truths = [
    "What is your biggest fear?",
    "Have you ever lied to your best friend?",
    "What is your most embarrassing moment?",
    "What is your biggest secret?"
  ];
  await reply(`🎭 *Truth:*\n\n${truths[Math.floor(Math.random() * truths.length)]}`);
});

cmd({
  pattern: "dare",
  react: "🎯",
  desc: "Dare challenge",
  category: "fun",
  filename: __filename
}, async (conn, mek, m, { reply }) => {
  const dares = [
    "Send the last photo in your gallery.",
    "Text your crush 'I like you'.",
    "Do 20 pushups right now.",
    "Sing a song in a voice note."
  ];
  await reply(`🎯 *Dare:*\n\n${dares[Math.floor(Math.random() * dares.length)]}`);
});

cmd({
  pattern: "8ball",
  react: "🎱",
  desc: "Magic 8-ball",
  category: "fun",
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  if (!q) return reply("🎱 Ask a question!");
  const answers = [
    "Yes, definitely!", "No, not now.", "Maybe...", "Ask again later.",
    "Without a doubt!", "Don't count on it.", "Very likely!", "Very doubtful."
  ];
  await reply(`🎱 *Question:* ${q}\n\n*Answer:* ${answers[Math.floor(Math.random() * answers.length)]}`);
});

cmd({
  pattern: "rate",
  react: "⭐",
  desc: "Rate something",
  category: "fun",
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  if (!q) return reply("⭐ What should I rate?");
  const score = Math.floor(Math.random() * 10) + 1;
  const stars = "⭐".repeat(Math.round(score / 2));
  await reply(`⭐ *Rating:* ${q}\n\n${stars}\n*Score:* ${score}/10`);
});

cmd({
  pattern: "ship",
  react: "💕",
  desc: "Ship two people",
  category: "fun",
  filename: __filename
}, async (conn, mek, m, { reply, sender }) => {
  const ctx = m.message.extendedTextMessage?.contextInfo;
  const target = ctx?.participant || sender;
  const percent = Math.floor(Math.random() * 100);
  await reply(`💕 *Love Meter*\n\n@${sender.split("@")[0]} ❤️ @${target.split("@")[0]}\n\n💘 *Match:* ${percent}%`, { mentions: [sender, target] });
});