const Groq = require('groq-sdk');
require('dotenv').config();

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

async function analyzeResume(resumeText, jdText) {
    const prompt = `
Generate a highly professional, ATS-friendly resume based on the given Resume and Job Description.

STRICT REQUIREMENTS:

1. FORMAT:
* Follow a clean, structured format perfectly tailored for a modern technical resume.
* The structure must be EXACTLY in this order:
  * Name + Contact Info
  * Professional Summary
  * Projects
  * Trainings / Experience
  * Certifications
  * Technical Skills
  * Education
* Resume must fit within 1 to 1.5 pages maximum natively, keep spacing and item counts perfectly dense but minimal.

2. CONTENT OPTIMIZATION:
* Rewrite ALL sections using strong action verbs (Developed, Implemented, Designed, Optimized, Built).
* Add MEASURABLE impact wherever possible (%, performance, efficiency, scalability).
* Remove weak, generic, or passive statements entirely.

3. ATS KEYWORD OPTIMIZATION (CRITICAL RULE):
* Extract the most critical missing keywords from the Job Description.
* DO NOT just suggest them! You MUST actively inject 8-15 missing JD keywords directly into the candidate's Professional Summary, Projects, and Experience bullets.
* Aggressively ADD the suggested/missing JD skills into the Technical Skills categories below so the candidate flawlessly passes the ATS filter.

4. PROJECT SECTION (CRITICAL):
* Extract or intelligently infer Projects from the resume.
* Each project must have:
  * Title | Tech Stack | Date
  * 3–4 strong bullet points
* Focus bullets extremely heavily on: Real-world impact, Technologies used, Performance or scalability improvements.

5. TECHNICAL SKILLS (CATEGORIZED):
* You MUST categorize the existing skills AND the newly added missing JD skills into EXACTLY these categories:
  * Languages
  * Frameworks
  * Backend
  * Tools/Technologies
* The list of skills must be rich and fully loaded with the suggested keywords.

6. ATS COMPATIBILITY:
* Keep everything machine-readable and heavily formatted inside the JSON structure provided below.

7. OUTPUT FORMAT (CRITICAL JSON SCHEMA):
Return ONLY a valid JSON object matching this exact schema so my code can parse it. Do NOT write markdown code blocks or explanations. Just raw JSON:
{
  "score": <number 1-10>,
  "breakdown": {
    "skills_match": <0-3>,
    "keyword_match": <0-2>,
    "experience": <0-2>,
    "education": <0-1>,
    "ats_format": <0-2>
  },
  "missing_keywords": ["keyword1", "keyword2"],
  "suggestions": ["improvement tip 1", "improvement tip 2"],
  "full_optimized_resume": {
    "name": "<Name>",
    "email": "<Email>",
    "phone": "<Phone>",
    "linkedin": "<LinkedIn URL>",
    "github": "<GitHub URL>",
    "location": "<Location>",
    "summary": "<3-5 sentence powerful Professional Summary using action verbs>",
    "projects": [
      {
        "title": "<Project Name>",
        "tech_stack": "<e.g., React, Node.js, MongoDB>",
        "date": "<e.g., Jan 2023 - Present>",
        "bullets": ["<Impact bullet 1>", "<Impact bullet 2>", "<Impact bullet 3>"]
      }
    ],
    "experience": [
      {
        "title": "<Job Title>",
        "company": "<Company Name>",
        "location": "<Location>",
        "duration": "<Dates>",
        "bullets": ["<Impact bullet 1>", "<Impact bullet 2>", "<Impact bullet 3>"]
      }
    ],
    "certifications": ["<Certification Name>"],
    "skills": [
      { "category": "Languages", "items": ["Python", "JavaScript"] },
      { "category": "Frameworks", "items": ["React.js", "Express.js"] },
      { "category": "Backend", "items": ["Node.js", "Django"] },
      { "category": "Tools/Technologies", "items": ["Git", "Docker", "AWS"] }
    ],
    "education": [
      {
        "degree": "<Full Degree Name>",
        "institution": "<University>",
        "location": "<Location>",
        "year": "<Graduation Year>"
      }
    ]
  }
}

=== USER INPUT ===
Resume:
${resumeText}

Job Description:
${jdText}
`;

    try {
        const response = await groq.chat.completions.create({
            model: 'llama-3.3-70b-versatile',
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.3, // Lower temp for strict json schema loyalty
            max_tokens: 5000,
        });

        let text = response.choices[0]?.message?.content || '';
        text = text.replace(/```json|```/g, '').trim();
        return JSON.parse(text);
    } catch (error) {
        console.error('Groq Analysis Error:', error);
        throw new Error(`Groq Error - ${error.message}`);
    }
}

module.exports = { analyzeResume };
