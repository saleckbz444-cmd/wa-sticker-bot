const http = require('http');
const PORT = process.env.PORT || 10000;
const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const ffmpeg = require('fluent-ffmpeg');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync } = require('child_process');

const TMP = path.join(os.tmpdir(), 'wa-sticker-bot');
fs.mkdirSync(TMP, { recursive: true });

const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: { 
    headless: true, 
    args: [
      '--no-sandbox', 
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--no-first-run',
      '--no-zygote',
      '--disable-gpu'
    ],
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  }
});

client.on('qr', qr => {
  console.log('\n=============================================');
  console.log('🔗 رابط ربط واتساب (افتحه من متصفح تلفونك):');
  console.log(`https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(qr)}`);
  console.log('=============================================\n');
});

client.on('ready', () => console.log('✅ البوت جاهز'));

client.on('message', async (msg) => {
  try {
    const chat = await msg.getChat();
    if (!chat.isGroup && msg.from === 'status@broadcast') return; 

    const text = (msg.body || '').toLowerCase();
    const id = Date.now();

    // 1. دعم رابط إنستجرام
    if (text.includes('instagram.com/reel') || text.includes('instagram.com/p/')) {
      await msg.reply('⏳ جاري تحميل الفيديو من Instagram وتحويله لستيكر...');
      
      const outVid = path.join(TMP, `${id}.mp4`);
      const outSticker = path.join(TMP, `${id}.webp`);

      try {
        execSync(`yt-dlp -o "${outVid}" "${text}"`, { stdio: 'ignore' });
        await toSticker(outVid, outSticker);
        const sticker = MessageMedia.fromFilePath(outSticker);
        await msg.reply(sticker, undefined, { sendMediaAsSticker: true });
        fs.unlinkSync(outVid); fs.unlinkSync(outSticker);
      } catch (e) {
        await msg.reply('❌ فشل تحميل الرابط.');
      }
      return;
    }

    // 2. دعم الفيديو المباشر مع /sa
    if (text.includes('/sa') && msg.hasMedia) {
      const media = await msg.downloadMedia();
      if (media.mimetype.startsWith('video/')) {
        const inPath = path.join(TMP, `${id}.mp4`);
        const outPath = path.join(TMP, `${id}.webp`);
        
        fs.writeFileSync(inPath, Buffer.from(media.data, 'base64'));
        await toSticker(inPath, outPath);
        const sticker = MessageMedia.fromFilePath(outPath);
        await msg.reply(sticker, undefined, { sendMediaAsSticker: true });
        
        fs.unlinkSync(inPath); fs.unlinkSync(outPath);
      }
    }
  } catch (err) {
    console.error('خطأ:', err);
  }
});

function toSticker(inPath, outPath) {
  return new Promise((resolve, reject) => {
    ffmpeg(inPath)
      .outputOptions([
        '-vcodec', 'libwebp',
        '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,fps=15',
        '-loop', '0', '-ss', '0', '-t', '3', '-an',
        '-vsync', '0', '-q:v', '50', '-compression_level', '6'
      ])
      .toFormat('webp')
      .on('end', resolve)
      .on('error', reject)
      .save(outPath);
  });
}

// فتح باب وهمي عشان Render يرضى يشغل البوت
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Bot is running!\n');
}).listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});

client.initialize();
