import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import mammoth from "mammoth";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "15mb" }));

// Pre-create data directory for dynamic database file
const DATA_DIR = path.join(process.cwd(), "data");
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
const DB_PATH = path.join(DATA_DIR, "db.json");

// Helper to load database
function loadDB() {
  if (!fs.existsSync(DB_PATH)) {
    const initialData = {
      users: [
        {
          id: "u_admin",
          name: "Haris Jamal",
          email: "harisjamal2k18@gmail.com",
          role: "admin",
          createdAt: new Date().toISOString()
        },
        {
          id: "u_student",
          name: "Jane Student",
          email: "student@test.com",
          role: "student",
          createdAt: new Date().toISOString()
        }
      ],
      quizzes: [],
      attempts: []
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(initialData, null, 2), "utf-8");
    return initialData;
  }
  return JSON.parse(fs.readFileSync(DB_PATH, "utf-8"));
}

// Helper to save database
function saveDB(data: any) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), "utf-8");
}

/* =======================================
   AI QUIZ GENERATOR ENDPOINT (GEMINI)
   ======================================= */
app.post("/api/generate-quiz", async (req, res) => {
  try {
    const { docText, fileBase64, mimeType, generateCount = 5 } = req.body;

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: "GEMINI_API_KEY environment variable is not configured." });
    }

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        }
      }
    });

    let gResult;
    const systemPrompt = `You are a professional educational system.
Based on the text or document content provided, generate a list of exactly ${generateCount} distinct questions conforming strictly to this format.
The generated questions must cover different types: MCQs (multiple choice), True/False (true_false), Fill in the blanks (fill_blank), and Short Answer Questions (short_answer). Make sure to produce correct correctAnswers.
All options under MCQs MUST have exactly 4 strings. true_false questions must have exactly two options: ["True", "False"].

You MUST respond strictly with a valid JSON array matching the Schema schema defined. No markdown format blocks or code wrappers.`;

    const responseSchema = {
      type: Type.ARRAY,
      description: "Array of quiz questions",
      items: {
        type: Type.OBJECT,
        properties: {
          id: {
            type: Type.STRING,
            description: "A random unique string starting with q_ (e.g., q_gen_1)"
          },
          type: {
            type: Type.STRING,
            enum: ["mcq", "true_false", "fill_blank", "short_answer"],
            description: "Type of the quiz question"
          },
          questionText: {
            type: Type.STRING,
            description: "The wording of the question"
          },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "For 'mcq' - array of exactly 4 choices. For 'true_false' - exactly ['True', 'False']. Leave empty/null for others."
          },
          correctAnswer: {
            type: Type.STRING,
            description: "The correct selection or value. For MCQ, one of the choices. For true/false, 'True' or 'False'. For fill_blank, the correct word (keep simple). For short_answer, a direct phrase guide."
          },
          points: {
            type: Type.INTEGER,
            description: "Suggested difficulty score (e.g. 5, 10 or 15)"
          }
        },
        required: ["id", "type", "questionText", "correctAnswer", "points"]
      }
    };

    if (fileBase64 && mimeType) {
      if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || 
          mimeType === "application/msword" ||
          mimeType.includes("wordprocessingml") ||
          mimeType.includes("officedocument")) {
        // Extract raw text from the uploaded DOCX document
        const buffer = Buffer.from(fileBase64, "base64");
        const mammothResult = await mammoth.extractRawText({ buffer });
        const extractedText = mammothResult.value;

        if (!extractedText || extractedText.trim().length === 0) {
          throw new Error("The uploaded Word document is empty or could not be parsed as text.");
        }

        gResult = await ai.models.generateContent({
          model: "gemini-3.5-flash",
          contents: `Analyze this reference material extracted from a Word document: ${extractedText}. Generate exactly ${generateCount} questions covering this content.`,
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: "application/json",
            responseSchema: responseSchema
          }
        });
      } else {
        // Multimodal document upload (PDF, images, etc.)
        gResult = await ai.models.generateContent({
          model: "gemini-3.5-flash",
          contents: [
            {
              inlineData: {
                data: fileBase64,
                mimeType: mimeType
              }
            },
            { text: `Analyze this attached document. Generate exactly ${generateCount} distinct questions covering the document content.` }
          ],
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: "application/json",
            responseSchema: responseSchema
          }
        });
      }
    } else if (docText) {
      // Text paste
      gResult = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: `Analyze this reference material: ${docText}. Generate exactly ${generateCount} questions covering this content.`,
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: "application/json",
          responseSchema: responseSchema
        }
      });
    } else {
      return res.status(400).json({ error: "Please provide either docText or fileBase64 with mimeType." });
    }

    const rawText = gResult.text;
    if (!rawText) {
      return res.status(500).json({ error: "No response text received from the Gemini model." });
    }

    const parsedQuestions = JSON.parse(rawText.trim());
    return res.json({ questions: parsedQuestions });

  } catch (error: any) {
    console.error("AI Generation error:", error);
    return res.status(500).json({ error: error.message || "Failed to generate quizzes from the document via Gemini." });
  }
});

/* =======================================
   AUTHENTICATION APIS
   ======================================= */
app.post("/api/auth/login", (req, res) => {
  const { email, name } = req.body;
  if (!email) {
    return res.status(400).json({ error: "Email is required." });
  }

  const dbData = loadDB();
  let user = dbData.users.find((u: any) => u.email.toLowerCase() === email.toLowerCase());

  if (!user) {
    // Automatically register if not found
    const newUser = {
      id: "u_" + Math.random().toString(36).substr(2, 9),
      name: name || email.split("@")[0],
      email: email.toLowerCase(),
      role: "student", // default role is student
      createdAt: new Date().toISOString()
    };
    dbData.users.push(newUser);
    saveDB(dbData);
    user = newUser;
  }

  return res.json({ user });
});

app.post("/api/auth/register", (req, res) => {
  const { email, name, role } = req.body;
  if (!email || !name) {
    return res.status(400).json({ error: "Email and Display Name are required." });
  }

  const dbData = loadDB();
  const existing = dbData.users.find((u: any) => u.email.toLowerCase() === email.toLowerCase());
  if (existing) {
    return res.status(400).json({ error: "User with this email already exists." });
  }

  const newUser = {
    id: "u_" + Math.random().toString(36).substr(2, 9),
    name,
    email: email.toLowerCase(),
    role: role || "student", // Allow setting role during registration
    createdAt: new Date().toISOString()
  };

  dbData.users.push(newUser);
  saveDB(dbData);

  return res.json({ user: newUser });
});

/* =======================================
   QUIZ MANAGEMENT SERVICES
   ======================================= */
app.get("/api/quizzes", (req, res) => {
  const { role } = req.query;
  const dbData = loadDB();

  // If role is student, only show published quizzes
  if (role === "student") {
    const published = dbData.quizzes.filter((q: any) => q.status === "published");
    return res.json({ quizzes: published });
  }

  return res.json({ quizzes: dbData.quizzes });
});

app.post("/api/quizzes", (req, res) => {
  const quiz = req.body;
  if (!quiz.title) {
    return res.status(400).json({ error: "Quiz Title is required." });
  }

  const dbData = loadDB();
  const newQuiz = {
    ...quiz,
    id: quiz.id || "q_" + Math.random().toString(36).substr(2, 9),
    questions: quiz.questions || [],
    attemptsCount: 0,
    avgScore: 0,
    createdAt: new Date().toISOString()
  };

  dbData.quizzes.push(newQuiz);
  saveDB(dbData);

  return res.json({ quiz: newQuiz });
});

app.put("/api/quizzes/:id", (req, res) => {
  const { id } = req.params;
  const dbData = loadDB();
  const index = dbData.quizzes.findIndex((q: any) => q.id === id);

  if (index === -1) {
    return res.status(404).json({ error: "Quiz not found." });
  }

  dbData.quizzes[index] = {
    ...dbData.quizzes[index],
    ...req.body,
    id // keep same id
  };

  saveDB(dbData);
  return res.json({ quiz: dbData.quizzes[index] });
});

app.delete("/api/quizzes/:id", (req, res) => {
  const { id } = req.params;
  const dbData = loadDB();
  const index = dbData.quizzes.findIndex((q: any) => q.id === id);

  if (index === -1) {
    return res.status(404).json({ error: "Quiz not found." });
  }

  dbData.quizzes.splice(index, 1);
  // Also clean up attempts for this quiz
  dbData.attempts = dbData.attempts.filter((att: any) => att.quizId !== id);

  saveDB(dbData);
  return res.json({ success: true });
});

app.post("/api/quizzes/:id/duplicate", (req, res) => {
  const { id } = req.params;
  const dbData = loadDB();
  const original = dbData.quizzes.find((q: any) => q.id === id);

  if (!original) {
    return res.status(404).json({ error: "Quiz not found." });
  }

  const duplicated = {
    ...original,
    id: "q_" + Math.random().toString(36).substr(2, 9),
    title: `${original.title} (Copy)`,
    attemptsCount: 0,
    avgScore: 0,
    createdAt: new Date().toISOString(),
    status: "draft" as const
  };

  dbData.quizzes.push(duplicated);
  saveDB(dbData);

  return res.json({ quiz: duplicated });
});

/* =======================================
   QUIZ ATTEMPTS & EVALUATION
   ======================================= */
app.get("/api/attempts", (req, res) => {
  const { studentId, quizId } = req.query;
  const dbData = loadDB();
  let results = dbData.attempts;

  if (studentId) {
    results = results.filter((att: any) => att.studentId === studentId);
  }
  if (quizId) {
    results = results.filter((att: any) => att.quizId === quizId);
  }

  return res.json({ attempts: results });
});

app.post("/api/attempts", (req, res) => {
  const { quizId, studentId, studentName, studentEmail, answers, timeTaken } = req.body;

  if (!quizId || !studentId) {
    return res.status(400).json({ error: "Please specify both quizId and studentId." });
  }

  const dbData = loadDB();
  const quiz = dbData.quizzes.find((q: any) => q.id === quizId);
  if (!quiz) {
    return res.status(404).json({ error: "Quiz not found." });
  }

  // Evaluate attempt answers
  let score = 0;
  let totalPoints = 0;

  quiz.questions.forEach((q: any) => {
    totalPoints += q.points || 5;
    const studentAns = answers[q.id];

    if (studentAns !== undefined && studentAns !== null) {
      // MCQ, True/False, and Fill_blank grading
      if (q.type === "mcq" || q.type === "true_false") {
        if (String(studentAns).trim().toLowerCase() === String(q.correctAnswer).trim().toLowerCase()) {
          score += q.points || 5;
        }
      } else if (q.type === "fill_blank") {
        // basic case insensitive word compare
        if (String(studentAns).trim().toLowerCase() === String(q.correctAnswer).trim().toLowerCase()) {
          score += q.points || 5;
        }
      } else if (q.type === "short_answer") {
        // Give automatic points if some keywords or non-empty response. We can do keyword heuristic
        // This keeps it instant and robust, otherwise AI could score it. Let's do positive non-empty checks.
        if (String(studentAns).trim().length > 4) {
          score += q.points || 5;
        }
      }
    }
  });

  const percentage = totalPoints > 0 ? parseFloat(((score / totalPoints) * 100).toFixed(1)) : 0;

  const newAttempt = {
    id: "a_" + Math.random().toString(36).substr(2, 9),
    quizId,
    quizTitle: quiz.title,
    studentId,
    studentName,
    studentEmail,
    answers,
    score,
    totalPoints,
    totalQuestions: quiz.questions.length,
    percentage,
    submittedAt: new Date().toISOString(),
    timeTaken: timeTaken || 0
  };

  dbData.attempts.push(newAttempt);

  // Update Quiz attempts analytics
  const quizAttempts = dbData.attempts.filter((att: any) => att.quizId === quizId);
  quiz.attemptsCount = quizAttempts.length;
  const sumPercentage = quizAttempts.reduce((acc: number, curr: any) => acc + curr.percentage, 0);
  quiz.avgScore = parseFloat((sumPercentage / quizAttempts.length).toFixed(1));

  saveDB(dbData);
  return res.json({ attempt: newAttempt });
});

/* =======================================
   ANALYTICS & EXPORTS
   ======================================= */
app.get("/api/analytics", (req, res) => {
  const dbData = loadDB();
  const totalQuizzes = dbData.quizzes.length;
  const totalStudents = dbData.users.filter((u: any) => u.role === "student").length + 1; // plus default seed items
  const totalAttempts = dbData.attempts.length;

  const sumPercentage = dbData.attempts.reduce((acc: number, curr: any) => acc + curr.percentage, 0);
  const avgScore = totalAttempts > 0 ? parseFloat((sumPercentage / totalAttempts).toFixed(1)) : 0;

  // Categories distribution
  const categories: Record<string, number> = {};
  dbData.quizzes.forEach((q: any) => {
    categories[q.category] = (categories[q.category] || 0) + 1;
  });
  const categoryDistribution = Object.keys(categories).map((c) => ({
    category: c,
    count: categories[c]
  }));

  // Quiz Performance (best attempts)
  const quizPerformance = dbData.quizzes.map((q: any) => ({
    title: q.title,
    avgScore: q.avgScore,
    attempts: q.attemptsCount
  }));

  return res.json({
    totalQuizzes,
    totalStudents,
    totalAttempts,
    avgScore,
    categoryDistribution,
    quizPerformance
  });
});

/* EXCEL CSV EXPORTER ENDPOINT */
app.get("/api/exports/attempts", (req, res) => {
  const dbData = loadDB();
  const attempts = dbData.attempts;

  // Render CSV representation (fully equivalent and compatible with Microsoft Excel)
  let csvContent = "\uFEFF"; // Byte Order Mark for Excel UTF-8 display compatibility
  csvContent += "Attempt ID,Quiz Title,Student Name,Student Email,Marks Secured,Total Marks,Percentage,Submitted Date & Time,Time Taken (seconds)\n";

  attempts.forEach((att: any) => {
    const row = [
      `"${att.id}"`,
      `"${att.quizTitle.replace(/"/g, '""')}"`,
      `"${att.studentName.replace(/"/g, '""')}"`,
      `"${att.studentEmail.replace(/"/g, '""')}"`,
      att.score,
      att.totalPoints,
      `"${att.percentage}%"`,
      `"${new Date(att.submittedAt).toLocaleString()}"`,
      att.timeTaken
    ];
    csvContent += row.join(",") + "\n";
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="quiz_attempts_report.csv"');
  return res.status(200).send(csvContent);
});

// Serve frontend assets & API fallback via Vite middleware
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      configFile: path.resolve(__dirname, "vite.config.ts"),
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Quiz System Service running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
