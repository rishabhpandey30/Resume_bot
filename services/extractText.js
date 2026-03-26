const fs = require('fs');
const path = require('path');
const mammoth = require('mammoth');

async function extractTextFromPDF(filePath) {
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const data = new Uint8Array(fs.readFileSync(filePath));
    const loadingTask = pdfjsLib.getDocument({ data, useWorkerFetch: false, isEvalSupported: false, useSystemFonts: true });
    const pdfDoc = await loadingTask.promise;
    
    let fullText = '';
    for (let i = 1; i <= pdfDoc.numPages; i++) {
        const page = await pdfDoc.getPage(i);
        const content = await page.getTextContent();
        const pageText = content.items.map(item => item.str).join(' ');
        fullText += pageText + '\n';
    }
    return fullText.trim();
}

async function extractText(filePath) {
    const ext = path.extname(filePath).toLowerCase();

    try {
        if (ext === '.pdf') {
            return await extractTextFromPDF(filePath);
        } else if (ext === '.docx') {
            const result = await mammoth.extractRawText({ path: filePath });
            return result.value || '';
        } else if (ext === '.txt') {
            return fs.readFileSync(filePath, 'utf8');
        } else {
            throw new Error('Unsupported file format. Only PDF, DOCX, and TXT are allowed.');
        }
    } catch (error) {
        console.error(`Error extracting text from ${filePath}:`, error.message);
        throw new Error(`Failed to extract text: ${error.message}`);
    }
}

module.exports = { extractText };
