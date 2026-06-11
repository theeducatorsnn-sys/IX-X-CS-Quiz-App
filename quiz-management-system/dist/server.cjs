var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server.ts
var import_express = __toESM(require("express"), 1);
var import_path = __toESM(require("path"), 1);
var import_fs = __toESM(require("fs"), 1);
var import_url = require("url");
var import_vite = require("vite");
var import_genai = require("@google/genai");
var import_dotenv = __toESM(require("dotenv"), 1);
var import_mammoth = __toESM(require("mammoth"), 1);
var import_meta = {};
import_dotenv.default.config();
var __filename = (0, import_url.fileURLToPath)(import_meta.url);
var __dirname = import_path.default.dirname(__filename);
var app = (0, import_express.default)();
var PORT = 3e3;
app.use(import_express.default.json({ limit: "15mb" }));
var DATA_DIR = import_path.default.join(process.cwd(), "data");
if (!import_fs.default.existsSync(DATA_DIR)) {
  import_fs.default.mkdirSync(DATA_DIR, { recursive: true });
}
var DB_PATH = import_path.default.join(DATA_DIR, "db.json");
function loadDB() {
  if (!import_fs.default.existsSync(DB_PATH)) {
    const initialData = {
      users: [
        {
          id: "u_admin",
          name: "Haris Jamal",
          email: "harisjamal2k18@gmail.com",
          role: "admin",
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        },
        {
          id: "u_student",
          name: "Jane Student",
          email: "student@test.com",
          role: "student",
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        }
      ],
      quizzes: [],
      attempts: []
    };
    import_fs.default.writeFileSync(DB_PATH, JSON.stringify(initialData, null, 2), "utf-8");
    return initialData;
  }
  return JSON.parse(import_fs.default.readFileSync(DB_PATH, "utf-8"));
}
function saveDB(data) {
  import_fs.default.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), "utf-8");
}
app.post("/api/generate-quiz", async (req, res) => {
  try {
    const { docText, fileBase64, mimeType, generateCount = 5 } = req.body;
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: "GEMINI_API_KEY environment variable is not configured." });
    }
    const ai = new import_genai.GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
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
      type: import_genai.Type.ARRAY,
      description: "Array of quiz questions",
      items: {
        type: import_genai.Type.OBJECT,
        properties: {
          id: {
            type: import_genai.Type.STRING,
            description: "A random unique string starting with q_ (e.g., q_gen_1)"
          },
          type: {
            type: import_genai.Type.STRING,
            enum: ["mcq", "true_false", "fill_blank", "short_answer"],
            description: "Type of the quiz question"
          },
          questionText: {
            type: import_genai.Type.STRING,
            description: "The wording of the question"
          },
          options: {
            type: import_genai.Type.ARRAY,
            items: { type: import_genai.Type.STRING },
            description: "For 'mcq' - array of exactly 4 choices. For 'true_false' - exactly ['True', 'False']. Leave empty/null for others."
          },
          correctAnswer: {
            type: import_genai.Type.STRING,
            description: "The correct selection or value. For MCQ, one of the choices. For true/false, 'True' or 'False'. For fill_blank, the correct word (keep simple). For short_answer, a direct phrase guide."
          },
          points: {
            type: import_genai.Type.INTEGER,
            description: "Suggested difficulty score (e.g. 5, 10 or 15)"
          }
        },
        required: ["id", "type", "questionText", "correctAnswer", "points"]
      }
    };
    if (fileBase64 && mimeType) {
      if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || mimeType === "application/msword" || mimeType.includes("wordprocessingml") || mimeType.includes("officedocument")) {
        const buffer = Buffer.from(fileBase64, "base64");
        const mammothResult = await import_mammoth.default.extractRawText({ buffer });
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
            responseSchema
          }
        });
      } else {
        gResult = await ai.models.generateContent({
          model: "gemini-3.5-flash",
          contents: [
            {
              inlineData: {
                data: fileBase64,
                mimeType
              }
            },
            { text: `Analyze this attached document. Generate exactly ${generateCount} distinct questions covering the document content.` }
          ],
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: "application/json",
            responseSchema
          }
        });
      }
    } else if (docText) {
      gResult = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: `Analyze this reference material: ${docText}. Generate exactly ${generateCount} questions covering this content.`,
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: "application/json",
          responseSchema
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
  } catch (error) {
    console.error("AI Generation error:", error);
    return res.status(500).json({ error: error.message || "Failed to generate quizzes from the document via Gemini." });
  }
});
app.post("/api/auth/login", (req, res) => {
  const { email, name } = req.body;
  if (!email) {
    return res.status(400).json({ error: "Email is required." });
  }
  const dbData = loadDB();
  let user = dbData.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (!user) {
    const newUser = {
      id: "u_" + Math.random().toString(36).substr(2, 9),
      name: name || email.split("@")[0],
      email: email.toLowerCase(),
      role: "student",
      // default role is student
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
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
  const existing = dbData.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (existing) {
    return res.status(400).json({ error: "User with this email already exists." });
  }
  const newUser = {
    id: "u_" + Math.random().toString(36).substr(2, 9),
    name,
    email: email.toLowerCase(),
    role: role || "student",
    // Allow setting role during registration
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  dbData.users.push(newUser);
  saveDB(dbData);
  return res.json({ user: newUser });
});
app.get("/api/quizzes", (req, res) => {
  const { role } = req.query;
  const dbData = loadDB();
  if (role === "student") {
    const published = dbData.quizzes.filter((q) => q.status === "published");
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
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  dbData.quizzes.push(newQuiz);
  saveDB(dbData);
  return res.json({ quiz: newQuiz });
});
app.put("/api/quizzes/:id", (req, res) => {
  const { id } = req.params;
  const dbData = loadDB();
  const index = dbData.quizzes.findIndex((q) => q.id === id);
  if (index === -1) {
    return res.status(404).json({ error: "Quiz not found." });
  }
  dbData.quizzes[index] = {
    ...dbData.quizzes[index],
    ...req.body,
    id
    // keep same id
  };
  saveDB(dbData);
  return res.json({ quiz: dbData.quizzes[index] });
});
app.delete("/api/quizzes/:id", (req, res) => {
  const { id } = req.params;
  const dbData = loadDB();
  const index = dbData.quizzes.findIndex((q) => q.id === id);
  if (index === -1) {
    return res.status(404).json({ error: "Quiz not found." });
  }
  dbData.quizzes.splice(index, 1);
  dbData.attempts = dbData.attempts.filter((att) => att.quizId !== id);
  saveDB(dbData);
  return res.json({ success: true });
});
app.post("/api/quizzes/:id/duplicate", (req, res) => {
  const { id } = req.params;
  const dbData = loadDB();
  const original = dbData.quizzes.find((q) => q.id === id);
  if (!original) {
    return res.status(404).json({ error: "Quiz not found." });
  }
  const duplicated = {
    ...original,
    id: "q_" + Math.random().toString(36).substr(2, 9),
    title: `${original.title} (Copy)`,
    attemptsCount: 0,
    avgScore: 0,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    status: "draft"
  };
  dbData.quizzes.push(duplicated);
  saveDB(dbData);
  return res.json({ quiz: duplicated });
});
app.get("/api/attempts", (req, res) => {
  const { studentId, quizId } = req.query;
  const dbData = loadDB();
  let results = dbData.attempts;
  if (studentId) {
    results = results.filter((att) => att.studentId === studentId);
  }
  if (quizId) {
    results = results.filter((att) => att.quizId === quizId);
  }
  return res.json({ attempts: results });
});
app.post("/api/attempts", (req, res) => {
  const { quizId, studentId, studentName, studentEmail, answers, timeTaken } = req.body;
  if (!quizId || !studentId) {
    return res.status(400).json({ error: "Please specify both quizId and studentId." });
  }
  const dbData = loadDB();
  const quiz = dbData.quizzes.find((q) => q.id === quizId);
  if (!quiz) {
    return res.status(404).json({ error: "Quiz not found." });
  }
  let score = 0;
  let totalPoints = 0;
  quiz.questions.forEach((q) => {
    totalPoints += q.points || 5;
    const studentAns = answers[q.id];
    if (studentAns !== void 0 && studentAns !== null) {
      if (q.type === "mcq" || q.type === "true_false") {
        if (String(studentAns).trim().toLowerCase() === String(q.correctAnswer).trim().toLowerCase()) {
          score += q.points || 5;
        }
      } else if (q.type === "fill_blank") {
        if (String(studentAns).trim().toLowerCase() === String(q.correctAnswer).trim().toLowerCase()) {
          score += q.points || 5;
        }
      } else if (q.type === "short_answer") {
        if (String(studentAns).trim().length > 4) {
          score += q.points || 5;
        }
      }
    }
  });
  const percentage = totalPoints > 0 ? parseFloat((score / totalPoints * 100).toFixed(1)) : 0;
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
    submittedAt: (/* @__PURE__ */ new Date()).toISOString(),
    timeTaken: timeTaken || 0
  };
  dbData.attempts.push(newAttempt);
  const quizAttempts = dbData.attempts.filter((att) => att.quizId === quizId);
  quiz.attemptsCount = quizAttempts.length;
  const sumPercentage = quizAttempts.reduce((acc, curr) => acc + curr.percentage, 0);
  quiz.avgScore = parseFloat((sumPercentage / quizAttempts.length).toFixed(1));
  saveDB(dbData);
  return res.json({ attempt: newAttempt });
});
app.get("/api/analytics", (req, res) => {
  const dbData = loadDB();
  const totalQuizzes = dbData.quizzes.length;
  const totalStudents = dbData.users.filter((u) => u.role === "student").length + 1;
  const totalAttempts = dbData.attempts.length;
  const sumPercentage = dbData.attempts.reduce((acc, curr) => acc + curr.percentage, 0);
  const avgScore = totalAttempts > 0 ? parseFloat((sumPercentage / totalAttempts).toFixed(1)) : 0;
  const categories = {};
  dbData.quizzes.forEach((q) => {
    categories[q.category] = (categories[q.category] || 0) + 1;
  });
  const categoryDistribution = Object.keys(categories).map((c) => ({
    category: c,
    count: categories[c]
  }));
  const quizPerformance = dbData.quizzes.map((q) => ({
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
app.get("/api/exports/attempts", (req, res) => {
  const dbData = loadDB();
  const attempts = dbData.attempts;
  let csvContent = "\uFEFF";
  csvContent += "Attempt ID,Quiz Title,Student Name,Student Email,Marks Secured,Total Marks,Percentage,Submitted Date & Time,Time Taken (seconds)\n";
  attempts.forEach((att) => {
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
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await (0, import_vite.createServer)({
      configFile: import_path.default.resolve(__dirname, "vite.config.ts"),
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = import_path.default.join(process.cwd(), "dist");
    app.use(import_express.default.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(import_path.default.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Quiz System Service running at http://0.0.0.0:${PORT}`);
  });
}
startServer();
//# sourceMappingURL=server.cjs.map
