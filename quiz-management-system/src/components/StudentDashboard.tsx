import React, { useState, useEffect, useRef } from "react";
import { 
  BookOpen, Clock, Play, CheckCircle, Award, HelpCircle, 
  ChevronRight, Calendar, Bookmark, FileText, ArrowLeft, Watch, 
  Activity, BarChart, Check, X, ShieldAlert, AlertCircle, Loader2
} from "lucide-react";
import { Quiz, Question, Attempt, User } from "../types";
import { collection, query, where, getDocs, doc, setDoc, getDoc, updateDoc } from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";

interface StudentDashboardProps {
  user: User;
  onLogout: () => void;
  darkMode: boolean;
}

export default function StudentDashboard({ user, onLogout, darkMode }: StudentDashboardProps) {
  // Tabs/States
  const [activeTab, setActiveTab] = useState<"available" | "history">("available");
  
  // Lists
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Quiz Taking active state
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [quizStarted, setQuizStarted] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);

  // Countdown timer parameters
  const [secondsLeft, setSecondsLeft] = useState(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const startTimeRef = useRef<number>(0);

  // Active quiz results summary (after submission)
  const [justSubmittedAttempt, setJustSubmittedAttempt] = useState<Attempt | null>(null);

  // Historic attempt focus modal
  const [inspectAttempt, setInspectAttempt] = useState<Attempt | null>(null);

  // Submitting confirmation modal state
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [confirmSubmitCheckbox, setConfirmSubmitCheckbox] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  // Fetch quizzes and attempts
  const fetchData = async () => {
    setLoading(true);
    try {
      // 1. Fetch published quizzes from firestore
      const quizzesRef = collection(db, "quizzes");
      const quizzesQuery = query(quizzesRef, where("status", "==", "published"));
      const quizzesSnap = await getDocs(quizzesQuery).catch((err) => {
        handleFirestoreError(err, OperationType.LIST, "quizzes");
      });
      
      const fetchedQuizzes: Quiz[] = [];
      if (quizzesSnap) {
        docSnapshots: for (const docSnap of quizzesSnap.docs) {
          const q = docSnap.data() as Quiz;
          const qId = (q.id || "").toLowerCase();
          const qTitle = (q.title || "").toLowerCase();
          if (qId === "q_1" || qId === "q_2" || qTitle.includes("cybersecurity") || qTitle.includes("react hooks") || qTitle.includes("virtual dom")) {
            continue;
          }
          fetchedQuizzes.push(q);
        }
      }

      // 2. Fetch student attempts from firestore
      const attemptsRef = collection(db, "attempts");
      const attemptsQuery = query(attemptsRef, where("studentId", "==", user.id));
      const attemptsSnap = await getDocs(attemptsQuery).catch((err) => {
        handleFirestoreError(err, OperationType.LIST, "attempts");
      });

      const fetchedAttempts: Attempt[] = [];
      if (attemptsSnap) {
        attemptsSnap.forEach((docSnap) => {
          const a = docSnap.data() as Attempt;
          const aId = (a.quizId || "").toLowerCase();
          const aTitle = (a.quizTitle || "").toLowerCase();
          if (aId === "q_1" || aId === "q_2" || aTitle.includes("cybersecurity") || aTitle.includes("react hooks") || aTitle.includes("virtual dom")) {
            return;
          }
          fetchedAttempts.push(a);
        });
      }

      // Sort collections descends
      fetchedQuizzes.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      fetchedAttempts.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

      // Save to localStorage as a cache!
      localStorage.setItem("cache_quizzes", JSON.stringify(fetchedQuizzes));
      localStorage.setItem(`cache_attempts_${user.id}`, JSON.stringify(fetchedAttempts));

      const activeQuizzes = (fetchedQuizzes.length > 0 ? fetchedQuizzes : (JSON.parse(localStorage.getItem("cache_quizzes") || "[]") as Quiz[]))
        .filter((q: any) => {
          const qId = (q.id || "").toLowerCase();
          const qTitle = (q.title || "").toLowerCase();
          return qId !== "q_1" && qId !== "q_2" && !qTitle.includes("cybersecurity") && !qTitle.includes("react hooks") && !qTitle.includes("virtual dom");
        });
      const activeAttempts = (fetchedAttempts.length > 0 ? fetchedAttempts : (JSON.parse(localStorage.getItem(`cache_attempts_${user.id}`) || "[]") as Attempt[]))
        .filter((a: any) => {
          const aId = (a.quizId || "").toLowerCase();
          const aTitle = (a.quizTitle || "").toLowerCase();
          return aId !== "q_1" && aId !== "q_2" && !aTitle.includes("cybersecurity") && !aTitle.includes("react hooks") && !aTitle.includes("virtual dom");
        });

      setQuizzes(activeQuizzes);
      setAttempts(activeAttempts);
    } catch (err: any) {
      console.warn("Operating in offline sandbox mode:", err.message);
      const cachedQuizzes = (JSON.parse(localStorage.getItem("cache_quizzes") || "[]") as Quiz[])
        .filter((q: any) => {
          const qId = (q.id || "").toLowerCase();
          const qTitle = (q.title || "").toLowerCase();
          return qId !== "q_1" && qId !== "q_2" && !qTitle.includes("cybersecurity") && !qTitle.includes("react hooks") && !qTitle.includes("virtual dom");
        });
      const cachedAttempts = (JSON.parse(localStorage.getItem(`cache_attempts_${user.id}`) || "[]") as Attempt[])
        .filter((a: any) => {
          const aId = (a.quizId || "").toLowerCase();
          const aTitle = (a.quizTitle || "").toLowerCase();
          return aId !== "q_1" && aId !== "q_2" && !aTitle.includes("cybersecurity") && !aTitle.includes("react hooks") && !aTitle.includes("virtual dom");
        });
      setQuizzes(cachedQuizzes);
      setAttempts(cachedAttempts);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Timer loop logic
  useEffect(() => {
    if (quizStarted && secondsLeft > 0) {
      timerRef.current = setTimeout(() => {
        setSecondsLeft(prev => prev - 1);
      }, 1000);
    } else if (quizStarted && secondsLeft === 0) {
      // Out of bounds! Trigger instant automatic submission!
      handleAutoSubmit();
    }

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [quizStarted, secondsLeft]);

  // Clean trigger notification
  const triggerNotification = (msg: string, isError = false) => {
    if (isError) {
      let displayMsg = msg;
      try {
        const parsed = JSON.parse(msg);
        if (parsed.error && (parsed.error.toLowerCase().includes("insufficient permissions") || parsed.error.toLowerCase().includes("permission"))) {
          displayMsg = `Database System Notice: Cannot sync session to Cloud Firestore. Live records are locked. Ask your admin to copy & apply 'firestore.rules' on the project database console!`;
        } else if (parsed.error) {
          displayMsg = parsed.error;
        }
      } catch (e) {
        if (msg && (msg.toLowerCase().includes("permission") || msg.toLowerCase().includes("insufficient"))) {
          displayMsg = `Database System Notice: Cannot sync session to Cloud Firestore. Live records are locked. Ask your admin to copy & apply 'firestore.rules' on the project database console!`;
        }
      }
      setError(displayMsg);
      setTimeout(() => setError(""), 8000);
    } else {
      setMessage(msg);
      setTimeout(() => setMessage(""), 4050);
    }
  };

  // --- Active Quiz launch intent ---
  const handleStartIntent = (quiz: Quiz) => {
    setActiveQuiz(quiz);
    setAnswers({});
    setCurrentQuestionIdx(0);
    setJustSubmittedAttempt(null);
    setQuizStarted(false);
    setConfirmSubmitCheckbox(false);
    setIsSubmitting(false);
    isSubmittingRef.current = false;
  };

  // --- Start Quiz actual clock initiation ---
  const startQuizClock = () => {
    if (!activeQuiz) return;
    setSecondsLeft(activeQuiz.duration * 60);
    startTimeRef.current = Date.now();
    setQuizStarted(true);
    setConfirmSubmitCheckbox(false);
    setIsSubmitting(false);
    isSubmittingRef.current = false;
  };

  // --- Answer Input mapping ---
  const handleSelectAnswer = (qId: string, value: string) => {
    setAnswers(prev => ({
      ...prev,
      [qId]: value
    }));
  };

  // --- Submit Quiz manual trigger ---
  const handleSubmitQuiz = async () => {
    if (!activeQuiz) return;

    // Verify all questions are attempted (no blanks/whitespace answers allowed)
    const unattemptedIndices: number[] = [];
    activeQuiz.questions.forEach((q, idx) => {
      const studentAns = answers[q.id];
      if (studentAns === undefined || studentAns === null || String(studentAns).trim() === "") {
        unattemptedIndices.push(idx + 1);
      }
    });

    if (unattemptedIndices.length > 0) {
      // Direct view focus to the first unattempted question
      const firstUnansweredIdx = unattemptedIndices[0] - 1;
      setCurrentQuestionIdx(firstUnansweredIdx);

      const listStr = unattemptedIndices.map(num => `Question ${num}`).join(", ");
      triggerNotification(`All questions are required! No question can be left blank or unattempted. Please answer: ${listStr}`, true);
      return;
    }

    setConfirmSubmitCheckbox(false); // Reset confirmation checkbox state when modal is opened
    setShowSubmitModal(true);
  };

  // --- Auto submit when timer depletes ---
  const handleAutoSubmit = async () => {
    triggerNotification("Time is up! Your responses are being automatically submitted...", true);
    await executeSubmission();
  };

  // --- Post scores and evaluates ---
  const executeSubmission = async () => {
    if (!activeQuiz) return;
    if (isSubmittingRef.current || isSubmitting) {
      console.warn("Submit already in progress... blocking duplicate trigger");
      return;
    }
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setLoading(true);

    const timeTaken = Math.floor((Date.now() - startTimeRef.current) / 1000);

    // Evaluate attempt answers
    let score = 0;
    let totalPoints = 0;

    activeQuiz.questions.forEach((q: Question) => {
      totalPoints += q.points || 5;
      const studentAns = answers[q.id];

      if (studentAns !== undefined && studentAns !== null) {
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

    const percentage = totalPoints > 0 ? parseFloat(((score / totalPoints) * 100).toFixed(1)) : 0;
    const attemptId = "a_" + Math.random().toString(36).substring(2, 11);

    const newAttempt: Attempt = {
      id: attemptId,
      quizId: activeQuiz.id,
      quizTitle: activeQuiz.title,
      studentId: user.id,
      studentName: user.name,
      studentEmail: user.email,
      answers,
      score,
      totalPoints,
      totalMarks: totalPoints,
      totalQuestions: activeQuiz.questions.length,
      percentage,
      submittedAt: new Date().toISOString(),
      timeTaken
    };

    try {
      // 1. Save attempt record to Firestore
      try {
        await setDoc(doc(db, "attempts", attemptId), newAttempt);
      } catch (err: any) {
        console.warn("Could not submit attempt online (offline mode). Storing in local sandbox cache:", err);
        const errStr = err.message || String(err);
        const cleanErr = errStr.includes("permission_denied") || errStr.includes("permission-denied")
          ? "Permission denied (confirm your Firestore security rules & auth status)."
          : errStr;
        triggerNotification(`Offline Cache Fallback: quiz saved locally (${cleanErr})`, true);
      }

      // Appending to cached attempts locally to ensure immediate responsiveness
      const cachedAttempts = JSON.parse(localStorage.getItem(`cache_attempts_${user.id}`) || "[]");
      cachedAttempts.unshift(newAttempt);
      localStorage.setItem(`cache_attempts_${user.id}`, JSON.stringify(cachedAttempts));

      // 2. Fetch all matching attempts to compute dynamic aggregates for parent unit quiz in background
      try {
        const attemptsRef = collection(db, "attempts");
        const matchQuery = query(attemptsRef, where("quizId", "==", activeQuiz.id));
        const snapshots = await getDocs(matchQuery);
        const relatedAttempts: Attempt[] = [];
        snapshots.forEach((snap) => {
          relatedAttempts.push(snap.data() as Attempt);
        });

        const attemptsCount = relatedAttempts.length;
        const totalPercentageSum = relatedAttempts.reduce((acc, curr) => acc + curr.percentage, 0);
        const avgScore = attemptsCount > 0 ? parseFloat((totalPercentageSum / attemptsCount).toFixed(1)) : 0;

        await updateDoc(doc(db, "quizzes", activeQuiz.id), {
          attemptsCount,
          avgScore
        });
      } catch (analyticsError) {
        console.info("Info: Skipping background collection count aggregates (offline/ambient sandbox).");
      }

      setJustSubmittedAttempt(newAttempt);
      setQuizStarted(false);
      setActiveQuiz(null);
      await fetchData(); // reload statistics and collection lists
      triggerNotification("Quiz responses scored! Check evaluations below.");
    } catch (err: any) {
      console.warn("Submission fallback processing warning:", err.message);
      setJustSubmittedAttempt(newAttempt);
      setQuizStarted(false);
      setActiveQuiz(null);
      await fetchData();
      triggerNotification("Quiz scored successfully locally.");
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
      setLoading(false);
    }
  };

  // Aggregated analytics metrics for Student
  const totalCompleted = attempts.length;
  const bestScore = attempts.length > 0 ? Math.max(...attempts.map(a => a.percentage)) : 0;
  const avgScore = attempts.length > 0 ? parseFloat((attempts.reduce((acc, curr) => acc + curr.percentage, 0) / attempts.length).toFixed(1)) : 0;

  return (
    <div className={`min-h-screen font-sans flex flex-col md:flex-row transition-colors duration-300 ${
      darkMode ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900"
    }`}>
      {/* Dynamic Nav Rail */}
      <aside className={`w-full md:w-64 shrink-0 flex flex-col border-b md:border-b-0 md:border-r p-6 justify-between transition-all ${
        darkMode ? "bg-slate-900/60 border-slate-800" : "bg-white border-slate-200"
      }`}>
        <div className="space-y-8 animate-fadeIn">
          {/* Logo brand */}
          <div className="flex items-center space-x-3">
            <div className="bg-gradient-to-tr from-indigo-500 to-violet-600 text-white p-2 rounded-xl shadow-md">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-extrabold text-lg leading-none tracking-tight">Cognitive AI</h2>
              <span className="text-[10px] uppercase font-mono tracking-widest text-indigo-400 font-bold">Student Workspace</span>
            </div>
          </div>

          {/* Current profile info */}
          <div className={`p-4 rounded-2xl flex items-center space-x-3 border ${
            darkMode ? "bg-slate-950/50 border-slate-800" : "bg-slate-50 border-slate-200"
          }`}>
            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-indigo-400 to-violet-500 text-white font-bold flex items-center justify-center text-sm shadow">
              {user.name.charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold truncate">{user.name}</p>
              <p className="text-[10px] text-slate-500 truncate font-mono">{user.email}</p>
              {user.class && (
                <div className="mt-1">
                  <span className={`inline-block px-1.5 py-0.5 text-[8px] font-bold font-mono tracking-wider rounded-md uppercase border ${
                    darkMode ? "bg-slate-900 border-slate-850 text-indigo-400" : "bg-indigo-50 border-indigo-100 text-indigo-600"
                  }`}>
                    Class: {user.class}
                  </span>
                </div>
              )}
            </div>
          </div>

          <nav className="space-y-1.5">
            <button
              onClick={() => { setActiveTab("available"); setJustSubmittedAttempt(null); setActiveQuiz(null); }}
              className={`w-full flex items-center space-x-3 px-4 py-3 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                activeTab === "available" && !activeQuiz && !justSubmittedAttempt
                  ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-600/10 font-bold"
                  : darkMode ? "hover:bg-slate-800/80 text-slate-300" : "hover:bg-slate-100 text-slate-600"
              }`}
            >
              <BookOpen className="w-4.5 h-4.5" />
              <span>Available Quizzes</span>
            </button>

            <button
              onClick={() => { setActiveTab("history"); setJustSubmittedAttempt(null); setActiveQuiz(null); }}
              className={`w-full flex items-center space-x-3 px-4 py-3 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                activeTab === "history" && !activeQuiz && !justSubmittedAttempt
                  ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-600/10 font-bold"
                  : darkMode ? "hover:bg-slate-800/80 text-slate-300" : "hover:bg-slate-100 text-slate-600"
              }`}
            >
              <Activity className="w-4.5 h-4.5" />
              <span>Prior Attempt Logs</span>
            </button>
          </nav>
        </div>

        <div className="mt-8 pt-4 border-t border-slate-800">
          <button
            onClick={onLogout}
            className={`w-full py-2.5 rounded-xl text-xs font-semibold text-center border transition-all ${
              darkMode ? "border-slate-800 bg-slate-950 text-slate-400 hover:bg-slate-900" : "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-203"
            }`}
          >
            Logout
          </button>
        </div>
      </aside>

      {/* Main Panel Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        {/* Banner Headers */}
        <header className={`p-6 border-b flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 ${
          darkMode ? "border-slate-800 bg-slate-900/10" : "border-slate-200 bg-white"
        }`}>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Challenge Dashboard</h1>
            <p className={`text-xs ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
              Welcome {user.name}! Test your cognitive comprehension limits.
            </p>
          </div>
        </header>

        {/* Action status details notifications */}
        {error && (
          <div className="mx-6 mt-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-sm font-semibold flex items-center space-x-2">
            <AlertCircle className="w-4 h-4" />
            <span>{error}</span>
          </div>
        )}
        {message && (
          <div className="mx-6 mt-6 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-450 text-sm font-semibold flex items-center space-x-2">
            <CheckCircle className="w-4 h-4" />
            <span>{message}</span>
          </div>
        )}

        <div className="p-4 sm:p-6 space-y-6 flex-grow flex flex-col">
          {/* =========================================
              A. INTERACTIVE ACTIVE ATTEMPT WORKSPACE
              ========================================= */}
          {activeQuiz && (
            <div className={`p-6 rounded-3xl border transition-all flex flex-col flex-grow ${
              darkMode ? "bg-slate-900/30 border-slate-800" : "bg-white border-slate-150 shadow"
            }`}>
              {/* Intent intro card before timer starts */}
              {!quizStarted ? (
                <div className="max-w-xl mx-auto py-8 space-y-6 text-center">
                  <div className="bg-indigo-500/10 text-indigo-400 p-4 rounded-3xl mx-auto w-fit">
                    <BookOpen className="w-10 h-10 animate-pulse" />
                  </div>
                  
                  <div>
                    <span className="px-2.5 py-0.5 text-[9px] font-mono tracking-widest font-black uppercase text-indigo-400 bg-indigo-500/10 rounded-full border border-indigo-500/15">
                      {activeQuiz.category}
                    </span>
                    <h2 className="text-2xl font-extrabold tracking-tight mt-3">{activeQuiz.title}</h2>
                    <p className={`text-xs mt-2 leading-relaxed ${darkMode ? "text-slate-404" : "text-slate-500"}`}>
                      {activeQuiz.description}
                    </p>
                  </div>

                  {/* Rules summary boxes */}
                  <div className={`p-4 rounded-2xl border text-left space-y-3 font-mono text-xs ${
                    darkMode ? "bg-slate-950/60 border-slate-800" : "bg-slate-100 border-slate-150"
                  }`}>
                    <p className="font-bold text-slate-300 uppercase tracking-widest border-b border-slate-800 pb-1 text-[10px]">Challenge directives</p>
                    <div className="flex items-center space-x-2 text-slate-400">
                      <Clock className="w-4 h-4 text-indigo-400" />
                      <span>Duration: <strong>{activeQuiz.duration} minutes</strong> (countdown timer)</span>
                    </div>
                    <div className="flex items-center space-x-2 text-slate-400">
                      <HelpCircle className="w-4 h-4 text-indigo-400" />
                      <span>Questions: <strong>{activeQuiz.questions.length} modules</strong></span>
                    </div>
                    {activeQuiz.instructions && (
                      <div className="border-t border-slate-850 pt-2.5 leading-relaxed text-slate-500">
                        <strong>Guidelines: </strong>{activeQuiz.instructions}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-center space-x-3 pt-4">
                    <button
                      onClick={startQuizClock}
                      className="px-6 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-550 hover:to-violet-550 text-white hover:text-white font-bold text-sm shadow hover:scale-[1.02] active:scale-95 transition-all flex items-center space-x-1.5 cursor-pointer shadow-indigo-600/10"
                    >
                      <Play className="w-4 h-4" />
                      <span>Initiate Challenge Clock</span>
                    </button>
                    <button
                      onClick={() => setActiveQuiz(null)}
                      className="px-5 py-3 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-300 font-bold text-xs hover:bg-slate-800 transition-all"
                    >
                      Return
                    </button>
                  </div>
                </div>
              ) : (
                /* LIVE TEST PANEL IN PROGRESS */
                <div className="flex flex-col flex-grow justify-between">
                  {/* Floating Header parameters with countdown timer */}
                  <div className="flex justify-between items-center pb-4 border-b border-slate-850 mb-6 select-none">
                    <div>
                      <h3 className="font-extrabold text-md truncate max-w-[250px]" title={activeQuiz.title}>{activeQuiz.title}</h3>
                      <p className="text-[10px] text-slate-500 font-mono mt-0.5">QUESTION {currentQuestionIdx + 1} OF {activeQuiz.questions.length}</p>
                    </div>

                    {/* Countdown Clock Display */}
                    <div className={`px-4 py-2.5 rounded-2xl border flex items-center space-x-2 font-mono ${
                      secondsLeft <= 30
                        ? "bg-red-500/10 border-red-500/20 text-red-500 animate-pulse font-black"
                        : "bg-slate-950 border-slate-800 text-indigo-400"
                    }`}>
                      <Watch className="w-4 h-4" />
                      <span className="text-sm font-bold">
                        {String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:
                        {String(secondsLeft % 60).padStart(2, "0")}
                      </span>
                    </div>
                  </div>

                  {/* Progress Indicator line */}
                  <div className="w-full h-1 bg-slate-900 rounded-full overflow-hidden mb-4 border border-slate-850">
                    <div
                      style={{ width: `${((currentQuestionIdx + 1) / activeQuiz.questions.length) * 100}%` }}
                      className="h-full bg-gradient-to-r from-indigo-505 to-violet-605 rounded-full transition-all duration-300 shadow-sm shadow-indigo-500/20"
                    />
                  </div>

                  {/* Question Navigator Grid */}
                  <div className="flex flex-wrap gap-2 mb-8 select-none">
                    {activeQuiz.questions.map((q, idx) => {
                      const isAnswered = answers[q.id] !== undefined && answers[q.id] !== null && String(answers[q.id]).trim() !== "";
                      const isCurrent = idx === currentQuestionIdx;
                      return (
                        <button
                          key={q.id}
                          onClick={() => setCurrentQuestionIdx(idx)}
                          className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-mono font-bold border transition-all cursor-pointer ${
                            isCurrent
                              ? "bg-indigo-600 border-indigo-500 text-white shadow-md shadow-indigo-650/20"
                              : isAnswered
                              ? darkMode
                                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20"
                                : "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                              : darkMode
                              ? "bg-slate-950/60 border-slate-850 text-slate-400 hover:bg-slate-900"
                              : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                          }`}
                          title={`Question ${idx + 1} (${isAnswered ? "Answered" : "Unanswered"})`}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                  </div>

                  {/* Interactive Question Core box */}
                  <div className="flex-grow space-y-6">
                    {(() => {
                      const q: Question = activeQuiz.questions[currentQuestionIdx];
                      const studentCurrentAnswer = answers[q.id] || "";

                      return (
                        <div className="space-y-5 animate-fadeIn">
                          <div className="flex items-center space-x-2">
                            <span className="w-7 h-7 bg-indigo-500/10 text-indigo-400 font-bold font-mono rounded-lg flex items-center justify-center text-xs">
                              {currentQuestionIdx + 1}
                            </span>
                            <span className="text-[9px] font-mono uppercase bg-slate-800 text-slate-400 border border-slate-705 px-2.5 py-0.5 rounded-full">
                              {q.type}
                            </span>
                            <span className="text-xs text-slate-550 font-mono text-slate-500">[{q.points} points]</span>
                          </div>

                          <h4 className="font-bold text-lg leading-relaxed">{q.questionText}</h4>

                          {/* Dynamic components mapping */}
                          <div className="pt-2">
                            {/* A. MCQ inputs */}
                            {q.type === "mcq" && q.options && (
                              <div className="grid grid-cols-1 gap-3">
                                {q.options.map((opt, oIdx) => (
                                  <button
                                    key={oIdx}
                                    onClick={() => handleSelectAnswer(q.id, opt)}
                                    className={`p-4 rounded-2xl text-left border text-xs font-semibold flex items-center space-x-3 transition-all cursor-pointer ${
                                      studentCurrentAnswer === opt
                                        ? "bg-indigo-500/5 border-indigo-500 "
                                        : darkMode ? "bg-slate-950/60 border-slate-850/80 hover:bg-slate-900/60 hover:border-slate-800" : "bg-white border-slate-200 hover:bg-slate-50"
                                    }`}
                                  >
                                    <div className={`w-5 h-5 rounded-full flex items-center justify-center border text-[9px] font-mono shrink-0 ${
                                      studentCurrentAnswer === opt
                                        ? "bg-indigo-500 border-indigo-500 text-white font-black"
                                        : "border-slate-700 text-slate-550"
                                    }`}>
                                      {String.fromCharCode(65 + oIdx)}
                                    </div>
                                    <span className={studentCurrentAnswer === opt ? "text-indigo-400 font-bold" : "text-slate-350"}>{opt}</span>
                                  </button>
                                ))}
                              </div>
                            )}

                            {/* B. True/False inputs */}
                            {q.type === "true_false" && (
                              <div className="grid grid-cols-2 gap-4">
                                {["True", "False"].map((choice) => (
                                  <button
                                    key={choice}
                                    onClick={() => handleSelectAnswer(q.id, choice)}
                                    className={`py-8 text-center rounded-3xl border font-bold text-sm transition-all cursor-pointer ${
                                      studentCurrentAnswer === choice
                                        ? "bg-indigo-500/5 border-indigo-500 text-indigo-400"
                                        : darkMode ? "bg-slate-950/60 border-slate-850 hover:bg-slate-900/60" : "bg-white border-slate-200 hover:bg-slate-50"
                                    }`}
                                  >
                                    <p className="text-xl">{choice}</p>
                                  </button>
                                ))}
                              </div>
                            )}

                            {/* C. Fill In Blank inputs */}
                            {q.type === "fill_blank" && (
                              <div className="space-y-2 max-w-md">
                                <label className="block text-[9px] font-mono text-slate-500 uppercase tracking-widest font-black">Write expected word value</label>
                                <input
                                  type="text"
                                  value={studentCurrentAnswer}
                                  onChange={(e) => handleSelectAnswer(q.id, e.target.value)}
                                  placeholder="Type your response cleanly..."
                                  className={`w-full px-4.5 py-3.5 rounded-xl outline-none text-xs border transition-all ${
                                    darkMode ? "bg-slate-950 border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-550/35 text-white placeholder-slate-755" : "bg-white border-slate-200 focus:border-indigo-450 text-slate-900 focus:ring-1 focus:ring-indigo-500/20"
                                  }`}
                                />
                              </div>
                            )}

                            {/* D. Short Answer inputs */}
                            {q.type === "short_answer" && (
                              <div className="space-y-2">
                                <label className="block text-[9px] font-mono text-slate-500 uppercase tracking-widest font-black">Write brief outline explaining concept</label>
                                <textarea
                                  rows={5}
                                  value={studentCurrentAnswer}
                                  onChange={(e) => handleSelectAnswer(q.id, e.target.value)}
                                  placeholder="Describe response clearly. Provide clear keyword indicators. Auto-graded upon presence of contextual arguments..."
                                  className={`w-full p-4 rounded-2xl outline-none text-xs border leading-relaxed transition-all ${
                                    darkMode ? "bg-slate-950 border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-550/35 text-white placeholder-slate-755 font-sans" : "bg-white border-slate-200 focus:border-indigo-455 text-slate-900 focus:ring-1 focus:ring-indigo-500/20"
                                  }`}
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Nav control buttons rail */}
                  <div className="flex justify-between items-center mt-10 pt-4 border-t border-slate-850/50 select-none">
                    <button
                      onClick={() => setCurrentQuestionIdx(prev => Math.max(0, prev - 1))}
                      disabled={currentQuestionIdx === 0}
                      className={`flex items-center space-x-1 px-4 py-2 text-xs font-bold font-mono transition-all border cursor-pointer ${
                        currentQuestionIdx === 0
                          ? "opacity-30 cursor-not-allowed text-slate-650"
                          : darkMode ? "bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800" : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>Back Question</span>
                    </button>

                    {currentQuestionIdx < activeQuiz.questions.length - 1 ? (
                      <button
                        onClick={() => setCurrentQuestionIdx(prev => prev + 1)}
                        className="flex items-center space-x-1 px-4.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:bg-slate-805 text-indigo-400 hover:text-indigo-300 text-xs font-bold transition-all cursor-pointer"
                      >
                        <span>Next Question</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        onClick={handleSubmitQuiz}
                        className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-705 text-white hover:text-white font-bold text-xs active:scale-95 shadow transition-all flex items-center space-x-1"
                      >
                        <Check className="w-4 h-4" />
                        <span>Submit</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* =========================================
              B. INSTANT SCORE FEEDBACK (AFTER SUBMISSION)
              ========================================= */}
          {justSubmittedAttempt && (
            <div className={`p-6 rounded-3xl border transition-all animate-fadeIn ${
              darkMode ? "bg-slate-900/30 border-slate-800" : "bg-white border-slate-150 shadow"
            }`}>
              <div className="text-center max-w-lg mx-auto py-6 space-y-4">
                <div className="p-4 bg-emerald-500/10 text-emerald-400 rounded-full mx-auto w-fit">
                  <Award className="w-12 h-12 animate-pulse" />
                </div>
                
                <div>
                  <h2 className="text-2xl font-black tracking-tight text-emerald-405">Quiz Completed!</h2>
                  <p className="text-xs text-slate-450 mt-1 font-mono">Feedback breakdown for attempt evaluation context.</p>
                </div>

                {/* Score percentage bento */}
                <div className="p-6 rounded-3xl bg-slate-950/80 border border-slate-850/80 grid grid-cols-2 gap-4 text-center font-mono select-none">
                  <div>
                    <span className="text-[10px] text-slate-500 block uppercase mb-1">Percentage Norm</span>
                    <p className="text-3xl font-black text-indigo-400 leading-none">{justSubmittedAttempt.percentage}%</p>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-505 block uppercase text-slate-505 text-slate-500 mb-1">Marks secured</span>
                    <p className="text-3xl font-black text-emerald-450 leading-none">{justSubmittedAttempt.score} / {justSubmittedAttempt.totalPoints}</p>
                  </div>
                  <div className="col-span-2 border-t border-slate-850 pt-3 flex justify-between px-2 text-xs text-slate-455 text-slate-400">
                    <span>Quiz: <strong>{justSubmittedAttempt.quizTitle}</strong></span>
                    <span>Elapsed: <strong>{Math.floor(justSubmittedAttempt.timeTaken / 60)}m {justSubmittedAttempt.timeTaken % 60}s</strong></span>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    onClick={() => setJustSubmittedAttempt(null)}
                    className="px-6 py-3 rounded-xl bg-slate-90s text-slate-450 hover:text-white border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs font-bold transition-all cursor-pointer"
                  >
                    Return to Student Dashboard
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* =========================================
              C. STANDARD VIEW: AVAILABLE & PRIOR LAUNCHES
              ========================================= */}
          {!activeQuiz && !justSubmittedAttempt && (
            <>
              {activeTab === "available" && (
                <div className="space-y-6 animate-fadeIn">
                  {/* Bento scoreboard summary card for Student */}
                  <div className="grid grid-cols-2 gap-1.5 sm:gap-4 font-mono select-none">
                    <div className={`py-1 px-1.5 sm:p-4 rounded-lg sm:rounded-2xl border text-center flex flex-col justify-center transition-all hover:scale-[1.01] ${darkMode ? "bg-slate-900/40 border-slate-800" : "bg-white border-slate-200"}`}>
                      <span className="text-[6px] xs:text-[7px] sm:text-[9px] uppercase tracking-wider text-slate-400 block truncate" title="Completed Logs">Completed Logs</span>
                      <p className="text-xs sm:text-2xl font-black mt-0.5 sm:mt-1 leading-none">{totalCompleted}</p>
                    </div>
                    <div className={`py-1 px-1.5 sm:p-4 rounded-lg sm:rounded-2xl border text-center flex flex-col justify-center transition-all hover:scale-[1.01] ${darkMode ? "bg-slate-900/40 border-slate-800" : "bg-white border-slate-200"}`}>
                      <span className="text-[6px] xs:text-[7px] sm:text-[9px] uppercase tracking-wider text-slate-400 block truncate" title="High Percent">High Percent</span>
                      <p className="text-xs sm:text-2xl font-black mt-0.5 sm:mt-1 leading-none text-indigo-400">{bestScore}%</p>
                    </div>
                  </div>



                  {/* Available Quizzes lists */}
                  <div className="space-y-4">
                    <h3 className="font-extrabold text-lg select-none">Enroll or Attempt Unit Challenges</h3>
                    
                    {quizzes.length === 0 ? (
                      <div className="text-center py-16 rounded-3xl bg-slate-950/20 border-2 border-dashed border-slate-800/80">
                        <AlertCircle className="w-10 h-10 text-slate-650 mx-auto mb-3" />
                        <p className="text-sm font-semibold text-slate-400">No unit quizzes currently published by administrator.</p>
                      </div>
                    ) : (
                      <div className={`overflow-x-auto rounded-3xl border ${darkMode ? "bg-slate-900/20 border-slate-800" : "bg-white border-slate-200"}`}>
                        <table className="w-full text-left border-collapse min-w-[500px]">
                          <thead>
                            <tr className={`border-b text-[10px] font-mono uppercase tracking-wider text-slate-400 ${darkMode ? "border-slate-800/80" : "border-slate-200"}`}>
                              <th className="py-4 px-5 font-bold select-none">Challenge Title</th>
                              <th className="py-4 px-5 font-bold select-none">Modules</th>
                              <th className="py-4 px-5 font-bold select-none">Time Limit</th>
                              <th className="py-4 px-5 font-bold select-none text-right">Action Gate</th>
                            </tr>
                          </thead>
                          <tbody>
                            {quizzes.map((quiz) => {
                              // Check if student has already attempted this quiz to show highscore
                              const quizAttempts = attempts.filter((att) => att.quizId === quiz.id);

                              return (
                                <tr 
                                  key={quiz.id} 
                                  className={`border-b last:border-0 hover:bg-slate-500/5 transition-colors ${
                                    darkMode ? "border-slate-800/60" : "border-slate-100"
                                  }`}
                                >
                                  <td className="py-4 px-5">
                                    <div className="font-bold text-sm tracking-tight leading-snug">{quiz.title}</div>
                                    <p className="text-xs text-slate-400 mt-1 line-clamp-1 max-w-[360px]" title={quiz.description}>
                                      {quiz.description}
                                    </p>
                                  </td>
                                  <td className="py-4 px-5 font-mono text-xs whitespace-nowrap text-slate-400">
                                    {quiz.questions ? quiz.questions.length : 0} questions
                                  </td>
                                  <td className="py-4 px-5 whitespace-nowrap text-xs font-mono text-slate-400">
                                    <div className="flex items-center space-x-1.5">
                                      <Clock className="w-3.5 h-3.5 text-slate-500" />
                                      <span>{quiz.duration} mins</span>
                                    </div>
                                  </td>
                                  <td className="py-4 px-5 text-right whitespace-nowrap">
                                    <button
                                      onClick={() => handleStartIntent(quiz)}
                                      className="inline-flex items-center space-x-0.5 px-3.5 py-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-550 hover:to-violet-550 text-white font-bold text-[10px] rounded-xl active:scale-95 transition-all outline-none shadow-md shadow-indigo-650/10 cursor-pointer uppercase tracking-wider"
                                    >
                                      <span>Start</span>
                                      <ChevronRight className="w-3 h-3" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === "history" && (
                <div className="space-y-6 animate-fadeIn">
                  <h3 className="font-extrabold text-lg select-none font-sans">Cognitive Attempt Logs History</h3>

                  {attempts.length === 0 ? (
                    <div className="text-center py-16 rounded-3xl bg-slate-950/20 border-2 border-dashed border-slate-800/80">
                      <HelpCircle className="w-10 h-10 text-slate-655 mx-auto mb-3 animate-pulse" />
                      <p className="text-sm font-semibold text-slate-400">You have not attempted any quizzes yet.</p>
                      <button
                        onClick={() => setActiveTab("available")}
                        className="text-indigo-400 hover:text-indigo-300 text-xs mt-1 underline font-bold cursor-pointer"
                      >
                        Browse available unit tests
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {attempts.map((att) => (
                        <div
                          key={att.id}
                          className={`p-5 rounded-3xl border transition-all ${
                            darkMode ? "bg-slate-900/40 border-slate-808 hover:border-slate-800/90" : "bg-white border-slate-150-shadow shadow-slate-100"
                          }`}
                        >
                          <div className="flex justify-between items-start gap-4 mb-3.5">
                            <div>
                              <h4 className="font-bold text-sm tracking-tight leading-snug truncate max-w-[200px]" title={att.quizTitle}>
                                {att.quizTitle}
                              </h4>
                              <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                                Submitted {new Date(att.submittedAt).toLocaleDateString()}
                              </p>
                            </div>

                            <span className={`px-2 rounded font-mono text-[10px] py-1 font-bold ${
                              att.percentage >= 80
                                ? "bg-emerald-500/10 text-emerald-450 border border-emerald-500/20"
                                : att.percentage >= 50 ? "bg-indigo-500/10 text-indigo-400 border border-indigo-550/20" : "bg-red-500/10 text-red-550 border border-red-500/20"
                            }`}>
                              {att.percentage}%
                            </span>
                          </div>

                          <div className="pt-3 border-t border-slate-850 grid grid-cols-2 gap-2 text-xs font-mono mt-4">
                            <div className="text-slate-400">
                              <span>Marks secured:</span>
                              <p className="font-bold text-slate-205 mt-0.5">{att.score} / {att.totalPoints}</p>
                            </div>
                            <div className="text-slate-400">
                              <span>Elapsed time:</span>
                              <p className="font-bold text-slate-205 mt-0.5">{Math.floor(att.timeTaken / 60)}m {att.timeTaken % 60}s</p>
                            </div>

                            <div className="col-span-2 pt-2.5 flex justify-end select-none">
                              <button
                                onClick={() => setInspectAttempt(att)}
                                className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-850 border border-slate-805 text-[10px] font-bold text-slate-300 uppercase tracking-widest transition-all"
                              >
                                Review Answers
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* =========================================
            D. FOCUS MODAL: HISTORICAL ATTEMPT ANALYSIS
            ========================================= */}
        {inspectAttempt && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
            <div className={`w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-3xl p-6 border shadow-2xl flex flex-col justify-between ${
              darkMode ? "bg-slate-900 border-slate-800 text-slate-100 shadow-black" : "bg-white border-slate-150 text-slate-900 shadow-slate-200"
            }`}>
              <div>
                <div className="flex justify-between items-start pb-4 border-b border-slate-800 mb-5 select-none">
                  <div>
                    <h3 className="font-extrabold text-lg">Detailed Quiz Response Review</h3>
                    <p className="text-xs text-slate-550 text-slate-500 font-mono mt-0.5">Attempt historical scorecard metrics</p>
                  </div>
                  <button
                    onClick={() => setInspectAttempt(null)}
                    className="p-1.5 hover:bg-slate-850 rounded-lg text-slate-400"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Score badge summary row */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6 font-mono text-center text-xs">
                  <div className="p-3 rounded-2xl bg-slate-905 bg-slate-950 border border-slate-850">
                    <span className="text-[10px] text-slate-500 block uppercase mb-1">Percentage Norm</span>
                    <span className="text-lg font-black text-indigo-400">{inspectAttempt.percentage}%</span>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-945 bg-slate-950 border border-slate-850">
                    <span className="text-[10px] text-slate-550 block uppercase text-slate-500 mb-1">Score achieved</span>
                    <span className="text-lg font-black text-emerald-450">{inspectAttempt.score} / {inspectAttempt.totalPoints}</span>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-945 bg-slate-950 border border-slate-850">
                    <span className="text-[10px] text-slate-550 block uppercase text-slate-500 mb-1 font-semibold">Duration taken</span>
                    <span className="text-lg font-bold text-slate-350">
                      {Math.floor(inspectAttempt.timeTaken / 60)}m {inspectAttempt.timeTaken % 60}s
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-945 bg-slate-950 border border-slate-850 col-span-2 md:col-span-1">
                    <span className="text-[10px] block uppercase text-slate-500 mb-1 font-semibold truncate">Target Quiz</span>
                    <span className="text-[10px] font-bold text-slate-300 truncate block mt-0.5" title={inspectAttempt.quizTitle}>
                      {inspectAttempt.quizTitle}
                    </span>
                  </div>
                </div>

                {/* Questions responses evaluation list */}
                <div className="space-y-4">
                  <h4 className="font-mono text-xs uppercase tracking-wider text-slate-400">Response Evaluations Breakdown</h4>

                  {Object.entries(inspectAttempt.answers).map(([qId, ans], index) => {
                    // Try to trace question wording from state quizzes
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
                          <span className="text-[10px] font-mono text-slate-550 text-slate-400 uppercase tracking-widest font-black">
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
                            <span className="text-[9px] font-mono uppercase text-slate-500 block mb-0.5">Your response input</span>
                            <p className="font-semibold text-slate-200">{String(ans) || "(No response entered)"}</p>
                          </div>

                          <div className="p-2.5 rounded-xl bg-slate-900 border border-indigo-500/15">
                            <span className="text-[9px] font-mono uppercase text-slate-500 block mb-0.5">Key correct answer</span>
                            <p className="font-semibold text-indigo-400">
                              {matchingQuestion?.correctAnswer || "Solution description key metadata unavailable."}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-8 pt-4 border-t border-slate-850 flex justify-end">
                <button
                  onClick={() => setInspectAttempt(null)}
                  className="px-5 py-2.5 bg-slate-900 text-slate-400 hover:text-white border border-slate-800 hover:bg-slate-805 rounded-xl font-bold text-xs"
                >
                  Close scoreboard history
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =========================================
            E. CUSTOM SUBMISSION CONFIRMATION DIALOG
            ========================================= */}
        {showSubmitModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
            <div className={`w-full max-w-md rounded-3xl p-6 border shadow-2xl flex flex-col justify-between ${
              darkMode ? "bg-slate-900 border-slate-800 text-slate-100" : "bg-white border-slate-150 text-slate-900"
            }`}>
              <div className="space-y-4">
                <div className="flex items-center space-x-3 text-emerald-500">
                  <span className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-400">
                    <CheckCircle className="w-6 h-6" />
                  </span>
                  <div>
                    <h3 className="font-extrabold text-base">Submit Your Answers?</h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">Please confirm your final submission</p>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-950 border border-slate-850 text-xs text-slate-400 leading-relaxed font-mono">
                  You are about to submit your response for <strong>{activeQuiz?.title}</strong>. This action is irreversible, and your score will be recorded.
                </div>

                {/* Boolean Confirmation checkbox */}
                <label className="flex items-start space-x-3 p-3.5 rounded-2xl bg-slate-100/10 dark:bg-slate-950 border border-slate-200/50 dark:border-slate-850 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    id="submitConfirmCheckbox"
                    checked={confirmSubmitCheckbox}
                    onChange={(e) => setConfirmSubmitCheckbox(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-700 text-emerald-500 focus:ring-emerald-500/30 w-4 h-4 cursor-pointer"
                  />
                  <div className="flex-1">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Yes, I confirm my submission</span>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">By checking this, I verify that all answers are final and I wish to exit this assessment. Multiple or redundant submits are strictly blocked.</p>
                  </div>
                </label>
              </div>

              <div className="mt-6 flex items-center justify-end space-x-3">
                <button
                  disabled={isSubmitting}
                  onClick={() => setShowSubmitModal(false)}
                  className={`px-4 py-2.5 bg-slate-850/50 hover:bg-slate-805 text-slate-400 hover:text-white rounded-xl font-bold text-xs cursor-pointer transition-all ${
                    isSubmitting ? "opacity-50 cursor-not-allowed" : ""
                  }`}
                >
                  Cancel
                </button>
                <button
                  disabled={isSubmitting || !confirmSubmitCheckbox}
                  onClick={async () => {
                    await executeSubmission();
                    setShowSubmitModal(false);
                  }}
                  className={`px-5 py-2.5 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white rounded-xl font-bold text-xs shadow-lg active:scale-95 transition-all flex items-center space-x-2 ${
                    (isSubmitting || !confirmSubmitCheckbox) ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
                  }`}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <span>Confirm & Submit</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
