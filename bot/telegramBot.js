require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const express = require('express');
const path = require('path');
const fs = require('fs');
const axios = require('axios');

const { extractText } = require('../services/extractText');
const { analyzeResume } = require('../services/analyzeResume');
const { generateOptimizedResume } = require('../services/generateResume');

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
    console.error("FATAL: TELEGRAM_BOT_TOKEN is missing in the .env file.");
    process.exit(1);
}

// Support continuous long-polling
const bot = new TelegramBot(token, { polling: true });

// Setup Express server (useful if hosting somewhere that requires a port binding like Heroku or Render)
const app = express();
const PORT = process.env.PORT || 3000;
app.get('/', (req, res) => res.send('AI Resume Analyzer Bot is running successfully.'));
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));

// Directories setup
const uploadsDir = path.join(__dirname, '../uploads');
const generatedDir = path.join(__dirname, '../generated');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
if (!fs.existsSync(generatedDir)) fs.mkdirSync(generatedDir, { recursive: true });

// Session store for users
const userSessions = {};

// Helper to manually download files natively
async function downloadFileFromTelegram(url, targetFilePath) {
    const response = await axios({ url, method: 'GET', responseType: 'stream' });
    return new Promise((resolve, reject) => {
        const writer = fs.createWriteStream(targetFilePath);
        response.data.pipe(writer);
        writer.on('finish', resolve);
        writer.on('error', reject);
    });
}

// --- TELEGRAM COMMANDS ---

bot.onText(/\/start/, (msg) => {
    const chatId = msg.chat.id;
    // Reset session whenever they type /start
    userSessions[chatId] = { step: 'awaiting_resume', resumeText: null, jdText: null };
    
    const welcomeText = `
*Welcome to the AI-Powered Resume Analyzer!* 🤖🎯

I will analyze how well your resume matches a given Job Description, give you a score, provide feedback, and even rewrite it to be perfectly ATS-friendly.

*Step 1:* Please upload your **Resume** as a document (PDF, DOCX, or TXT format).
    `;
    bot.sendMessage(chatId, welcomeText, { parse_mode: 'Markdown' });
});

bot.on('document', async (msg) => {
    const chatId = msg.chat.id;
    const session = userSessions[chatId];
    
    if (!session) {
        return bot.sendMessage(chatId, "Please start the bot by sending /start.");
    }

    const { file_id, file_name } = msg.document;
    const ext = path.extname(file_name).toLowerCase();

    if (!['.pdf', '.docx', '.txt'].includes(ext)) {
        return bot.sendMessage(chatId, `❌ Unsupported format: *${ext}*\n\nPlease upload a PDF, DOCX, or TXT file.`, { parse_mode: 'Markdown' });
    }

    try {
        bot.sendMessage(chatId, `⏳ Downloading and processing *${file_name}*...`, { parse_mode: 'Markdown' });

        // Retrieve the document url from Telegram
        const fileInfo = await bot.getFile(file_id);
        const fileUrl = `https://api.telegram.org/file/bot${token}/${fileInfo.file_path}`;
        const filePath = path.join(uploadsDir, `${Date.now()}_${file_name}`);
        
        await downloadFileFromTelegram(fileUrl, filePath);
        
        // Extract plain text from the downloaded file
        const text = await extractText(filePath);
        fs.unlinkSync(filePath); // Cleanup file after extracting text

        if (session.step === 'awaiting_resume') {
            session.resumeText = text;
            session.step = 'awaiting_jd';
            bot.sendMessage(chatId, "✅ *Resume received and processed!* \n\n*Step 2:* Now, please upload the **Job Description** (PDF, DOCX, TXT) OR just paste the Job Description text below as a normal message.", { parse_mode: 'Markdown' });
        
        } else if (session.step === 'awaiting_jd') {
            session.jdText = text;
            session.step = 'processing';
            await performAIAnalysis(chatId, session);
        }

    } catch (error) {
        console.error("Document Handling Error:", error);
        bot.sendMessage(chatId, "❌ An error occurred while processing the document. Please try again or start over with /start.");
    }
});

// Watch for regular text messages (in case user wants to PASTE the JD instead of a file)
bot.on('message', async (msg) => {
    const chatId = msg.chat.id;
    const session = userSessions[chatId];
    
    // Ignore files or commands
    if (msg.document || (msg.text && msg.text.startsWith('/'))) return; 
    
    if (!session) {
        return bot.sendMessage(chatId, "Please type /start to initialize a new session.");
    }

    if (session.step === 'awaiting_jd' && msg.text) {
        session.jdText = msg.text;
        session.step = 'processing';
        bot.sendMessage(chatId, "⏳ Job Description received. Proceeding to analysis...");
        await performAIAnalysis(chatId, session);
    } else if (session.step === 'awaiting_resume') {
        bot.sendMessage(chatId, "To start, please upload your Resume as a **document** (PDF, DOCX, or TXT).");
    }
});

// Main process function
async function performAIAnalysis(chatId, session) {
    bot.sendMessage(chatId, "🧠 *Analyzing your Resume against the Job Description...*\n\nThis usually takes 10–20 seconds. Please wait ⏳", { parse_mode: 'Markdown' });

    try {
        const analysis = await analyzeResume(session.resumeText, session.jdText);

        const breakdown = analysis.breakdown || {};
        const score = analysis.score || 0;
        const missing = analysis.missing_keywords || [];
        const suggestions = analysis.suggestions || [];
        const resume = analysis.full_optimized_resume || {};

        // ── MESSAGE 1: SCORE OVERVIEW ──────────────────────────
        const scoreBar = getScoreBar(score);
        let msg1 = `🎯 *RESUME MATCH SCORE: ${score}/10*\n`;
        msg1 += `${scoreBar}\n\n`;
        msg1 += `📊 *Detailed Breakdown:*\n`;
        msg1 += `├ 🛠 Skills Match:    ${breakdown.skills_match || 0}/3\n`;
        msg1 += `├ 🔑 Keyword Match:   ${breakdown.keyword_match || 0}/2\n`;
        msg1 += `├ 💼 Experience:      ${breakdown.experience || 0}/2\n`;
        msg1 += `├ 🎓 Education:       ${breakdown.education || 0}/1\n`;
        msg1 += `└ 🤖 ATS Format:      ${breakdown.ats_format || 0}/2\n\n`;
        msg1 += getScoreVerdict(score);

        await bot.sendMessage(chatId, msg1, { parse_mode: 'Markdown' });

        // ── MESSAGE 2: MISSING KEYWORDS ─────────────────────────
        let msg2 = `⚠️ *MISSING KEYWORDS & SKILLS:*\n\n`;
        if (missing.length > 0) {
            msg2 += `These important keywords from the JD are *missing* from your resume.\nAdding them can significantly boost your ATS score:\n\n`;
            missing.forEach((kw, i) => {
                msg2 += `${i + 1}. \`${kw}\`\n`;
            });
        } else {
            msg2 += `✅ Great news! No major keywords are missing. Your resume covers the JD well.`;
        }

        await bot.sendMessage(chatId, msg2, { parse_mode: 'Markdown' });

        // ── MESSAGE 3: IMPROVEMENT SUGGESTIONS ─────────────────
        let msg3 = `💡 *IMPROVEMENT SUGGESTIONS:*\n\n`;
        if (suggestions.length > 0) {
            suggestions.forEach((s, i) => {
                msg3 += `*${i + 1}.* ${s}\n\n`;
            });
        } else {
            msg3 += `✅ Your resume looks strong! Keep it up.`;
        }

        await bot.sendMessage(chatId, msg3, { parse_mode: 'Markdown' });

        // ── MESSAGE 4: WHAT WAS OPTIMIZED ──────────────────────
        let msg4 = `✨ *WHAT WAS OPTIMIZED IN YOUR RESUME:*\n\n`;
        if (resume.summary) {
            msg4 += `📝 *New Professional Summary:*\n_"${resume.summary}"_\n\n`;
        }
        if (resume.skills && resume.skills.length > 0) {
            msg4 += `🛠 *Optimized Technical Skills:*\n`;
            resume.skills.forEach(group => {
                if (group.category && group.items && group.items.length > 0) {
                    msg4 += `• *${group.category}:* ${group.items.join(', ')}\n`;
                }
            });
            msg4 += `\n`;
        }
        if (resume.projects && resume.projects.length > 0) {
            msg4 += `🚀 *Strategic Projects Added:*\n_Added ${resume.projects.length} detailed projects with deep technical breakdowns and impact bullets._\n\n`;
        }
        if (resume.experience && resume.experience.length > 0) {
            msg4 += `💼 *Expanded Experience Section:*\n_Massively expanded every job role with heavy, 30+ word bullet points packed with metrics, tools, and JD-matching keywords!_\n\n`;
        }
        
        msg4 += `*(Full heavy 1.5-page breakdown is inside the generated DOCX file below 👇)*\n\n`;

        // Telegram message max limit is 4096 chars. Trim safely just in case! 
        if (msg4.length > 4000) msg4 = msg4.substring(0, 4000) + '...';

        await bot.sendMessage(chatId, msg4, { parse_mode: 'Markdown' });

        // ── MESSAGE 5: DOCX GENERATION ─────────────────────────
        await bot.sendMessage(chatId, "📄 *Generating your complete ATS-friendly Resume as a DOCX file...*", { parse_mode: 'Markdown' });

        const docxPath = await generateOptimizedResume(analysis);

        await bot.sendDocument(chatId, docxPath, {
            caption: `🎉 *Your Optimized Resume is Ready!*\n\n✅ Full resume with all sections\n✅ ATS-friendly formatting\n✅ JD-tailored keywords added\n✅ Strong action-verb bullet points\n\n_Type /start to analyze a new Job Description!_`,
            parse_mode: 'Markdown'
        });

        fs.unlinkSync(docxPath);
        delete userSessions[chatId];

    } catch (error) {
        console.error("Pipeline Error:", error);
        bot.sendMessage(chatId, `❌ Sorry, an error occurred during processing: ${error.message}\n(Look at your terminal for more details)`);
        delete userSessions[chatId];
    }
}

function getScoreBar(score) {
    const filled = Math.round(score);
    const empty = 10 - filled;
    return '🟩'.repeat(filled) + '⬜'.repeat(empty) + ` ${score}/10`;
}

function getScoreVerdict(score) {
    if (score >= 9) return `🏆 *Excellent match!* Your resume is highly aligned with this JD.`;
    if (score >= 7) return `✅ *Good match!* Minor tweaks will make it even stronger.`;
    if (score >= 5) return `⚡ *Average match.* Several improvements are recommended.`;
    if (score >= 3) return `⚠️ *Weak match.* Significant rework needed to pass ATS filters.`;
    return `❌ *Poor match.* Your resume needs major revision for this role.`;
}

