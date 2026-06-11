import React, { useState, useEffect } from "react";
import { 
  Plus, Edit2, Trash2, Copy, Play, CheckCircle2, FileText, Download, 
  BarChart4, BookOpen, Users, ClipboardCheck, Sparkles, Upload, 
  HelpCircle, Eye, RefreshCw, X, Shield, ArrowRight, ArrowLeft, Clock, Grid,
  AlertTriangle, Key, ExternalLink, ShieldAlert, ChevronDown, ChevronUp, Calendar, Search, SlidersHorizontal
} from "lucide-react";
import * as XLSX from "xlsx";
import { Quiz, Question, Attempt, DashboardStats, User } from "../types";
import { collection, query, where, getDocs, doc, setDoc, getDoc, updateDoc, deleteDoc } from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";
import firebaseConfig from "../../firebase-applet-config.json";

const FIRESTORE_RULES_CONTENT = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // Global Safety Net - Default Deny Catch-All
    match /{document=**} {
      allow read, write: if false;
    }

    // --- REUSABLE GLOBAL HELPERS ---

    function isSignedIn() {
      return request.auth != null;
    }

    // Checking if authenticated session is the shared student account
    function isStudent() {
      return isSignedIn() && (
        request.auth.uid == 'wQ8d7BKECWSYG1hGkfZcCAnjnav1' ||
        ('email' in request.auth.token && request.auth.token.email == 'student@quiz.com')
      );
    }

    // Static Admin Check: Perfect for list queries without DB read overhead
    function isStaticAdmin() {
      return isSignedIn() && (
        request.auth.uid == 'xP4JqT1WVAdZpuoiJN7g3V450Ij1' || 
        ('email' in request.auth.token && (
          request.auth.token.email == 'admin@y.com' ||
          request.auth.token.email == 'harisjamal2k18@gmail.com'
        ))
      );
    }

    // Dynamic Database Admin Check: safe for O(1) single-document writes/reads
    function isDbAdmin() {
      return isStaticAdmin() || (
        exists(/databases/\$(database)/documents/users/\$(request.auth.uid)) && 
        get(/databases/\$(database)/documents/users/\$(request.auth.uid)).data.role == 'admin'
      );
    }

    function isOwner(userId) {
      return isSignedIn() && request.auth.uid == userId;
    }

    function isValidId(id) {
      return id is string && id.size() <= 128 && id.matches('^[a-zA-Z0-9_\\\\-]+$');
    }

    function incoming() {
      return request.resource.data;
    }

    function existing() {
      return resource.data;
    }

    // --- VALIDATION SCHEMAS ---

    // User Validation
    function isValidUser(data) {
      return data.keys().hasAll(['id', 'name', 'email', 'role', 'createdAt'])
        && (data.keys().size() == 5 || (data.keys().size() == 6 && data.keys().hasAll(['class'])))
        && data.id is string && data.id.size() <= 128
        && data.name is string && data.name.size() <= 200
        && data.email is string && data.email.size() <= 200
        && data.role in ['admin', 'student']
        && (!data.keys().hasAll(['class']) || (data['class'] is string && data['class'].size() <= 100))
        && data.createdAt is string;
    }

    // Quiz Validation
    function isValidQuiz(data) {
      return data.keys().hasAll(['id', 'title', 'description', 'instructions', 'category', 'duration', 'status', 'questions', 'attemptsCount', 'avgScore', 'createdAt'])
        && data.id is string && data.id.size() <= 128
        && data.title is string && data.title.size() <= 300
        && data.description is string && data.description.size() <= 2000
        && data.instructions is string && data.instructions.size() <= 2000
        && data.category is string && data.category.size() <= 100
        && data.duration is int
        && data.status in ['published', 'draft']
        && data.questions is list
        && data.attemptsCount is int
        && data.avgScore is number
        && data.createdAt is string;
    }

    // Attempt Validation
    function isValidAttempt(data) {
      return data.keys().hasAll(['id', 'quizId', 'quizTitle', 'studentId', 'studentName', 'studentEmail', 'answers', 'score', 'totalPoints', 'totalQuestions', 'percentage', 'submittedAt', 'timeTaken'])
        && data.id is string && data.id.size() <= 128
        && data.quizId is string && data.quizId.size() <= 128
        && data.quizTitle is string && data.quizTitle.size() <= 300
        && data.studentId is string && data.studentId.size() <= 128
        && data.studentName is string && data.studentName.size() <= 200
        && data.studentEmail is string && data.studentEmail.size() <= 200
        && data.answers is map
        && data.score is int
        && data.totalPoints is int
        && data.totalQuestions is int
        && data.percentage is number
        && data.submittedAt is string
        && data.timeTaken is int;
    }

    // --- FIREBASE COLLECTIONS DEFINITIONS ---

    // Users Collection Rule Matcher
    match /users/{userId} {
      allow get: if isSignedIn() && (isOwner(userId) || isStudent() || isDbAdmin());
      allow list: if isSignedIn() && isStaticAdmin();
      allow create: if isSignedIn() && (isOwner(userId) || isStudent()) && isValidUser(incoming());
      allow update: if isSignedIn() && (isOwner(userId) || isStudent()) && isValidUser(incoming()) 
                     && incoming().role == existing().role;
      allow delete: if isSignedIn() && isDbAdmin();
    }

    // Quizzes Collection Rule Matcher
    match /quizzes/{quizId} {
      allow get: if isSignedIn();
      allow list: if isSignedIn() && (isStaticAdmin() || (resource.data.keys().hasAll(['status']) && resource.data.status == 'published'));
      allow create: if isSignedIn() && isDbAdmin() && isValidQuiz(incoming());
      allow update: if isSignedIn() && isDbAdmin() && isValidQuiz(incoming());
      allow delete: if isSignedIn() && isDbAdmin();
    }

    // Quiz Attempts Collection Rule Matcher
    match /attempts/{attemptId} {
      allow get: if isSignedIn() && (isStudent() || isDbAdmin());
      allow list: if isSignedIn() && (isStaticAdmin() || isStudent());
      
      allow create: if isSignedIn() && (isStudent() || incoming().studentId == request.auth.uid) && isValidAttempt(incoming());
      allow update: if isSignedIn() && isDbAdmin();
      allow delete: if isSignedIn() && isDbAdmin();
    }
  }
}`;

interface AdminDashboardProps {
  user: User;
  onLogout: () => void;
  darkMode: boolean;
}

export default function AdminDashboard({ user, onLogout, darkMode }: AdminDashboardProps) {
  // Tabs
  const [activeTab, setActiveTab] = useState<"overview" | "quizzes" | "generator" | "attempts">("overview");

  // State
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [loading, setLoading] = useState(false);
  const [globalError, setGlobalError] = useState("");
  const [globalMessage, setGlobalMessage] = useState("");
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [permissionsErrorOccurred, setPermissionsErrorOccurred] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);

  // Deleting confirmation modal state
  const [quizToDeleteId, setQuizToDeleteId] = useState<string | null>(null);

  // Quiz creation/editing
  const [editingQuiz, setEditingQuiz] = useState<Quiz | null>(null);
  const [selectedQuestion, setSelectedQuestion] = useState<Question | null>(null);

  // AI Generator state
  const [genDocText, setGenDocText] = useState("");
  const [genCount, setGenCount] = useState(5);
  const [generating, setGenerating] = useState(false);
  const [stagedQuestions, setStagedQuestions] = useState<Question[]>([]);
  const [generatorForm, setGeneratorForm] = useState({
    title: "",
    description: "",
    duration: 10,
    category: "General",
    instructions: "Please attempt all questions."
  });

  // Attempt detail modal
  const [selectedAttempt, setSelectedAttempt] = useState<Attempt | null>(null);
  
  // Search state
  const [quizSearch, setQuizSearch] = useState("");
  const [attemptSearch, setAttemptSearch] = useState("");

  // Quiz-wise performance results states
  const [expandedQuizIds, setExpandedQuizIds] = useState<Record<string, boolean>>({});
  const [attemptsByQuiz, setAttemptsByQuiz] = useState<Record<string, Attempt[]>>({});
  const [loadingAttemptsByQuiz, setLoadingAttemptsByQuiz] = useState<Record<string, boolean>>({});

  const fetchAttemptsForQuiz = async (quizId: string) => {
    if (loadingAttemptsByQuiz[quizId]) return;
    setLoadingAttemptsByQuiz(prev => ({ ...prev, [quizId]: true }));
    try {
      const attemptsRef = collection(db, "attempts");
      const q = query(attemptsRef, where("quizId", "==", quizId));
      const snap = await getDocs(q).catch(err => {
        handleFirestoreError(err, OperationType.LIST, `attempts (quizId: ${quizId})`);
      });
      const fetched: Attempt[] = [];
      if (snap) {
        snap.forEach(docSnap => {
          fetched.push(docSnap.data() as Attempt);
        });
      }
      fetched.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
      
      setAttemptsByQuiz(prev => ({ ...prev, [quizId]: fetched }));
    } catch (err: any) {
      console.warn("Failed to fetch custom quiz-wise attempts, utilizing local cache fallback:", err.message);
      const fullCachedAttempts: Attempt[] = JSON.parse(localStorage.getItem("cache_all_attempts") || "[]");
      const related = fullCachedAttempts.filter(x => x.quizId === quizId);
      setAttemptsByQuiz(prev => ({ ...prev, [quizId]: related }));
    } finally {
      setLoadingAttemptsByQuiz(prev => ({ ...prev, [quizId]: false }));
    }
  };

  const toggleQuizExpansion = async (quizId: string) => {
    const isNowExpanded = !expandedQuizIds[quizId];
    setExpandedQuizIds(prev => ({ ...prev, [quizId]: isNowExpanded }));
    if (isNowExpanded && !attemptsByQuiz[quizId]) {
      await fetchAttemptsForQuiz(quizId);
    }
  };

  // Export a specific quiz's attempts list to Excel (native XLSX binary file)
  const handleExportQuizExcel = (quizTitle: string, quizAttempts: Attempt[]) => {
    const dataRows = quizAttempts.map(att => {
      const formattedDate = new Date(att.submittedAt).toLocaleString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
      const minutes = Math.floor(att.timeTaken / 60);
      const seconds = att.timeTaken % 60;
      const timeStr = `${minutes} min ${seconds} sec`;
      const passStatus = att.percentage >= 50 ? "Pass" : "Fail";

      return {
        "Student": att.studentName,
        "Email": att.studentEmail,
        "Marks Obtained": att.score,
        "Total Marks": att.totalMarks || att.totalPoints,
        "Percentage": `${att.percentage}%`,
        "Submitted On": formattedDate,
        "Time Taken": timeStr,
        "Status": passStatus
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(dataRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Results");

    // Clean title for file name
    const safeTitle = quizTitle.trim().replace(/[^a-zA-Z0-9]/g, "_").replace(/__+/g, "_");
    XLSX.writeFile(workbook, `${safeTitle}.xlsx`);
  };

  // Export current student attempts report directly to CSV (fully formatting & Excel compatible)
  const handleExport = () => {
    // Byte Order Mark (BOM) for Excel UTF-8 display compatibility
    let csvContent = "\uFEFF";
    csvContent += "Attempt ID,Quiz Title,Student Name,Student Email,Marks Secured,Total Marks,Percentage,Submitted Date & Time,Time Taken (seconds)\n";

    attempts.forEach((att: Attempt) => {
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

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "quiz_attempts_report.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Fetch initial data
  const fetchData = async () => {
    setLoading(true);
    try {
      // 1. Quizzes
      const quizzesRef = collection(db, "quizzes");
      const quizzesSnap = await getDocs(quizzesRef).catch(err => {
        handleFirestoreError(err, OperationType.LIST, "quizzes");
      });
      const fetchedQuizzes: Quiz[] = [];
      if (quizzesSnap) {
        quizzesSnap.forEach(snap => {
          const q = snap.data() as Quiz;
          const qId = (q.id || "").toLowerCase();
          const qTitle = (q.title || "").toLowerCase();
          if (qId !== "q_1" && qId !== "q_2" && !qTitle.includes("cybersecurity") && !qTitle.includes("react hooks") && !qTitle.includes("virtual dom")) {
            fetchedQuizzes.push(q);
          }
        });
      }

      // 2. Attempts
      const attemptsRef = collection(db, "attempts");
      const attemptsSnap = await getDocs(attemptsRef).catch(err => {
        handleFirestoreError(err, OperationType.LIST, "attempts");
      });
      const fetchedAttempts: Attempt[] = [];
      if (attemptsSnap) {
        attemptsSnap.forEach(snap => {
          const a = snap.data() as Attempt;
          const aId = (a.quizId || "").toLowerCase();
          const aTitle = (a.quizTitle || "").toLowerCase();
          if (aId !== "q_1" && aId !== "q_2" && !aTitle.includes("cybersecurity") && !aTitle.includes("react hooks") && !aTitle.includes("virtual dom")) {
            fetchedAttempts.push(a);
          }
        });
      }

      // 3. Students
      const usersRef = collection(db, "users");
      const usersSnap = await getDocs(usersRef).catch(err => {
        handleFirestoreError(err, OperationType.LIST, "users");
      });
      const fetchedUsers: User[] = [];
      if (usersSnap) {
        usersSnap.forEach(snap => {
          fetchedUsers.push(snap.data() as User);
        });
      }

      fetchedQuizzes.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      fetchedAttempts.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

      // Save cache
      localStorage.setItem("cache_quizzes", JSON.stringify(fetchedQuizzes));
      localStorage.setItem("cache_all_attempts", JSON.stringify(fetchedAttempts));
      if (fetchedUsers.length > 0) {
        localStorage.setItem("cache_users", JSON.stringify(fetchedUsers));
      }

      const activeQuizzes = (fetchedQuizzes.length > 0 ? fetchedQuizzes : (JSON.parse(localStorage.getItem("cache_quizzes") || "[]") as Quiz[]))
        .filter((q: any) => {
          const qId = (q.id || "").toLowerCase();
          const qTitle = (q.title || "").toLowerCase();
          return qId !== "q_1" && qId !== "q_2" && !qTitle.includes("cybersecurity") && !qTitle.includes("react hooks") && !qTitle.includes("virtual dom");
        });
      const activeAttempts = (fetchedAttempts.length > 0 ? fetchedAttempts : (JSON.parse(localStorage.getItem("cache_all_attempts") || "[]") as Attempt[]))
        .filter((a: any) => {
          const aId = (a.quizId || "").toLowerCase();
          const aTitle = (a.quizTitle || "").toLowerCase();
          return aId !== "q_1" && aId !== "q_2" && !aTitle.includes("cybersecurity") && !aTitle.includes("react hooks") && !aTitle.includes("virtual dom");
        });
      const activeUsers = fetchedUsers.length > 0 ? fetchedUsers : JSON.parse(localStorage.getItem("cache_users") || "[]");

      // 4. Compute metrics
      const totalQuizzes = activeQuizzes.length;
      const totalStudents = activeUsers.filter((u: any) => u.role === "student").length || 3;
      const totalAttempts = activeAttempts.length;

      const totalPercentageSum = activeAttempts.reduce((acc: number, curr: any) => acc + curr.percentage, 0);
      const avgScore = totalAttempts > 0 ? parseFloat((totalPercentageSum / totalAttempts).toFixed(1)) : 0;

      // Category map
      const categoryMap: Record<string, number> = {};
      activeQuizzes.forEach((q: any) => {
        const cat = q.category || "General";
        categoryMap[cat] = (categoryMap[cat] || 0) + 1;
      });
      const categoryDistribution = Object.entries(categoryMap).map(([category, count]) => ({
        category,
        count
      }));

      // Performance map
      const quizPerformance = activeQuizzes.map((q: any) => {
        const related = activeAttempts.filter((a: any) => a.quizId === q.id);
        const avg = related.length > 0
          ? parseFloat((related.reduce((acc: number, curr: any) => acc + curr.percentage, 0) / related.length).toFixed(1))
          : 0;
        return {
          title: q.title,
          avgScore: avg,
          attempts: related.length
        };
      });

      setStats({
        totalQuizzes,
        totalStudents,
        totalAttempts,
        avgScore,
        categoryDistribution,
        quizPerformance
      });

      setQuizzes(activeQuizzes);
      setAttempts(activeAttempts);
    } catch (err: any) {
      console.warn("Analytics operating in offline sandbox mode:", err.message);
      const localQuizzes = (JSON.parse(localStorage.getItem("cache_quizzes") || "[]") as Quiz[])
        .filter((q: any) => {
          const qId = (q.id || "").toLowerCase();
          const qTitle = (q.title || "").toLowerCase();
          return qId !== "q_1" && qId !== "q_2" && !qTitle.includes("cybersecurity") && !qTitle.includes("react hooks") && !qTitle.includes("virtual dom");
        });
      const localAttempts = (JSON.parse(localStorage.getItem("cache_all_attempts") || "[]") as Attempt[])
        .filter((a: any) => {
          const aId = (a.quizId || "").toLowerCase();
          const aTitle = (a.quizTitle || "").toLowerCase();
          return aId !== "q_1" && aId !== "q_2" && !aTitle.includes("cybersecurity") && !aTitle.includes("react hooks") && !aTitle.includes("virtual dom");
        });
      const localUsers = JSON.parse(localStorage.getItem("cache_users") || "[]");

      const totalQuizzes = localQuizzes.length;
      const totalStudents = localUsers.filter((u: any) => u.role === "student").length || 3;
      const totalAttempts = localAttempts.length;

      const totalPercentageSum = localAttempts.reduce((acc: number, curr: any) => acc + curr.percentage, 0);
      const avgScore = totalAttempts > 0 ? parseFloat((totalPercentageSum / totalAttempts).toFixed(1)) : 0;

      // Category map
      const categoryMap: Record<string, number> = {};
      localQuizzes.forEach((q: any) => {
        const cat = q.category || "General";
        categoryMap[cat] = (categoryMap[cat] || 0) + 1;
      });
      const categoryDistribution = Object.entries(categoryMap).map(([category, count]) => ({
        category,
        count
      }));

      // Performance map
      const quizPerformance = localQuizzes.map((q: any) => {
        const related = localAttempts.filter((a: any) => a.quizId === q.id);
        const avg = related.length > 0
          ? parseFloat((related.reduce((acc: number, curr: any) => acc + curr.percentage, 0) / related.length).toFixed(1))
          : 0;
        return {
          title: q.title,
          avgScore: avg,
          attempts: related.length
        };
      });

      setStats({
        totalQuizzes,
        totalStudents,
        totalAttempts,
        avgScore,
        categoryDistribution,
        quizPerformance
      });

      setQuizzes(localQuizzes);
      setAttempts(localAttempts);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const triggerNotification = (msg: string, isError = false) => {
    if (isError) {
      let displayMsg = msg;
      let hasInsuffPerms = false;
      try {
        const parsed = JSON.parse(msg);
        if (parsed.error && (parsed.error.toLowerCase().includes("insufficient permissions") || parsed.error.toLowerCase().includes("permission"))) {
          hasInsuffPerms = true;
          displayMsg = `Firestore Permissions error on database '${firebaseConfig.projectId}'. Writes/Reads are restricted. Please configure the Firestore security rules.`;
        } else if (parsed.error) {
          displayMsg = parsed.error;
        }
      } catch (e) {
        if (msg && (msg.toLowerCase().includes("permission") || msg.toLowerCase().includes("insufficient"))) {
          hasInsuffPerms = true;
          displayMsg = `Firestore Permissions error on database '${firebaseConfig.projectId}'. Writes/Reads are restricted. Please configure the Firestore security rules.`;
        }
      }

      if (hasInsuffPerms) {
        setPermissionsErrorOccurred(true);
        setShowRulesModal(true);
      }
      setGlobalError(displayMsg);
      setTimeout(() => setGlobalError(""), 15000);
    } else {
      setGlobalMessage(msg);
      setTimeout(() => setGlobalMessage(""), 5000);
    }
  };

  // --- Duplicate Quiz ---
  const handleDuplicateQuiz = async (id: string) => {
    setLoading(true);
    try {
      const srcDoc = await getDoc(doc(db, "quizzes", id)).catch(err => {
        handleFirestoreError(err, OperationType.GET, `quizzes/${id}`);
      });

      if (!srcDoc || !srcDoc.exists()) {
        throw new Error("Source quiz document not found.");
      }

      const sourceQuiz = srcDoc.data() as Quiz;
      const duplicateId = "q_" + Math.random().toString(36).substring(2, 11);
      const duplicatedQuiz: Quiz = {
        ...sourceQuiz,
        id: duplicateId,
        title: `${sourceQuiz.title} (Copy)`,
        status: "draft",
        attemptsCount: 0,
        avgScore: 0,
        createdAt: new Date().toISOString()
      };

      await setDoc(doc(db, "quizzes", duplicateId), duplicatedQuiz).catch(err => {
        handleFirestoreError(err, OperationType.CREATE, `quizzes/${duplicateId}`);
      });

      triggerNotification("Quiz duplicated successfully as draft.");
      await fetchData();
    } catch (err: any) {
      triggerNotification(err.message, true);
    } finally {
      setLoading(false);
    }
  };

  // --- Delete Quiz Trigger ---
  const handleDeleteQuiz = (id: string) => {
    setQuizToDeleteId(id);
  };

  // --- Confirm and Exec Delete Quiz ---
  const executeDeleteQuiz = async (id: string) => {
    setQuizToDeleteId(null);
    setLoading(true);
    try {
      await deleteDoc(doc(db, "quizzes", id)).catch(err => {
        handleFirestoreError(err, OperationType.DELETE, `quizzes/${id}`);
      });

      // Erase related attempts
      const attemptsQuery = query(collection(db, "attempts"), where("quizId", "==", id));
      const snap = await getDocs(attemptsQuery);
      const batch: Promise<any>[] = [];
      snap.forEach(docSnap => {
        batch.push(deleteDoc(doc(db, "attempts", docSnap.id)));
      });
      await Promise.all(batch);

      triggerNotification("Quiz and its attempts deleted.");
      await fetchData();
    } catch (err: any) {
      triggerNotification(err.message, true);
    } finally {
      setLoading(false);
    }
  };

  // --- Toggle Publish Status ---
  const handleTogglePublish = async (quiz: Quiz) => {
    const updatedStatus = quiz.status === "published" ? "draft" : "published";
    setLoading(true);
    try {
      await updateDoc(doc(db, "quizzes", quiz.id), { status: updatedStatus }).catch(err => {
        handleFirestoreError(err, OperationType.UPDATE, `quizzes/${quiz.id}`);
      });

      triggerNotification(`Quiz successfully set as ${updatedStatus}.`);
      await fetchData();
    } catch (err: any) {
      triggerNotification(err.message, true);
    } finally {
      setLoading(false);
    }
  };

  // --- Save / Update edited quiz ---
  const handleSaveQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQuiz) return;
    if (!editingQuiz.title.trim()) {
      triggerNotification("Quiz Title is required.", true);
      return;
    }

    setLoading(true);
    try {
      const preparedQuiz: Quiz = {
        ...editingQuiz,
        description: editingQuiz.description || "",
        instructions: editingQuiz.instructions || "",
        category: editingQuiz.category || "General",
        attemptsCount: editingQuiz.attemptsCount || 0,
        avgScore: editingQuiz.avgScore || 0,
        createdAt: editingQuiz.createdAt || new Date().toISOString()
      };

      await setDoc(doc(db, "quizzes", editingQuiz.id), preparedQuiz).catch(err => {
        handleFirestoreError(err, OperationType.WRITE, `quizzes/${editingQuiz.id}`);
      });

      triggerNotification(`Quiz "${editingQuiz.title}" successfully saved.`);
      setEditingQuiz(null);
      await fetchData();
    } catch (err: any) {
      triggerNotification(err.message, true);
    } finally {
      setLoading(false);
    }
  };

  // --- AI Gen - File Input Parsing to base64 ---
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check size limit (e.g. 10MB)
    if (file.size > 10 * 1024 * 1024) {
      triggerNotification("File size exceeds 10MB limit.", true);
      return;
    }

    setGenerating(true);
    triggerNotification(`Uploading & analyzing ${file.name} using Gemini 3.5-flash...`);

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64Data = (reader.result as string).split(",")[1];
        const res = await fetch("/api/generate-quiz", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileBase64: base64Data,
            mimeType: file.type || "application/octet-stream",
            generateCount: genCount
          })
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "AI quiz generation parsing failed.");

        if (data.questions && data.questions.length > 0) {
          setStagedQuestions(data.questions);
          setGeneratorForm({
            ...generatorForm,
            title: `AI Generated Quiz: ${file.name.split(".")[0]}`,
            description: `Auto-generated from document ${file.name}.`
          });
          triggerNotification(`Successfully synthesized ${data.questions.length} questions! Review below.`);
        } else {
          throw new Error("No structured questions returned.");
        }
      } catch (err: any) {
        triggerNotification(err.message, true);
      } finally {
        setGenerating(false);
      }
    };
    reader.readAsDataURL(file);
  };

  // --- AI Gen - Text Paste Submit ---
  const handleGenerateFromText = async () => {
    if (!genDocText.trim()) {
      triggerNotification("Please paste some text content or upload a document first.", true);
      return;
    }

    setGenerating(true);
    triggerNotification("Processing pasted textbook context via Gemini AI...");
    try {
      const response = await fetch("/api/generate-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          docText: genDocText,
          generateCount: genCount
        })
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed AI synthesis.");

      if (data.questions && data.questions.length > 0) {
        setStagedQuestions(data.questions);
        setGeneratorForm({
          ...generatorForm,
          title: "AI Generated Concept Challenge",
          description: "Synthesized from textbook snippet copy."
        });
        triggerNotification(`Generated ${data.questions.length} questions! Review staged buffer.`);
      } else {
        throw new Error("Empty quiz response returned.");
      }
    } catch (err: any) {
      triggerNotification(err.message, true);
    } finally {
      setGenerating(false);
    }
  };

  // --- AI Gen - Edit staged Questions directly ---
  const changeStagedQuestionText = (index: number, text: string) => {
    const updated = [...stagedQuestions];
    updated[index].questionText = text;
    setStagedQuestions(updated);
  };

  const changeStagedQuestionAnswer = (index: number, val: string) => {
    const updated = [...stagedQuestions];
    updated[index].correctAnswer = val;
    setStagedQuestions(updated);
  };

  const deleteStagedQuestion = (index: number) => {
    const updated = stagedQuestions.filter((_, i) => i !== index);
    setStagedQuestions(updated);
  };

  const handlePublishStagedQuiz = async () => {
    if (stagedQuestions.length === 0) {
      triggerNotification("No questions in buffer.", true);
      return;
    }
    setLoading(true);
    try {
      const generatedQuizId = "q_" + Math.random().toString(36).substring(2, 11);
      const payload: Quiz = {
        id: generatedQuizId,
        title: generatorForm.title || "AI Generated Unit Quiz",
        description: generatorForm.description || "Synthesized dynamically via Gemini AI.",
        instructions: generatorForm.instructions || "",
        category: generatorForm.category || "General",
        duration: Number(generatorForm.duration) || 10,
        status: "published" as const, // directly publish
        questions: stagedQuestions,
        attemptsCount: 0,
        avgScore: 0,
        createdAt: new Date().toISOString()
      };

      await setDoc(doc(db, "quizzes", generatedQuizId), payload).catch((err) => {
        handleFirestoreError(err, OperationType.CREATE, `quizzes/${generatedQuizId}`);
      });

      triggerNotification("Successfully published AI Quiz!");
      // Reset
      setStagedQuestions([]);
      setGenDocText("");
      setActiveTab("quizzes");
      await fetchData();
    } catch (err: any) {
      triggerNotification(err.message, true);
    } finally {
      setLoading(false);
    }
  };

  // --- Manual Quiz Question Helpers ---
  const createNewQuestion = (type: "mcq" | "true_false" | "fill_blank" | "short_answer") => {
    if (!editingQuiz) return;
    const newQ: Question = {
      id: "q_man_" + Math.random().toString(36).substr(2, 9),
      type,
      questionText: `Sample Question for type ${type}`,
      correctAnswer: type === "true_false" ? "True" : "Correct Answer",
      points: 10,
      options: type === "mcq" ? ["Choice A", "Choice B", "Choice C", "Choice D"] : type === "true_false" ? ["True", "False"] : undefined
    };

    setEditingQuiz({
      ...editingQuiz,
      questions: [...editingQuiz.questions, newQ]
    });
    setSelectedQuestion(newQ);
  };

  // Filters
  const filteredQuizzes = quizzes.filter(q => 
    q.title.toLowerCase().includes(quizSearch.toLowerCase()) ||
    q.category.toLowerCase().includes(quizSearch.toLowerCase())
  );

  const filteredAttempts = attempts.filter(att => 
    att.studentName.toLowerCase().includes(attemptSearch.toLowerCase()) ||
    att.quizTitle.toLowerCase().includes(attemptSearch.toLowerCase()) ||
    att.studentEmail.toLowerCase().includes(attemptSearch.toLowerCase())
  );

  return (
    <div className={`min-h-screen font-sans flex flex-col md:flex-row transition-colors duration-300 ${
      darkMode ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900"
    }`}>
      {/* Sidebar Command Center */}
      <aside className={`w-full md:w-64 shrink-0 flex flex-col border-b md:border-b-0 md:border-r p-6 justify-between transition-all ${
        darkMode ? "bg-slate-900/60 border-slate-800" : "bg-white border-slate-200"
      }`}>
        <div className="space-y-8">
          {/* Logo brand */}
          <div className="flex items-center space-x-3">
            <div className="bg-gradient-to-tr from-indigo-500 to-violet-600 text-white p-2 rounded-xl shadow-lg shadow-indigo-500/20">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-lg leading-none tracking-tight">Computer Quiz</h2>
              <span className="text-[10px] uppercase font-mono tracking-widest text-indigo-400 font-bold">Admin Panel</span>
            </div>
          </div>

          {/* Current profile info */}
          <div className={`p-4 rounded-2xl flex items-center space-x-3 border ${
            darkMode ? "bg-slate-950/50 border-slate-800" : "bg-slate-50 border-slate-200"
          }`}>
            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-indigo-550 to-violet-600 text-white font-bold flex items-center justify-center text-sm shadow">
              {user.name.charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold truncate">{user.name}</p>
              <p className="text-[10px] text-slate-500 truncate font-mono">{user.email}</p>
            </div>
          </div>

          {/* Nav list */}
          <nav className="space-y-1.5">
            <button
              onClick={() => { setActiveTab("overview"); setEditingQuiz(null); }}
              className={`w-full flex items-center space-x-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                activeTab === "overview" && !editingQuiz
                  ? "bg-indigo-650 text-white bg-gradient-to-r from-indigo-600 to-violet-600 shadow-lg shadow-indigo-600/20 font-bold"
                  : darkMode ? "hover:bg-slate-800/80 text-slate-350" : "hover:bg-slate-100 text-slate-600"
              }`}
            >
              <BarChart4 className="w-4.5 h-4.5" />
              <span>Dashboard Analytics</span>
            </button>

            <button
              onClick={() => { setActiveTab("quizzes"); setEditingQuiz(null); }}
              className={`w-full flex items-center space-x-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                activeTab === "quizzes" || editingQuiz
                  ? "bg-indigo-650 text-white bg-gradient-to-r from-indigo-600 to-violet-600 shadow-lg shadow-indigo-600/20 font-bold"
                  : darkMode ? "hover:bg-slate-800/80 text-slate-355" : "hover:bg-slate-100 text-slate-600"
              }`}
            >
              <BookOpen className="w-4.5 h-4.5" />
              <span>Manage Quizzes</span>
            </button>

            <button
              onClick={() => { setActiveTab("generator"); setEditingQuiz(null); }}
              className={`w-full flex items-center space-x-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                activeTab === "generator" && !editingQuiz
                  ? "bg-indigo-650 text-white bg-gradient-to-r from-indigo-600 to-violet-600 shadow-lg shadow-indigo-600/20 font-bold"
                  : darkMode ? "hover:bg-slate-800/80 text-slate-350" : "hover:bg-slate-100 text-slate-600"
              }`}
            >
              <Sparkles className="w-4.5 h-4.5 text-indigo-400 group-hover:scale-105" />
              <span>AI Quiz Generator</span>
            </button>

            <button
              onClick={() => { setActiveTab("attempts"); setEditingQuiz(null); }}
              className={`w-full flex items-center space-x-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                activeTab === "attempts" && !editingQuiz
                  ? "bg-indigo-650 text-white bg-gradient-to-r from-indigo-600 to-violet-600 shadow-lg shadow-indigo-600/20 font-bold"
                  : darkMode ? "hover:bg-slate-800/80 text-slate-350" : "hover:bg-slate-100 text-slate-600"
              }`}
            >
              <ClipboardCheck className="w-4.5 h-4.5" />
              <span>Student Attempts</span>
            </button>
          </nav>
        </div>

        <div className="mt-8 pt-4 border-t border-slate-800">
          <button
            onClick={onLogout}
            className={`w-full py-2.5 rounded-xl text-xs font-semibold text-center border transition-all ${
              darkMode ? "border-slate-800 bg-slate-950 text-slate-400 hover:bg-slate-900" : "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Logout
          </button>
        </div>
      </aside>

      {/* Main Panel Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        {/* Banner Headers */}
        <header className={`p-6 border-b flex flex-col md:flex-row justify-between items-start md:items-center gap-4 ${
          darkMode ? "border-slate-800 bg-slate-900/10" : "border-slate-200 bg-white"
        }`}>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Admin</h1>
          </div>

          <div className="flex items-center space-x-3 w-full md:w-auto">
            {activeTab === "overview" && (
              <button
                onClick={fetchData}
                disabled={loading}
                className={`flex items-center space-x-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  darkMode ? "bg-slate-900 border-slate-800 text-slate-350 hover:bg-slate-800" : "bg-white border-slate-200 text-slate-650 hover:bg-slate-100"
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-indigo-500" : ""}`} />
                <span>Sync Data</span>
              </button>
            )}

            <button
              onClick={() => setShowRulesModal(true)}
              className={`flex items-center space-x-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                permissionsErrorOccurred
                  ? "bg-red-500/10 hover:bg-red-500/20 text-red-500 border-red-500/20"
                  : "bg-amber-500/10 hover:bg-amber-500/20 text-amber-500 border-amber-500/25"
              }`}
            >
              <Shield className={`w-3.5 h-3.5 ${permissionsErrorOccurred ? "animate-pulse" : ""}`} />
              <span>GCP Rules Setup Guide</span>
            </button>

            <button
              onClick={() => {
                setEditingQuiz({
                  id: "q_man_" + Math.random().toString(36).substr(2, 9),
                  title: "Blank Manual Quiz Template",
                  description: "Insert descriptions concerning targets here.",
                  instructions: "Complete all questions before expiration.",
                  category: "General",
                  duration: 15,
                  status: "draft",
                  questions: [],
                  attemptsCount: 0,
                  avgScore: 0,
                  createdAt: new Date().toISOString()
                });
              }}
              className="flex items-center space-x-1.5 px-4.5 py-2.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-semibold text-xs rounded-xl shadow-lg shadow-indigo-600/10 active:scale-95 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Quiz Manually</span>
            </button>
          </div>
        </header>

        {/* Global Notifications */}
        {globalError && (
          <div className="mx-6 mt-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-sm font-semibold">
            {globalError}
          </div>
        )}
        {globalMessage && (
          <div className="mx-6 mt-6 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm font-semibold">
            {globalMessage}
          </div>
        )}

        {/* View Core Controller */}
        <div className="p-6 space-y-6 flex-grow col-span-1 animate-fadeIn">
          {/* 1. QUIZ EDITOR INTERFACE */}
          {editingQuiz ? (
          <div className={`p-6 rounded-3xl border transition-all ${
            darkMode ? "bg-slate-900/30 border-slate-800" : "bg-white border-slate-150-shadow-slate-100"
          }`}>
            <div className="flex justify-between items-center mb-6 pb-4 border-b border-slate-800">
              <div className="flex items-center space-x-2">
                <BookOpen className="w-5 h-5 text-indigo-500" />
                <h2 className="font-bold text-xl">Sculpt Quiz Blueprint</h2>
              </div>
                <button
                  type="button"
                  onClick={() => setEditingQuiz(null)}
                  className="p-1 rounded-lg hover:bg-slate-800/40 text-slate-400"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveQuiz} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-450 mb-1.5 font-bold">Quiz Title</label>
                    <input
                      type="text"
                      required
                      value={editingQuiz.title}
                      onChange={(e) => setEditingQuiz({ ...editingQuiz, title: e.target.value })}
                      placeholder="Enter quiz title..."
                      className={`w-full px-4 py-2.5 rounded-xl border outline-none text-sm transition-all ${
                        darkMode ? "bg-slate-950 border-slate-800 text-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30" : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900 focus:ring-1 focus:ring-indigo-550/30"
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-450 mb-1.5 font-bold">Category Badge / Field</label>
                    <input
                      type="text"
                      required
                      value={editingQuiz.category}
                      onChange={(e) => setEditingQuiz({ ...editingQuiz, category: e.target.value })}
                      placeholder="e.g. Cybersecurity, React, General"
                      className={`w-full px-4 py-2.5 rounded-xl border outline-none text-sm transition-all ${
                        darkMode ? "bg-slate-950 border-slate-800 text-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30" : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900 focus:ring-1 focus:ring-indigo-550/30"
                      }`}
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-450 mb-1.5 font-bold">Short Catchy Description</label>
                    <textarea
                      rows={2}
                      value={editingQuiz.description}
                      onChange={(e) => setEditingQuiz({ ...editingQuiz, description: e.target.value })}
                      placeholder="Quick summary regarding targeted learning achievements..."
                      className={`w-full px-4 py-2.5 rounded-xl border outline-none text-sm transition-all ${
                        darkMode ? "bg-slate-950 border-slate-800 text-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 font-sans" : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900 focus:ring-1 focus:ring-indigo-550/30"
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-450 mb-1.5 font-bold">Countdown Timer Duration (Minutes)</label>
                    <input
                      type="number"
                      required
                      min={1}
                      value={editingQuiz.duration}
                      onChange={(e) => setEditingQuiz({ ...editingQuiz, duration: Math.max(1, Number(e.target.value)) })}
                      placeholder="Duration in minutes..."
                      className={`w-full px-4 py-2.5 rounded-xl border outline-none text-sm transition-all ${
                        darkMode ? "bg-slate-950 border-slate-800 text-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 font-mono" : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900 focus:ring-1 focus:ring-indigo-550/30"
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-450 mb-1.5 font-bold">Draft Status Selection</label>
                    <select
                      value={editingQuiz.status}
                      onChange={(e) => setEditingQuiz({ ...editingQuiz, status: e.target.value as "published" | "draft" })}
                      className={`w-full px-4 py-3 rounded-xl border outline-none text-sm transition-all ${
                        darkMode ? "bg-slate-950 border-slate-800 text-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30" : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900 focus:ring-1 focus:ring-indigo-550/30"
                      }`}
                    >
                      <option value="draft">Draft - Hidden from Student Dashboard</option>
                      <option value="published">Published - Live & taking attempts</option>
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-450 mb-1.5 font-bold">Quiz Instructions</label>
                    <textarea
                      rows={2}
                      value={editingQuiz.instructions}
                      onChange={(e) => setEditingQuiz({ ...editingQuiz, instructions: e.target.value })}
                      placeholder="Write instructions show before launching clock..."
                      className={`w-full px-4 py-2.5 rounded-xl border outline-none text-sm transition-all ${
                        darkMode ? "bg-slate-950 border-slate-800 text-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 font-sans" : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900 focus:ring-1 focus:ring-indigo-550/30"
                      }`}
                    />
                  </div>
                </div>

                {/* Question Section */}
                <div className="pt-6 border-t border-slate-800/80">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-4">
                    <div>
                      <h3 className="font-bold text-lg">Build Questions ({editingQuiz.questions.length})</h3>
                      <p className="text-xs text-slate-500 font-mono">Create Multiple Question modules cleanly</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => createNewQuestion("mcq")}
                        className="px-3 py-1.5 bg-slate-900 border border-slate-800 hover:bg-slate-800 hover:border-slate-700 text-slate-300 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all"
                      >
                        + Multiple Choice (MCQ)
                      </button>
                      <button
                        type="button"
                        onClick={() => createNewQuestion("true_false")}
                        className="px-3 py-1.5 bg-slate-900 border border-slate-800 hover:bg-slate-800 hover:border-slate-700 text-slate-300 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all"
                      >
                        + True / False
                      </button>
                      <button
                        type="button"
                        onClick={() => createNewQuestion("fill_blank")}
                        className="px-3 py-1.5 bg-slate-900 border border-slate-800 hover:bg-slate-800 hover:border-slate-700 text-slate-300 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all"
                      >
                        + Fill In Blank
                      </button>
                      <button
                        type="button"
                        onClick={() => createNewQuestion("short_answer")}
                        className="px-3 py-1.5 bg-slate-900 border border-slate-800 hover:bg-slate-800 hover:border-slate-700 text-slate-300 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all"
                      >
                        + Short Answer
                      </button>
                    </div>
                  </div>

                  {editingQuiz.questions.length === 0 ? (
                    <div className="text-center py-10 rounded-2xl bg-slate-950/20 border-2 border-dashed border-slate-800/80">
                      <HelpCircle className="w-8 h-8 text-slate-650 mx-auto mb-2 animate-bounce" />
                      <p className="text-sm font-semibold text-slate-400">This template contains no questions yet.</p>
                      <p className="text-xs text-slate-650 mt-1">Select one of the structural question constructors above to configure.</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {editingQuiz.questions.map((q, idx) => (
                        <div
                          key={q.id}
                          className={`p-5 rounded-2xl border transition-all ${
                            selectedQuestion?.id === q.id
                              ? "bg-indigo-500/5 border-indigo-500/80 shadow-md shadow-indigo-500/5"
                              : darkMode ? "bg-slate-950/60 border-slate-800 hover:border-slate-750" : "bg-slate-50 border-slate-100 hover:border-slate-200"
                          }`}
                        >
                          <div className="flex justify-between items-start gap-4 mb-3">
                            <div className="flex items-center space-x-2">
                              <span className="w-6 h-6 rounded-lg bg-indigo-500/10 text-indigo-450 font-bold flex items-center justify-center text-xs font-mono">
                                {idx + 1}
                              </span>
                              <span className="text-[10px] uppercase font-mono tracking-wider font-bold bg-slate-800 px-2.5 py-0.5 rounded-full text-slate-400 border border-slate-700">
                                {q.type === "mcq" ? "MCQ" : q.type === "true_false" ? "True / False" : q.type === "fill_blank" ? "Fill Blank" : "Short Answer"}
                              </span>
                            </div>

                            <div className="flex items-center space-x-2">
                              <button
                                type="button"
                                onClick={() => setSelectedQuestion(selectedQuestion?.id === q.id ? null : q)}
                                className={`px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                                  selectedQuestion?.id === q.id
                                    ? "bg-indigo-600 text-white hover:bg-indigo-550"
                                    : "bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-300"
                                }`}
                              >
                                {selectedQuestion?.id === q.id ? "Minimize Mode" : "Tune / Configure Options"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const filtered = editingQuiz.questions.filter((item) => item.id !== q.id);
                                  setEditingQuiz({ ...editingQuiz, questions: filtered });
                                  if (selectedQuestion?.id === q.id) setSelectedQuestion(null);
                                }}
                                className="p-1.5 hover:bg-slate-800 rounded-lg text-red-500 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Quick question editing wording */}
                          <div className="space-y-3">
                            <input
                              type="text"
                              value={q.questionText}
                              onChange={(e) => {
                                const updated = [...editingQuiz.questions];
                                updated[idx].questionText = e.target.value;
                                setEditingQuiz({ ...editingQuiz, questions: updated });
                              }}
                              placeholder="Enter question text description here..."
                              className={`w-full px-4 py-2 rounded-xl text-xs outline-none border focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 transition-all ${
                                darkMode ? "bg-slate-950 border-slate-900 text-slate-100" : "bg-white border-slate-200 text-slate-900"
                              }`}
                            />

                            {/* TUNING ACCORDION SCREEN */}
                            {selectedQuestion?.id === q.id && (
                              <div className="p-4 mt-3 rounded-xl bg-slate-950/80 border border-slate-800/80 space-y-4 animate-fadeIn">
                                {/* Type Option Items editor */}
                                {q.type === "mcq" && q.options && (
                                  <div className="space-y-2">
                                    <p className="text-xs font-mono uppercase tracking-widest text-slate-400">Multiple Choice Option Nodes</p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                      {q.options.map((opt, optIdx) => (
                                        <div key={optIdx} className="relative">
                                          <span className="absolute left-3 top-2.5 text-xs font-semibold text-slate-400 font-mono">
                                            {String.fromCharCode(65 + optIdx)}.
                                          </span>
                                          <input
                                            type="text"
                                            value={opt}
                                            onChange={(e) => {
                                              const updated = [...editingQuiz.questions];
                                              const choices = [...(updated[idx].options || [])];
                                              choices[optIdx] = e.target.value;
                                              updated[idx].options = choices;
                                              setEditingQuiz({ ...editingQuiz, questions: updated });
                                            }}
                                            className="w-full pl-8 pr-4 py-2 text-xs rounded-lg bg-slate-900 border border-slate-800 text-slate-100 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30"
                                          />
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  {/* Answer definition selector/input */}
                                  <div>
                                    <p className="text-xs font-mono uppercase tracking-widest text-slate-400 mb-2">Define Correct Answer Target</p>
                                    {q.type === "mcq" && q.options ? (
                                      <select
                                        value={q.correctAnswer}
                                        onChange={(e) => {
                                          const updated = [...editingQuiz.questions];
                                          updated[idx].correctAnswer = e.target.value;
                                          setEditingQuiz({ ...editingQuiz, questions: updated });
                                        }}
                                        className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-100 text-xs text-left"
                                      >
                                        <option value="">-- Choose Choice --</option>
                                        {q.options.map((opt, oIdx) => (
                                          <option key={oIdx} value={opt}>{opt}</option>
                                        ))}
                                      </select>
                                    ) : q.type === "true_false" ? (
                                      <div className="flex space-x-2">
                                        {["True", "False"].map((choice) => (
                                          <button
                                            key={choice}
                                            type="button"
                                            onClick={() => {
                                              const updated = [...editingQuiz.questions];
                                              updated[idx].correctAnswer = choice;
                                              setEditingQuiz({ ...editingQuiz, questions: updated });
                                            }}
                                            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                              q.correctAnswer === choice
                                                ? "bg-indigo-600 border-indigo-500 text-white font-bold"
                                                : "bg-slate-900 border border-slate-800 text-slate-400"
                                            }`}
                                          >
                                            {choice}
                                          </button>
                                        ))}
                                      </div>
                                    ) : (
                                      <input
                                        type="text"
                                        value={q.correctAnswer}
                                        onChange={(e) => {
                                          const updated = [...editingQuiz.questions];
                                          updated[idx].correctAnswer = e.target.value;
                                          setEditingQuiz({ ...editingQuiz, questions: updated });
                                        }}
                                        className="w-full px-4 py-2 text-xs rounded-lg bg-slate-900 border border-slate-800 text-slate-100 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30"
                                        placeholder={q.type === "fill_blank" ? "Enter expected exact match..." : "Describe perfect answer keywords..."}
                                      />
                                    )}
                                  </div>

                                  {/* Point values tuner */}
                                  <div>
                                    <p className="text-xs font-mono uppercase tracking-widest text-slate-400 mb-2">Assign Difficulty Points / Weight</p>
                                    <input
                                      type="number"
                                      value={q.points}
                                      min={1}
                                      onChange={(e) => {
                                        const updated = [...editingQuiz.questions];
                                        updated[idx].points = Math.max(1, Number(e.target.value));
                                        setEditingQuiz({ ...editingQuiz, questions: updated });
                                      }}
                                      className="w-full px-4 py-2 text-xs rounded-lg bg-slate-900 border border-slate-800 text-slate-100 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30"
                                    />
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center space-x-3.5 mt-8 border-t border-slate-800 pt-6">
                  <button
                    type="submit"
                    className="px-6 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-550 hover:to-violet-550 text-white shadow-lg shadow-indigo-650/10 font-bold text-xs active:scale-95 transition-all cursor-pointer"
                  >
                    Save & Standardize Template
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingQuiz(null)}
                    className="px-6 py-3 rounded-xl bg-slate-900 text-slate-400 border border-slate-800 hover:bg-slate-800 hover:text-slate-350 text-xs active:scale-95 transition-all"
                  >
                    Cancel Edit
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <>
              {/* 2. OVERVIEW / DASHBOARD tab */}
              {activeTab === "overview" && (
                <div className="space-y-6 animate-fadeIn">
                  {/* Bento Score overview grids */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className={`p-5 rounded-3xl border ${darkMode ? "bg-slate-900/40 border-slate-800/80 shadow shadow-black" : "bg-white border-slate-200"}`}>
                      <div className="flex justify-between items-center mb-3">
                        <span className="text-xs font-mono uppercase tracking-wider font-semibold text-slate-400">Total Quizzes</span>
                        <div className="p-2.5 bg-indigo-550/10 text-indigo-500 rounded-2xl">
                          <BookOpen className="w-5 h-5" />
                        </div>
                      </div>
                      <p className="text-3xl font-black font-mono leading-none tracking-tight">{stats?.totalQuizzes || 0}</p>
                      <span className="text-[10px] text-slate-500 mt-1.5 block">Managed templates</span>
                    </div>

                    <div className={`p-5 rounded-3xl border ${darkMode ? "bg-slate-900/40 border-slate-805/80 shadow shadow-black" : "bg-white border-slate-200"}`}>
                      <div className="flex justify-between items-center mb-3">
                        <span className="text-xs font-mono uppercase tracking-wider text-slate-450 font-semibold text-slate-400">Total Students</span>
                        <div className="p-2.5 bg-sky-500/10 text-sky-500 rounded-2xl">
                          <Users className="w-5 h-5" />
                        </div>
                      </div>
                      <p className="text-3xl font-black font-mono leading-none tracking-tight">{stats?.totalStudents || 0}</p>
                      <span className="text-[10px] text-slate-500 mt-1.5 block">Signed-up profiles</span>
                    </div>

                    <div className={`p-5 rounded-3xl border ${darkMode ? "bg-slate-900/40 border-slate-805/80 shadow shadow-black" : "bg-white border-slate-200"}`}>
                      <div className="flex justify-between items-center mb-3">
                        <span className="text-xs font-mono uppercase tracking-wider text-slate-450 font-semibold text-slate-400">Total Attempts</span>
                        <div className="p-2.5 bg-emerald-500/10 text-emerald-500 rounded-2xl">
                          <ClipboardCheck className="w-5 h-5" />
                        </div>
                      </div>
                      <p className="text-3xl font-black font-mono leading-none tracking-tight">{stats?.totalAttempts || 0}</p>
                      <span className="text-[10px] text-slate-500 mt-1.5 block">Completed evaluations</span>
                    </div>

                    <div className={`p-5 rounded-3xl border ${darkMode ? "bg-slate-900/40 border-slate-805/80 shadow shadow-black" : "bg-white border-slate-200"}`}>
                      <div className="flex justify-between items-center mb-3">
                        <span className="text-xs font-mono uppercase tracking-wider text-slate-450 font-semibold text-slate-400">Average score</span>
                        <div className="p-2.5 bg-purple-500/10 text-purple-500 rounded-2xl">
                          <BarChart4 className="w-5 h-5" />
                        </div>
                      </div>
                      <p className="text-3xl font-black font-mono leading-none tracking-tight">{stats?.avgScore || 0}%</p>
                      <span className="text-[10px] text-slate-500 mt-1.5 block">System academic norm</span>
                    </div>
                  </div>




                </div>
              )}

              {/* 3. MANAGE QUIZZES tab */}
              {activeTab === "quizzes" && (
                <div className="space-y-6 animate-fadeIn">

                  {/* Catalog Cards listing */}
                  {filteredQuizzes.length === 0 ? (
                    <div className="text-center py-16 rounded-3xl bg-slate-950/20 border-2 border-dashed border-slate-800/80">
                      <HelpCircle className="w-10 h-10 text-slate-650 mx-auto mb-3" />
                      <p className="text-sm font-semibold text-slate-400">No quizzes matched your parameters.</p>
                      <button
                        onClick={() => setQuizSearch("")}
                        className="text-indigo-400 hover:text-indigo-300 text-xs mt-1 underline cursor-pointer font-bold"
                      >
                        Clear search criteria
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {filteredQuizzes.map((quiz) => (
                        <div
                          key={quiz.id}
                          className={`p-5 rounded-3xl border transition-all flex flex-col justify-between ${
                            darkMode ? "bg-slate-900/40 border-slate-808 hover:border-slate-800/95" : "bg-white border-slate-150-shadow-slate-100"
                          }`}
                        >
                          <div>
                            <div className="flex justify-between items-start gap-3.5 mb-3">
                              <span className="px-2.5 py-0.5 text-[9px] font-mono tracking-widest font-black uppercase text-indigo-400 bg-indigo-500/10 rounded-full border border-indigo-500/15">
                                {quiz.category}
                              </span>
                              <div className="flex items-center space-x-1.5">
                                <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold border ${
                                  quiz.status === "published"
                                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                                    : "bg-slate-800 text-slate-400 border-slate-700"
                                }`}>
                                  {quiz.status === "published" ? "LIVE" : "DRAFT"}
                                </span>
                              </div>
                            </div>

                            <h3 className="font-bold text-md leading-snug tracking-tight mb-2.5">{quiz.title}</h3>
                            <p className="text-xs text-slate-550 line-clamp-2 text-slate-400 mb-4">{quiz.description}</p>
                          </div>

                          <div className={`pt-4 border-t border-slate-850/60 mt-4 ${darkMode ? "border-slate-800" : "border-slate-100"}`}>
                            {/* Inner telemetry grids */}
                            <div className="grid grid-cols-3 gap-2.5 mb-4 text-xs font-mono">
                              <div>
                                <span className="text-[10px] text-slate-500 uppercase block tracking-wider">Duration</span>
                                <div className="flex items-center text-xs font-bold text-slate-350 space-x-1 mt-0.5">
                                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                                  <span>{quiz.duration}m</span>
                                </div>
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-500 uppercase block tracking-wider">Pass Avg</span>
                                <p className="text-xs font-bold text-slate-350 mt-0.5">{quiz.avgScore}%</p>
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-500 uppercase block tracking-wider">Attempts</span>
                                <p className="text-xs font-bold text-slate-350 mt-0.5">{quiz.attemptsCount} takers</p>
                              </div>
                            </div>

                            {/* Action buttons list */}
                            <div className="flex flex-wrap items-center gap-1.5 justify-end">
                              <button
                                onClick={() => handleTogglePublish(quiz)}
                                className={`px-3 py-1.5 rounded-lg text-[10px] font-mono tracking-wider font-bold border transition-all ${
                                  quiz.status === "published"
                                    ? "bg-slate-900 border-slate-800 text-slate-400 hover:text-white"
                                    : "bg-emerald-500/10 border-emerald-500/25 hover:bg-emerald-500/20 text-emerald-400"
                                }`}
                                title={quiz.status === "published" ? "Set to Draft" : "Release Quiz Online"}
                              >
                                {quiz.status === "published" ? "UNPUBLISH" : "PUBLISH"}
                              </button>

                              <button
                                onClick={() => handleDuplicateQuiz(quiz.id)}
                                className="p-1.5 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded-lg text-slate-400 transition-all"
                                title="Duplicate Quiz Blueprint"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>

                              <button
                                onClick={() => setEditingQuiz(quiz)}
                                className="p-1.5 bg-slate-900 border border-slate-800 hover:bg-slate-805 rounded-lg text-indigo-400 hover:text-indigo-350 transition-all cursor-pointer"
                                title="Edit Quiz Framework"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>

                              <button
                                onClick={() => handleDeleteQuiz(quiz.id)}
                                className="p-1.5 bg-slate-900 border border-slate-805 hover:bg-red-500/10 rounded-lg text-red-500 transition-all"
                                title="Delete Quiz Record"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 4. AI QUIZ GENERATOR tab */}
              {activeTab === "generator" && (
                <div className="space-y-6 animate-fadeIn">
                  {/* Input Split Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Paste details box */}
                    <div className="lg:col-span-2 space-y-4">
                      <div className={`p-5 rounded-3xl border ${darkMode ? "bg-slate-900/30 border-slate-800" : "bg-white border-slate-200"}`}>
                        <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2 font-bold">Paste Reference Material Details</label>
                        <textarea
                          rows={10}
                          value={genDocText}
                          onChange={(e) => setGenDocText(e.target.value)}
                          placeholder="Paste document extracts, chapter notes, raw paragraphs, or summaries..."
                          className={`w-full p-4 rounded-2xl outline-none text-xs border font-sans leading-relaxed focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 transition-all ${
                            darkMode ? "bg-slate-950 border-slate-850 text-slate-100" : "bg-slate-50 border-slate-200 text-slate-900"
                          }`}
                        />

                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mt-4 select-none">
                          <div className="flex items-center space-x-2">
                            <span className="text-xs text-slate-500 font-mono">Questions Volume Target:</span>
                            <input
                              type="number"
                              min={3}
                              max={50}
                              value={genCount}
                              onChange={(e) => setGenCount(Math.min(50, Math.max(3, Number(e.target.value))))}
                              className="w-16 px-2.5 py-1 text-xs text-center border-b border-indigo-500 font-bold bg-transparent outline-none focus:border-indigo-400 font-mono text-indigo-450 focus:ring-0"
                            />
                          </div>

                          <button
                            onClick={handleGenerateFromText}
                            disabled={generating || !genDocText.trim()}
                            className={`px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-550 hover:to-violet-550 text-white text-xs font-bold shadow-lg shadow-indigo-650/10 active:scale-95 transition-all flex items-center space-x-1 cursor-pointer ${
                              (generating || !genDocText.trim()) ? "opacity-45 cursor-not-allowed" : ""
                            }`}
                          >
                            <Sparkles className="w-4 h-4 text-white" />
                            <span>Run AI Synthesizer</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Drag and Drop uploads */}
                    <div className="space-y-4">
                      <div className={`p-6 rounded-3xl border text-center relative ${
                        darkMode ? "bg-slate-900/30 border-slate-800" : "bg-white border-slate-200"
                      }`}>
                        <div className="h-64 border-2 border-dashed border-slate-805 rounded-2xl flex flex-col items-center justify-center p-4 transition-all hover:bg-indigo-500/5 hover:border-indigo-500/40">
                          <Upload className="w-10 h-10 text-indigo-455 mb-3 animate-bounce" />
                          <h5 className="font-bold text-xs">Drop Lesson Documents Here</h5>
                          <p className="text-[10px] text-slate-500 mt-1 whitespace-pre-line">
                            PDF, DOCX, CSV, TXT, PPTX or Images (OCR)
                            Max file size: 10MB
                          </p>

                          <label className="mt-4 px-4 py-2 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-300 rounded-lg cursor-pointer transition-all active:scale-95">
                            Browse Files
                            <input
                              type="file"
                              accept=".pdf,.docx,.txt,.csv,.pptx,image/*"
                              onChange={handleFileChange}
                              className="hidden"
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* STAGED LIST PREVIEW AREA BEFORE SAVING */}
                  {stagedQuestions.length > 0 && (
                    <div className={`p-6 rounded-3xl border transition-all ${
                      darkMode ? "bg-slate-900/30 border-slate-800" : "bg-white border-slate-150-shadow-slate-100"
                    }`}>
                      <div className="pb-4 border-b border-slate-850 mb-5">
                        <h4 className="font-bold text-md flex items-center space-x-2">
                          <Sparkles className="w-4 h-4 text-indigo-400 animate-pulse" />
                          <span>STAGED GENERATED BLUEPRINT - REVIEW BOARD</span>
                        </h4>
                        <p className="text-xs text-slate-500 mt-0.5">Below questions have been forged dynamically. Inspect, refine choices, delete outliers, and publish.</p>
                      </div>

                      {/* Header staging fields */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 mb-1 font-bold">QUIZ TITLE</label>
                          <input
                            type="text"
                            value={generatorForm.title}
                            onChange={(e) => setGeneratorForm({ ...generatorForm, title: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 mb-1 font-bold">CATEGORY</label>
                          <input
                            type="text"
                            value={generatorForm.category}
                            onChange={(e) => setGeneratorForm({ ...generatorForm, category: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 mb-1 font-bold">TIMER (MINUTES)</label>
                          <input
                            type="number"
                            value={generatorForm.duration}
                            onChange={(e) => setGeneratorForm({ ...generatorForm, duration: Number(e.target.value) })}
                            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 mb-1 font-bold">QUIZ DESCRIPTION</label>
                          <input
                            type="text"
                            value={generatorForm.description}
                            onChange={(e) => setGeneratorForm({ ...generatorForm, description: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                          />
                        </div>
                      </div>

                      {/* Staged review questions */}
                      <div className="space-y-4">
                        {stagedQuestions.map((q, idx) => (
                          <div key={q.id} className="p-4 rounded-2xl bg-slate-950/60 border border-slate-850/80 hover:border-slate-800 transition-all">
                            <div className="flex justify-between items-start gap-4 mb-3">
                              <div className="flex items-center space-x-2">
                                <span className="w-5 h-5 bg-indigo-500/10 text-indigo-400 rounded font-bold flex items-center justify-center text-xs font-mono">{idx + 1}</span>
                                <span className="text-[9px] font-mono uppercase bg-slate-800 text-slate-400 border border-slate-705 px-2.5 py-0.5 rounded-full">{q.type}</span>
                                <span className="text-xs font-mono text-slate-500">{q.points} points</span>
                              </div>
                              <button
                                onClick={() => deleteStagedQuestion(idx)}
                                className="p-1 hover:bg-slate-800 text-red-500 rounded"
                                title="Discard Staged Node"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>

                            <div className="space-y-3">
                              <div>
                                <label className="block text-[9px] font-mono text-slate-500 mb-1 uppercase font-bold">Prompt phrasing</label>
                                <input
                                  type="text"
                                  value={q.questionText}
                                  onChange={(e) => changeStagedQuestionText(idx, e.target.value)}
                                  className="w-full px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
                                />
                              </div>

                              {/* Options summary logs for MCQ */}
                              {q.type === "mcq" && q.options && (
                                <div className="p-3 bg-slate-900/40 rounded-xl space-y-1">
                                  <p className="text-[9px] font-mono text-slate-500 uppercase font-black">Generated options</p>
                                  <div className="grid grid-cols-2 gap-2 text-xs">
                                    {q.options.map((opt, oIdx) => (
                                      <div key={oIdx} className="bg-slate-950 px-2 py-1.5 rounded border border-slate-850/55 truncate">
                                        <span className="font-mono text-slate-500">{String.fromCharCode(65 + oIdx)}. </span>
                                        <span className="text-slate-300">{opt}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              <div>
                                <label className="block text-[9px] font-mono text-slate-500 mb-1 uppercase font-bold">Assert Correct Solution Target</label>
                                <input
                                  type="text"
                                  value={q.correctAnswer}
                                  onChange={(e) => changeStagedQuestionAnswer(idx, e.target.value)}
                                  className="w-full px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="mt-8 pt-5 border-t border-slate-850 flex items-center space-x-3.5 select-none">
                        <button
                          onClick={handlePublishStagedQuiz}
                          className="px-6 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-550 hover:to-violet-550 text-white hover:text-white font-bold text-xs hover:shadow active:scale-[0.98] transition-all cursor-pointer shadow-indigo-600/10"
                        >
                          Accept and Publish Live Challenge
                        </button>
                        <button
                          onClick={() => setStagedQuestions([])}
                          className="px-5 py-3 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-300 font-bold text-xs hover:bg-slate-800 transition-all"
                        >
                          Discard Draft Queue
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 5. STUDENT ATTEMPTS LOGS tab */}
              {activeTab === "attempts" && (
                <div className="space-y-6 animate-fadeIn">
                  {/* Results Top Header */}
                  <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 pb-4 border-b border-slate-850">
                    <div>
                      <h2 className="text-lg font-extrabold tracking-tight select-none">Quiz Performance Reports</h2>
                      <p className="text-xs text-slate-500 mt-1">Each published quiz has its own statistics, attempts logs, and dedicated Excel download.</p>
                    </div>
                  </div>

                  {/* Quizzes list grouped results */}
                  {(() => {
                    const filteredQuizzes = quizzes.filter(q => 
                      q.title.toLowerCase().includes(quizSearch.toLowerCase()) ||
                      q.category.toLowerCase().includes(quizSearch.toLowerCase())
                    );

                    if (filteredQuizzes.length === 0) {
                      return (
                        <div className="text-center py-16 rounded-3xl bg-slate-950/20 border-2 border-dashed border-slate-800/80">
                          <BookOpen className="w-10 h-10 text-slate-600 mx-auto mb-3 animate-pulse" />
                          <p className="text-sm font-semibold text-slate-400">No published quizzes matched your search query.</p>
                        </div>
                      );
                    }

                    return (
                      <div className="space-y-6">
                        {filteredQuizzes.map((quiz) => {
                          const isExpanded = !!expandedQuizIds[quiz.id];
                          const quizAttempts = attemptsByQuiz[quiz.id] || [];
                          const isQuizLoading = !!loadingAttemptsByQuiz[quiz.id];
                          // Display all available attempts, sorted by submission date descending
                          const processedAttempts = [...quizAttempts].sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

                          // Aggregate Stats specifically for this quiz (dynamic if loaded, fallback to static)
                          const totalAttemptsForThisQuiz = quizAttempts.length > 0 ? quizAttempts.length : quiz.attemptsCount || 0;
                          
                          // If attempts have been loaded, compute stats dynamically. Otherwise, show initial stats.
                          const dynamicStats = quizAttempts.length > 0 ? {
                            totalAttempts: quizAttempts.length,
                            highestScore: Math.max(...quizAttempts.map(a => a.score)),
                            lowestScore: Math.min(...quizAttempts.map(a => a.score)),
                            highestPct: Math.max(...quizAttempts.map(a => a.percentage)),
                            lowestPct: Math.min(...quizAttempts.map(a => a.percentage)),
                            avgScore: parseFloat((quizAttempts.reduce((acc, a) => acc + a.score, 0) / quizAttempts.length).toFixed(1)),
                            avgPct: parseFloat((quizAttempts.reduce((acc, a) => acc + a.percentage, 0) / quizAttempts.length).toFixed(1)),
                            totalMarks: quizAttempts[0]?.totalMarks || quizAttempts[0]?.totalPoints || 100
                          } : {
                            totalAttempts: quiz.attemptsCount || 0,
                            highestScore: null,
                            lowestScore: null,
                            highestPct: null,
                            lowestPct: null,
                            avgScore: null,
                            avgPct: quiz.avgScore || 0,
                            totalMarks: 0
                          };

                          const dateFormatted = new Date(quiz.createdAt).toLocaleDateString("en-US", {
                            year: "numeric",
                            month: "short",
                            day: "numeric"
                          });

                          return (
                            <div 
                              key={quiz.id}
                              className={`rounded-3xl border transition-all duration-200 ${
                                darkMode 
                                  ? "bg-slate-900/30 border-slate-805/85 shadow-lg shadow-black/35 hover:border-slate-800" 
                                  : "bg-white border-slate-200 shadow shadow-slate-100 hover:border-slate-300"
                              }`}
                            >
                              {/* Card Header (Always visible) */}
                              <div 
                                onClick={() => toggleQuizExpansion(quiz.id)}
                                className={`p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer select-none transition-all ${
                                  isExpanded ? (darkMode ? "bg-slate-950/60 rounded-t-3xl border-b border-slate-800/80" : "bg-slate-50/70 rounded-t-3xl border-b border-slate-200") : "rounded-3xl"
                                } hover:bg-slate-500/5`}
                              >
                                <div className="space-y-1 md:max-w-xl">
                                  <div className="flex flex-wrap items-center gap-2 mb-1 select-none">
                                    <span className="px-2 py-0.5 text-[8px] font-mono tracking-widest font-black uppercase text-indigo-400 bg-indigo-500/10 rounded-full border border-indigo-500/15">
                                      {quiz.category || "General"}
                                    </span>
                                    <span className="text-[10px] font-mono text-slate-500">Created: {dateFormatted}</span>
                                  </div>
                                  <h3 className="font-extrabold text-sm md:text-base tracking-tight leading-snug">{quiz.title}</h3>
                                  <p className="text-xs text-slate-400 line-clamp-1">{quiz.description}</p>
                                </div>

                                <div className="flex items-center gap-5 justify-between md:justify-end">
                                  <div className="flex items-center gap-4 text-xs">
                                    <div className="text-right">
                                      <span className="text-[9px] font-mono uppercase text-slate-500 block">Total Attempts</span>
                                      <span className="font-mono font-bold text-sm text-slate-300">
                                        {totalAttemptsForThisQuiz} taker{totalAttemptsForThisQuiz !== 1 ? "s" : ""}
                                      </span>
                                    </div>
                                    <div className="text-right">
                                      <span className="text-[9px] font-mono uppercase text-slate-500 block">Avg Success</span>
                                      <span className="font-mono font-semibold text-sm text-indigo-400">
                                        {dynamicStats.avgPct}%
                                      </span>
                                    </div>
                                  </div>

                                  <div className={`p-2 rounded-xl transition-colors ${darkMode ? "bg-slate-800/40 text-slate-450" : "bg-slate-200/50 text-slate-500"}`}>
                                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                  </div>
                                </div>
                              </div>

                              {/* Card Body (When expanded) */}
                              {isExpanded && (
                                <div className="p-5 space-y-5">
                                  {isQuizLoading ? (
                                    /* Loading skeleton while fetching attempts database-wise */
                                    <div className="space-y-4 py-8">
                                      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 animate-pulse">
                                        {[...Array(5)].map((_, i) => (
                                          <div key={i} className={`h-16 rounded-2xl ${darkMode ? "bg-slate-800/30" : "bg-slate-200/30"}`} />
                                        ))}
                                      </div>
                                      <div className={`h-40 rounded-2xl animate-pulse ${darkMode ? "bg-slate-800/20" : "bg-slate-200/20"}`} />
                                    </div>
                                  ) : (
                                    <>
                                      {/* DASHBOARD STATISTICS PREFERENCE FOR EACH QUIZ */}
                                      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                                        <div className={`p-4 rounded-2xl border ${darkMode ? "bg-slate-950/40 border-slate-850" : "bg-slate-50 border-slate-150"}`}>
                                          <span className="text-[9px] text-slate-500 uppercase block tracking-wider font-mono select-none">Total Attempts</span>
                                          <p className="text-xl font-bold font-mono mt-1 text-indigo-400">{dynamicStats.totalAttempts}</p>
                                        </div>

                                        <div className={`p-4 rounded-2xl border ${darkMode ? "bg-slate-950/40 border-slate-850" : "bg-slate-50 border-slate-150"}`}>
                                          <span className="text-[9px] text-slate-500 uppercase block tracking-wider font-mono select-none">Highest Score</span>
                                          {dynamicStats.highestScore !== null ? (
                                            <div className="mt-1 flex items-baseline space-x-1">
                                              <span className="text-xl font-bold font-mono text-emerald-400">{dynamicStats.highestScore}</span>
                                              <span className="text-xs text-slate-450 font-mono">/ {dynamicStats.totalMarks}</span>
                                              <span className="text-[10px] text-emerald-450 font-mono font-semibold">({dynamicStats.highestPct}%)</span>
                                            </div>
                                          ) : (
                                            <p className="text-lg font-mono mt-1 text-slate-500 italic">No runs</p>
                                          )}
                                        </div>

                                        <div className={`p-4 rounded-2xl border ${darkMode ? "bg-slate-950/40 border-slate-850" : "bg-slate-50 border-slate-150"}`}>
                                          <span className="text-[9px] text-slate-500 uppercase block tracking-wider font-mono select-none">Lowest Score</span>
                                          {dynamicStats.lowestScore !== null ? (
                                            <div className="mt-1 flex items-baseline space-x-1">
                                              <span className="text-xl font-bold font-mono text-rose-500">{dynamicStats.lowestScore}</span>
                                              <span className="text-xs text-slate-450 font-mono">/ {dynamicStats.totalMarks}</span>
                                              <span className="text-[10px] text-rose-455 font-mono font-semibold">({dynamicStats.lowestPct}%)</span>
                                            </div>
                                          ) : (
                                            <p className="text-lg font-mono mt-1 text-slate-500 italic">No runs</p>
                                          )}
                                        </div>

                                        <div className={`p-4 rounded-2xl border ${darkMode ? "bg-slate-950/40 border-slate-850" : "bg-slate-50 border-slate-150"}`}>
                                          <span className="text-[9px] text-slate-500 uppercase block tracking-wider font-mono select-none">Average Score</span>
                                          {dynamicStats.avgScore !== null ? (
                                            <div className="mt-1 flex items-baseline space-x-1">
                                              <span className="text-xl font-bold font-mono text-slate-300">{dynamicStats.avgScore}</span>
                                              <span className="text-xs text-slate-455 font-mono">/ {dynamicStats.totalMarks}</span>
                                            </div>
                                          ) : (
                                            <p className="text-lg font-mono mt-1 text-slate-500 italic">No runs</p>
                                          )}
                                        </div>

                                        <div className={`p-4 rounded-2xl border ${darkMode ? "bg-slate-950/40 border-slate-850" : "bg-slate-50 border-slate-150"}`}>
                                          <span className="text-[9px] text-slate-500 uppercase block tracking-wider font-mono select-none">Average Percentage</span>
                                          <p className="text-xl font-bold font-mono mt-1 text-violet-400">{dynamicStats.avgPct}%</p>
                                        </div>
                                      </div>

                                      {/* EXCEL EXPORT SPECIFIC TO THIS QUIZ */}
                                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 select-none pt-2">
                                        <div className="text-[11px] font-mono text-slate-500">
                                          Total <span className="font-bold text-indigo-400">{processedAttempts.length}</span> submission{processedAttempts.length !== 1 ? "s" : ""} recorded
                                        </div>
                                        <button
                                          onClick={() => handleExportQuizExcel(quiz.title, processedAttempts)}
                                          disabled={processedAttempts.length === 0}
                                          className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-bold font-mono transition-all border transition-all ${
                                            processedAttempts.length === 0
                                              ? "opacity-35 cursor-not-allowed bg-slate-900 text-slate-500 border-slate-850"
                                              : darkMode 
                                                ? "bg-slate-900 border-indigo-950/40 hover:bg-indigo-950/20 text-indigo-400 active:scale-[0.98] cursor-pointer shadow-sm" 
                                                : "bg-white border-slate-200 text-emerald-600 hover:bg-emerald-50 active:scale-[0.98] cursor-pointer shadow"
                                          }`}
                                        >
                                          <Download className="w-3.5 h-3.5" />
                                          <span>Download Excel</span>
                                        </button>
                                      </div>

                                      {/* DEDICATED ATTEMPTS TABLE FOR THIS QUIZ */}
                                      {processedAttempts.length === 0 ? (
                                        <div className="text-center py-12 rounded-2xl bg-slate-950/10 border-2 border-dashed border-slate-850">
                                          <ClipboardCheck className="w-8 h-8 text-slate-600 mx-auto mb-2 animate-pulse" />
                                          <p className="text-xs font-semibold text-slate-450">No candidate submissions found matching filters.</p>
                                        </div>
                                      ) : (
                                        <div className={`overflow-hidden rounded-2xl border transition-all ${
                                          darkMode ? "bg-slate-900/10 border-slate-850" : "bg-white border-slate-150 shadow shadow-slate-55"
                                        }`}>
                                          <div className="overflow-x-auto">
                                            <table className="w-full text-left text-xs border-collapse min-w-[700px]">
                                              <thead>
                                                <tr className={`border-b font-mono text-slate-500 uppercase font-black text-[9px] tracking-wider select-none ${
                                                  darkMode ? "border-slate-800 bg-slate-950/60" : "border-slate-150 bg-slate-50/50"
                                                }`}>
                                                  <th className="p-3.5">Student</th>
                                                  <th className="p-3.5">Email</th>
                                                  <th className="p-3.5 text-center">Marks</th>
                                                  <th className="p-3.5 text-center">Total</th>
                                                  <th className="p-3.5 text-center">Percentage</th>
                                                  <th className="p-3.5">Submitted On</th>
                                                  <th className="p-3.5">Time Taken</th>
                                                  <th className="p-3.5 text-center">Status</th>
                                                  <th className="p-3.5 text-right">Actions</th>
                                                </tr>
                                              </thead>
                                              <tbody className="divide-y divide-slate-850/45">
                                                {processedAttempts.map((att) => {
                                                  const d = new Date(att.submittedAt);
                                                  const submittedStr = d.toLocaleDateString("en-US", {
                                                    day: "2-digit",
                                                    month: "short",
                                                    year: "numeric"
                                                  }) + " " + d.toLocaleTimeString("en-US", {
                                                    hour: "2-digit",
                                                    minute: "2-digit"
                                                  });

                                                  const minutes = Math.floor(att.timeTaken / 60);
                                                  const seconds = att.timeTaken % 60;
                                                  const passStatus = att.percentage >= 50 ? "Pass" : "Fail";

                                                  return (
                                                    <tr key={att.id} className="transition-colors hover:bg-slate-500/5">
                                                      <td className="p-3.5 font-bold text-slate-200">
                                                        {att.studentName}
                                                      </td>
                                                      <td className="p-3.5 text-slate-400 font-mono">
                                                        {att.studentEmail}
                                                      </td>
                                                      <td className="p-3.5 text-center font-bold font-mono text-indigo-300">
                                                        {att.score}
                                                      </td>
                                                      <td className="p-3.5 text-center font-mono text-slate-500">
                                                        {att.totalMarks || att.totalPoints}
                                                      </td>
                                                      <td className="p-3.5 text-center">
                                                        <span className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                                                          att.percentage >= 80
                                                            ? "bg-emerald-500/10 text-emerald-400"
                                                            : att.percentage >= 50 ? "bg-indigo-500/10 text-indigo-400" : "bg-rose-500/10 text-rose-505"
                                                        }`}>
                                                          {att.percentage}%
                                                        </span>
                                                      </td>
                                                      <td className="p-3.5 text-slate-400 font-mono whitespace-nowrap">
                                                        {submittedStr}
                                                      </td>
                                                      <td className="p-3.5 text-slate-400 font-mono whitespace-nowrap">
                                                        {minutes} min {seconds} sec
                                                      </td>
                                                      <td className="p-3.5 text-center select-none">
                                                        <span className={`px-2 py-0.5 text-[9px] font-mono font-bold uppercase rounded-lg ${
                                                          passStatus === "Pass"
                                                            ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/15"
                                                            : "bg-rose-500/10 text-rose-500 border border-rose-500/15"
                                                        }`}>
                                                          {passStatus}
                                                        </span>
                                                      </td>
                                                      <td className="p-3.5 text-right whitespace-nowrap">
                                                        <button
                                                          onClick={() => setSelectedAttempt(att)}
                                                          className="px-2.5 py-1 rounded bg-slate-900 border border-slate-800 hover:bg-slate-805 text-indigo-405 hover:text-white text-[10px] uppercase font-bold tracking-widest transition-all cursor-pointer"
                                                        >
                                                          Review
                                                        </button>
                                                      </td>
                                                    </tr>
                                                  );
                                                })}
                                              </tbody>
                                            </table>
                                          </div>
                                        </div>
                                      )}
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}
            </>
          )}
        </div>

        {/* 6. INDIVIDUAL ATTEMPT ANALYSIS MODAL */}
        {selectedAttempt && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
            <div className={`w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-3xl p-6 border shadow-2xl flex flex-col justify-between ${
              darkMode ? "bg-slate-900 border-slate-800 text-slate-100 shadow-black" : "bg-white border-slate-150 text-slate-900 shadow-slate-200"
            }`}>
              <div>
                <div className="flex justify-between items-start pb-4 border-b border-slate-800 mb-5">
                  <div>
                    <h3 className="font-extrabold text-lg select-none">Review Student Attempt Answers</h3>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">Attempt analysis profile for {selectedAttempt.studentName}</p>
                  </div>
                  <button
                    onClick={() => setSelectedAttempt(null)}
                    className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Score badge summary row */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6 font-mono text-center text-xs">
                  <div className="p-3 rounded-2xl bg-slate-950 border border-slate-850">
                    <span className="text-[10px] text-slate-500 block uppercase mb-1">Percentage</span>
                    <span className="text-lg font-black text-indigo-400">{selectedAttempt.percentage}%</span>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-950 border border-slate-850">
                    <span className="text-[10px] text-slate-550 block uppercase text-slate-500 mb-1">Score achieved</span>
                    <span className="text-lg font-black text-emerald-450">{selectedAttempt.score} / {selectedAttempt.totalPoints}</span>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-950 border border-slate-850">
                    <span className="text-[10px] text-slate-550 block uppercase text-slate-500 mb-1">Time Elapsed</span>
                    <span className="text-lg font-bold text-slate-350">
                      {Math.floor(selectedAttempt.timeTaken / 60)}m {selectedAttempt.timeTaken % 60}s
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-950 border border-slate-850 col-span-2 md:col-span-1">
                    <span className="text-[10px] block uppercase text-slate-550 text-slate-500 mb-1 font-semibold truncate">Target Quiz</span>
                    <span className="text-[10px] font-bold text-slate-300 truncate block mt-0.5" title={selectedAttempt.quizTitle}>
                      {selectedAttempt.quizTitle}
                    </span>
                  </div>
                </div>

                {/* Question evaluation stack list */}
                <div className="space-y-4">
                  <h4 className="font-mono text-xs uppercase tracking-wider text-slate-400">Response Evaluations Breakdown</h4>
                  
                  {/* Since Admin might not have local quiz questions context loaded directly inside Attempt (Attempt only stores questionIds mapper),
                      we can fetch details from loaded quizzes or render from Attempt.answers map beautifully */}
                  {Object.keys(selectedAttempt.answers).length === 0 ? (
                    <div className="text-center py-5 text-xs text-slate-500">No active responses stored inside evaluations mapper.</div>
                  ) : (
                    Object.entries(selectedAttempt.answers).map(([qId, ans], index) => {
                      // Attempt to trace question prompt from state quizzes
                      let matchingQuestion: Question | undefined;
                      for (const q of quizzes) {
                        const hit = q.questions.find((qi) => qi.id === qId);
                        if (hit) {
                          matchingQuestion = hit;
                          break;
                        }
                      }

                      const isProbablyCorrect = matchingQuestion
                        ? String(ans).trim().toLowerCase() === String(matchingQuestion.correctAnswer).trim().toLowerCase()
                        : false;

                      return (
                        <div key={qId} className="p-4 rounded-2xl bg-slate-950/60 border border-slate-850/80 space-y-2.5">
                          <div className="flex justify-between items-center select-none">
                            <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest font-black">
                              Question #{index + 1}
                            </span>
                            {matchingQuestion && (
                              <span className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold ${
                                isProbablyCorrect || (matchingQuestion.type === "short_answer" && String(ans).trim().length > 4)
                                  ? "bg-emerald-500/10 text-emerald-450"
                                  : "bg-red-500/10 text-red-500"
                              }`}>
                                {isProbablyCorrect || (matchingQuestion.type === "short_answer" && String(ans).trim().length > 4)
                                  ? "CORRECT" : "REJECTED"}
                              </span>
                            )}
                          </div>

                          <p className="text-xs font-bold leading-relaxed">{matchingQuestion?.questionText || `Question Reference (ID: ${qId})`}</p>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                              <span className="text-[9px] font-mono uppercase text-slate-500 block mb-0.5">Student Answer</span>
                              <p className="font-semibold text-slate-200">{String(ans) || "(No active input provided)"}</p>
                            </div>

                            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                              <span className="text-[9px] font-mono uppercase text-slate-500 block mb-0.5">Key Correct Answer</span>
                              <p className="font-semibold text-indigo-400">
                                {matchingQuestion?.correctAnswer || "(Correct response key metadata unavailable)"}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="mt-8 pt-4 border-t border-slate-850 flex justify-end">
                <button
                  onClick={() => setSelectedAttempt(null)}
                  className="px-5 py-2.5 bg-slate-900 text-slate-400 hover:text-white border border-slate-800 hover:bg-slate-800 rounded-xl font-bold text-xs transition-all"
                >
                  Close Analytics Panel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 7. GCP CLOUD FIRESTORE SECURITY RULES SETUP OVERLAY */}
        {showRulesModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
            <div className={`w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl p-6 border shadow-2xl flex flex-col justify-between ${
              darkMode ? "bg-slate-900 border-slate-800 text-slate-100" : "bg-white border-slate-150 text-slate-900"
            }`}>
              <div className="space-y-4">
                <div className="flex justify-between items-start pb-4 border-b border-slate-850">
                  <div className="flex items-center space-x-2.5">
                    <Shield className="w-5.5 h-5.5 text-amber-500" />
                    <div>
                      <h3 className="font-extrabold text-base">Authorize Custom GCP Firestore Database</h3>
                      <p className="text-xs text-slate-500 font-mono mt-0.5">Project ID: {firebaseConfig.projectId}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setShowRulesModal(false)}
                    className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 select-none"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs leading-relaxed space-y-2">
                  <span className="font-bold text-amber-500 flex items-center gap-1.5 uppercase tracking-widest text-[10px]">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> Action Required on Firebase Console
                  </span>
                  <p>
                    Because this application has been configured with your private GCP Firebase Database (<strong>{firebaseConfig.projectId}</strong>), the platform cannot deploy security rules to your Google Cloud account automatically.
                  </p>
                  <p className="font-semibold text-slate-350">
                    Kindly complete these simple copy-paste steps once to unlock publishing challenges and student sync:
                  </p>
                </div>

                <ol className="list-decimal list-inside text-xs space-y-2 text-slate-400 font-medium">
                  <li>
                    Open the{" "}
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/rules`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-indigo-400 hover:underline inline-flex items-center gap-0.5 outline-none font-bold"
                    >
                      Firebase Console - Firestore Rules Center <ExternalLink className="w-3 h-3" />
                    </a>
                  </li>
                  <li>Click on the <strong>Rules</strong> tab at the top.</li>
                  <li>Delete any existing rules there, copy the complete ruleset below, and paste it.</li>
                  <li>Click <strong>Publish</strong>. That's it!</li>
                </ol>

                <div className="space-y-2">
                  <div className="flex justify-between items-center bg-slate-950 px-4 py-2 rounded-t-xl border-t border-x border-slate-850">
                    <span className="text-[10px] font-mono text-slate-400 uppercase tracking-widest font-black">firestore.rules</span>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(FIRESTORE_RULES_CONTENT);
                        setCopiedRules(true);
                        setTimeout(() => setCopiedRules(false), 3000);
                      }}
                      className="flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white text-[10px] font-bold rounded-lg tracking-wide uppercase transition-all cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{copiedRules ? "Copied Successfully!" : "Copy Ruleset Code"}</span>
                    </button>
                  </div>
                  <textarea
                    readOnly
                    value={FIRESTORE_RULES_CONTENT}
                    className="w-full h-56 p-4 rounded-b-xl border border-slate-850 font-mono text-[10px] bg-slate-950 text-slate-300 overflow-y-auto resize-none focus:outline-none"
                  ></textarea>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-850 flex justify-end">
                <button
                  onClick={() => setShowRulesModal(false)}
                  className="px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white rounded-xl font-bold text-xs shadow-lg shadow-indigo-600/10 active:scale-95 transition-all"
                >
                  I've Published the Rules successfully!
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 8. DELETE QUIZ CONFIRMATION OVERLAY */}
        {quizToDeleteId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
            <div className={`w-full max-w-md rounded-3xl p-6 border shadow-2xl flex flex-col justify-between ${
              darkMode ? "bg-slate-900 border-slate-800 text-slate-100" : "bg-white border-slate-150 text-slate-900"
            }`}>
              <div className="space-y-4">
                <div className="flex items-center space-x-3 text-red-500">
                  <span className="p-2.5 rounded-2xl bg-red-500/10 text-red-400">
                    <ShieldAlert className="w-6 h-6 animate-pulse" />
                  </span>
                  <div>
                    <h3 className="font-extrabold text-base text-red-550">Delete Challenge?</h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">Please confirm destruction action</p>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-950 border border-slate-850 text-xs text-slate-400 leading-relaxed font-mono">
                  Are you absolutely sure you want to delete this quiz? All student score evaluation history for this challenge will be <strong>permanently erased</strong>.
                </div>
              </div>

              <div className="mt-6 flex items-center justify-end space-x-3">
                <button
                  onClick={() => setQuizToDeleteId(null)}
                  className="px-4 py-2.5 bg-slate-800/50 hover:bg-slate-800 text-slate-400 hover:text-white rounded-xl font-bold text-xs"
                >
                  Cancel
                </button>
                <button
                  onClick={async () => {
                    await executeDeleteQuiz(quizToDeleteId);
                  }}
                  className="px-5 py-2.5 bg-gradient-to-r from-red-550 to-red-650 hover:from-red-600 hover:to-red-700 bg-red-600 text-white rounded-xl font-bold text-xs shadow-lg active:scale-95 transition-all"
                >
                  Delete Permanently
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
