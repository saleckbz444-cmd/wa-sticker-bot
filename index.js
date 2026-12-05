const { Telegraf } = require('telegraf');
const ffmpeg = require('fluent-ffmpeg');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

// التوكن بتاعك
const BOT_TOKEN = '9204948261:AAFY1jYYYdxCnYmq_sVCkY365p4tCW0aH4s';

const bot = new Telegraf(BOT_TOKEN);
const TMP = path.join(os.tmpdir(), 'tg-sticker-bot');
fs.mkdirSync(TMP, { recursive: true });

// أمر البدء
bot.start((ctx) => {
  ctx.reply('أهلاً بك! ابعتلي أي فيديو أو صورة وأنا هحولها لستيكر فوراً.');
});

// استقبال الفيديوهات
bot.on('video', async (ctx) => {
  try {
    const msg = await ctx.reply('⏳ جاري التحويل...');
    const fileId = ctx.message.video.file_id;
    const link = await ctx.telegram.getFileLink(fileId);
    
    const id = Date.now();
    const inPath = path.join(TMP, `${id}.mp4`);
    const outPath = path.join(TMP, `${id}.webp`);

    const res = await fetch(link.href);
    const buffer = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(inPath, buffer);

    await toSticker(inPath, outPath);
    await ctx.replyWithSticker({ source: outPath });

    fs.unlinkSync(inPath); fs.unlinkSync(outPath);
    ctx.deleteMessage(msg.message_id);

  } catch (err) {
    console.error(err);
    ctx.reply('❌ فشل تحويل الفيديو.');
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

// سيرفر وهمي عشان Render ميفصلش
const PORT = process.env.PORT || 10000;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Bot is running!\n');
}).listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});

bot.launch();
console.log('✅ بوت تيليجرام شغّال');
