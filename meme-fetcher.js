const fs = require('fs');
const path = require('path');
const axios = require('axios');
const memes = require('./memes');

const MEME_DIR = path.join(__dirname, 'cache', 'memes');
if (!fs.existsSync(MEME_DIR)) fs.mkdirSync(MEME_DIR, { recursive: true });

(async () => {
  for (let i = 0; i < memes.length; i++) {
    const file = path.join(MEME_DIR, `${i}.jpg`);
    if (fs.existsSync(file)) {
      console.log(`[SKIP] ${i} already cached`);
      continue;
    }
    try {
      console.log(`[DL] Meme ${i}...`);
      const res = await axios.get(memes[i], { responseType: 'arraybuffer', timeout: 20000 });
      fs.writeFileSync(file, Buffer.from(res.data));
      console.log(`[OK] Meme ${i} saved (${(res.data.byteLength / 1024).toFixed(0)} KB)`);
    } catch (e) {
      console.log(`[FAIL] Meme ${i}: ${e.message}`);
    }
  }
  console.log('\n✅ Done! All memes cached locally.');
})();