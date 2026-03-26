const {
    Document, Packer, Paragraph, TextRun,
    HeadingLevel, AlignmentType, BorderStyle,
    TabStopType, TabStopPosition
} = require('docx');
const fs = require('fs');
const path = require('path');

function createSectionHeading(title) {
    return new Paragraph({
        children: [
            new TextRun({
                text: title.toUpperCase(),
                bold: true,
                size: 24, // 12pt
                font: "Calibri",
                color: '000000',
            })
        ],
        spacing: { before: 200, after: 80 },
        border: {
            bottom: { color: '000000', size: 6, style: BorderStyle.SINGLE, space: 1 }
        }
    });
}

function createContactLine(contactParts) {
    return new Paragraph({
        children: [
            new TextRun({
                text: contactParts.join('  |  '),
                size: 20, // 10pt
                font: "Calibri",
                color: '333333'
            })
        ],
        alignment: AlignmentType.CENTER,
        spacing: { after: 120 }
    });
}

function createBullet(text) {
    return new Paragraph({
        children: [
            new TextRun({ text: text, size: 22, font: "Calibri" }) // 11pt
        ],
        bullet: { level: 0 },
        indent: { left: 360, hanging: 360 }, // Beautiful clean indent
        spacing: { after: 60 }
    });
}

async function generateOptimizedResume(analysisData) {
    const r = analysisData.full_optimized_resume || {};

    const name = r.name || 'Candidate Name';
    const email = r.email || '';
    const phone = r.phone || '';
    const linkedin = r.linkedin || '';
    const github = r.github || '';
    const location = r.location || '';
    const summary = r.summary || '';
    
    // NEW: Skills is now categorized array of objects, Projects is added
    const projects = r.projects || [];
    const experience = r.experience || [];
    const certifications = r.certifications || [];
    const skills = r.skills || [];
    const education = r.education || [];

    const contactParts = [location, phone, email, linkedin, github].filter(Boolean);
    const children = [];

    // ── HEADER (Name + Contact Info) ────────────────────────
    children.push(
        new Paragraph({
            children: [
                new TextRun({ text: name.toUpperCase(), bold: true, size: 40, font: "Calibri" }) // 20pt
            ],
            alignment: AlignmentType.CENTER,
            spacing: { after: 60 }
        })
    );

    if (contactParts.length > 0) {
        children.push(createContactLine(contactParts));
    }

    // ── PROFESSIONAL SUMMARY ───────────────────────────────
    if (summary) {
        children.push(createSectionHeading('Professional Summary'));
        children.push(
            new Paragraph({
                children: [
                    new TextRun({ text: summary, size: 22, font: "Calibri" }) // 11pt
                ],
                spacing: { after: 80 }
            })
        );
    }

    // ── PROJECTS ──────────────────────────────────────────
    if (projects.length > 0) {
        children.push(createSectionHeading('Projects'));
        for (const proj of projects) {
            
            // Title | Tech Stack   .....   Date
            const titleText = (proj.title || 'Project Name') + (proj.tech_stack ? ` | ${proj.tech_stack}` : '');
            
            children.push(
                new Paragraph({
                    tabStops: [
                        { type: TabStopType.RIGHT, position: 10080 } // Exactly 7 inches wide text area
                    ],
                    children: [
                        new TextRun({ text: titleText, bold: true, size: 23, font: "Calibri" }), 
                        new TextRun({ text: '\t' + (proj.date || ''), bold: true, size: 21, font: "Calibri" }) 
                    ],
                    spacing: { before: 100, after: 40 }
                })
            );

            for (const bullet of (proj.bullets || [])) {
                if (bullet && bullet.trim()) {
                    children.push(createBullet(bullet));
                }
            }
        }
    }

    // ── TRAININGS / EXPERIENCE ───────────────────────────────
    if (experience.length > 0) {
        children.push(createSectionHeading('Trainings / Experience')); // User requested this exact naming
        for (const job of experience) {
            
            // Job Title and Duration on the SAME line (Left / Right split)
            children.push(
                new Paragraph({
                    tabStops: [
                        { type: TabStopType.RIGHT, position: 10080 } 
                    ],
                    children: [
                        new TextRun({ text: job.title || 'Role Title', bold: true, size: 23, font: "Calibri" }),
                        new TextRun({ text: '\t' + (job.duration || ''), bold: true, size: 21, font: "Calibri" })
                    ],
                    spacing: { before: 100, after: 40 }
                })
            );

            // Company and Location on the next line
            children.push(
                new Paragraph({
                    tabStops: [
                        { type: TabStopType.RIGHT, position: 10080 } 
                    ],
                    children: [
                        new TextRun({ text: job.company || 'Company Name', italics: true, size: 22, font: "Calibri" }),
                        new TextRun({ text: '\t' + (job.location || ''), size: 22, italics: true, font: "Calibri" })
                    ],
                    spacing: { after: 60 }
                })
            );
            
            // Bullets
            for (const bullet of (job.bullets || [])) {
                if (bullet && bullet.trim() && !bullet.includes('<Action verb')) {
                    children.push(createBullet(bullet));
                }
            }
        }
    }

    // ── CERTIFICATIONS ───────────────────────────────────────
    if (certifications.length > 0) {
        children.push(createSectionHeading('Certifications'));
        for (const cert of certifications) {
            if (cert && cert.trim() && !cert.includes('<Certification')) {
                children.push(createBullet(cert));
            }
        }
    }

    // ── TECHNICAL SKILLS ─────────────────────────────────────
    if (skills.length > 0) {
        children.push(createSectionHeading('Technical Skills'));
        
        // If it's a categorized array of objects (as per the new prompt)
        if (typeof skills[0] === 'object') {
            for (const categoryGrp of skills) {
                if (categoryGrp.category && categoryGrp.items && categoryGrp.items.length > 0) {
                    children.push(
                        new Paragraph({
                            children: [
                                new TextRun({ text: `${categoryGrp.category}: `, bold: true, size: 22, font: "Calibri" }),
                                new TextRun({ text: categoryGrp.items.join(', '), size: 22, font: "Calibri" })
                            ],
                            spacing: { after: 60 }
                        })
                    );
                }
            }
        } else {
            // Fallback if AI somehow returns a flat array
            children.push(
                new Paragraph({
                    children: [
                        new TextRun({ text: skills.join(' • '), size: 22, font: "Calibri" }) 
                    ],
                    spacing: { after: 80 }
                })
            );
        }
    }

    // ── EDUCATION ───────────────────────────────────────────
    if (education.length > 0) {
        children.push(createSectionHeading('Education'));
        for (const edu of education) {
            children.push(
                new Paragraph({
                    tabStops: [
                        { type: TabStopType.RIGHT, position: 10080 }
                    ],
                    children: [
                        new TextRun({ text: edu.degree || 'Degree Title', bold: true, size: 22, font: "Calibri" }),
                        new TextRun({ text: '\t' + (edu.year || ''), size: 21, font: "Calibri" })
                    ],
                    spacing: { before: 100, after: 40 }
                })
            );
            
            children.push(
                new Paragraph({
                    tabStops: [
                        { type: TabStopType.RIGHT, position: 10080 }
                    ],
                    children: [
                        new TextRun({ text: edu.institution || 'Institution Name', size: 22, italics: true, font: "Calibri" }),
                        new TextRun({ text: '\t' + (edu.location || ''), size: 22, italics: true, font: "Calibri" })
                    ],
                    spacing: { after: 80 }
                })
            );
        }
    }

    // ── ASSEMBLE DOCUMENT WITH 0.75" MARGINS ──────────────────
    const doc = new Document({
        sections: [{
            properties: {
                page: {
                    // Top: 1", Bottom: 1", Left: 0.75", Right: 0.75"
                    margin: { top: 1440, bottom: 1440, left: 1080, right: 1080 }
                }
            },
            children
        }]
    });

    const outputPath = path.join(__dirname, '../generated', `Optimized_Resume_${Date.now()}.docx`);
    const dir = path.dirname(outputPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const buffer = await Packer.toBuffer(doc);
    fs.writeFileSync(outputPath, buffer); // save DOCX to disk
    return outputPath;
}

module.exports = { generateOptimizedResume };
