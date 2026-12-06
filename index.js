const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require("@whiskeysockets/baileys");
const { Boom } = require("@hapi/boom");
const pino = require("pino");
const ffmpeg = require("fluent-ffmpeg");
const fs = require("fs");
const path = require("path");
const os = require("os");
const http = require("http");
const { execSync } = require("child_process");

const PORT = process.env.PORT || 10000;
const PHONE_NUMBER = process.env.PHONE_NUMBER; // هياخد الرقم من Render
const TMP = path.join(os.tmpdir(), 'wa-sticker-bot');
fs.mkdirSync(TMP, { recursive: true });

// السيرفر الوهمي عشان Render ميقفلش
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Bot is running!\n');
}).listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('session');

  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: false,
    logger: pino({ level: "silent" }),
    browser: ["Ubuntu", "Chrome", "20.0.04"]
  });

  sock.ev.on('creds.update', saveCreds);

  // الربط بالكود بدل الـ QR
  if (!sock.authState.creds.registered && PHONE_NUMBER) {
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(PHONE_NUMBER);
        console.log(`\n=============================================`);
        console.log(`🔑 كود الربط الخاص بك: ${code}`);
        console.log(`=============================================\n`);
      } catch (err) {
        console.log("خطأ في طلب الكود:", err.message);
      }
    }, 3000);
  }

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === 'close') {
      const shouldReconnect = (lastDisconnect?.error instanceof Boom)?.output?.statusCode !== DisconnectReason.loggedOut;
      if (shouldReconnect) startBot();
    } else if (connection === 'open') {
      console.log('✅ البوت جاهز');
    }
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;

    const chatId = msg.key.remoteJid;
    const text = msg.message.conversation || msg.message.extendedTextMessage?.text || "";
    const isGroup = chatId.endsWith('@g.us');
    if (!isGroup) return;

    const id = Date.now();

    // 1. تحويل رابط إنستجرام
    if (text.includes('instagram.com/reel') || text.includes('instagram.com/p/')) {
      await sock.sendMessage(chatId, { text: '⏳ جاري تحميل الفيديو...' }, { quoted: msg });
      const outVid = path.join(TMP, `${id}.mp4`);
      const outSticker = path.join(TMP, `${id}.webp`);
      try {
        execSync(`yt-dlp -o "${outVid}" "${text}"`, { stdio: 'ignore' });
        await toSticker(outVid, outSticker);
        await sock.sendMessage(chatId, { sticker: fs.readFileSync(outSticker) }, { quoted: msg });
        fs.unlinkSync(outVid); fs.unlinkSync(outSticker);
      } catch (e) {
        await sock.sendMessage(chatId, { text: '❌ فشل تحميل الرابط.' }, { quoted: msg });
      }
      return;
    }

    // 2. تحويل الفيديو مع /sa
    if (text.includes('/sa') && msg.message.videoMessage) {
      const buffer = await sock.downloadMediaMessage(msg);
      const inPath = path.join(TMP, `${id}.mp4`);
      const outPath = path.join(TMP, `${id}.webp`);
      fs.writeFileSync(inPath, buffer);
      await toSticker(inPath, outPath);
      await sock.sendMessage(chatId, { sticker: fs.readFileSync(outPath) }, { quoted: msg });
      fs.unlinkSync(inPath); fs.unlinkSync(outPath);
    }
  });
}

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

startBot();
