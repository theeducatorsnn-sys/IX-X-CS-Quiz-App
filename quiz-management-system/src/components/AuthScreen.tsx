import React, { useState } from "react";
import { LogIn, ShieldCheck, User as UserIcon, Moon, Sun, Lock, GraduationCap } from "lucide-react";
import { User } from "../types";
import { auth, db } from "../firebase";
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  signInAnonymously
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";

interface AuthScreenProps {
  onLoginSuccess: (user: User) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export default function AuthScreen({ onLoginSuccess, darkMode, onToggleDarkMode }: AuthScreenProps) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [studentClass, setStudentClass] = useState("");
  const [email, setEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  
  // Toggle UI mode to Admin or Student
  const [isAdminMode, setIsAdminMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleStudentAction = async () => {
    if (isAdminMode) {
      // Toggle back to Student mode
      setIsAdminMode(false);
      setError("");
      return;
    }

    // Submit Student passwordless login
    if (!firstName.trim()) {
      setError("Please fill in your First Name.");
      return;
    }
    if (!lastName.trim()) {
      setError("Please fill in your Last Name.");
      return;
    }
    if (!studentClass.trim()) {
      setError("Please fill in your Class.");
      return;
    }
    if (!email.trim() || !email.includes("@")) {
      setError("Please fill in a valid Email Address.");
      return;
    }

    setError("");
    setLoading(true);

    const name = `${firstName.trim()} ${lastName.trim()}`;
    const targetEmail = email.trim().toLowerCase();
    
    // Generate a unique token/email based on clean student credentials name + class + email, NOT email alone.
    // This satisfies "I dont want to get students Email address in firebase authentication but it will show on firebase database."
    const cleanIdText = `${firstName.trim()}_${lastName.trim()}_${studentClass.trim()}_${targetEmail}`.toLowerCase();
    let hex = "";
    for (let i = 0; i < cleanIdText.length; i++) {
      hex += cleanIdText.charCodeAt(i).toString(16);
    }
    const studentId = `std_${hex}`;

    // Shared credentials for all student authentication sessions in Firebase Authentication
    const sharedAuthEmail = "student@quiz.com";
    const sharedAuthPassword = "StudentQuizShared88!";

    const studentProfile: User = {
      id: studentId,
      name: name.trim(),
      email: targetEmail,
      role: "student",
      class: studentClass.trim(),
      createdAt: new Date().toISOString()
    };

    // Store in local storage first so that when onAuthStateChanged triggers upon sign-in,
    // it can immediately resolve the student's personal identity
    localStorage.setItem("current_student_profile", JSON.stringify(studentProfile));

    try {
      let cred;
      try {
        cred = await signInWithEmailAndPassword(auth, sharedAuthEmail, sharedAuthPassword);
      } catch (signInErr: any) {
        if (signInErr.code === "auth/user-not-found" || signInErr.code === "auth/invalid-credential" || signInErr.code === "auth/wrong-password") {
          try {
            cred = await createUserWithEmailAndPassword(auth, sharedAuthEmail, sharedAuthPassword);
          } catch (createErr) {
            // Fallback sign in if there was any race condition
            cred = await signInWithEmailAndPassword(auth, sharedAuthEmail, sharedAuthPassword);
          }
        } else {
          throw signInErr;
        }
      }

      try {
        await setDoc(doc(db, "users", studentId), studentProfile, { merge: true });
      } catch (dbErr) {
        console.warn("Sandbox Mode: Firestore write bypassed.");
      }

      onLoginSuccess(studentProfile);
    } catch (err: any) {
      localStorage.removeItem("current_student_profile");
      console.warn("Student auth failure:", err);
      if (err.code === "auth/operation-not-allowed" || (err.message && err.message.includes("operation-not-allowed"))) {
        setError(
          "Authentication provider 'Email/Password' is not enabled in your Firebase Console. " +
          "Please go to your Firebase Console -> Authentication -> Sign-in method, click 'Add new provider', select 'Email/Password', enable it, and save."
        );
      } else {
        setError(err.message || "Failed to log in student.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAdminAction = async () => {
    if (!isAdminMode) {
      // Toggle to Admin mode
      setIsAdminMode(true);
      setError("");
      return;
    }

    // Submit Admin email/password login
    if (!email.trim() || !email.includes("@")) {
      setError("Please fill in a valid Admin Email.");
      return;
    }
    if (!adminPassword) {
      setError("Please enter your Admin Password.");
      return;
    }

    setError("");
    setLoading(true);

    const targetEmail = email.trim().toLowerCase();

    try {
      const cred = await signInWithEmailAndPassword(auth, targetEmail, adminPassword);
      const { uid } = cred.user;

      let adminProfile: User | null = null;
      try {
        const userDoc = await getDoc(doc(db, "users", uid));
        if (userDoc.exists()) {
          adminProfile = userDoc.data() as User;
        }
      } catch (dbErr) {
        console.warn("Sandbox Mode: Firestore read bypassed.");
      }

      if (!adminProfile) {
        adminProfile = {
          id: uid,
          name: targetEmail.split("@")[0].toUpperCase(),
          email: targetEmail,
          role: "admin",
          createdAt: new Date().toISOString()
        };
        try {
          await setDoc(doc(db, "users", uid), adminProfile);
        } catch (dbErr) {
          console.warn("Sandbox Mode: Preset admin profile auto-generated.");
        }
      }

      onLoginSuccess(adminProfile);
    } catch (err: any) {
      console.warn("Admin auth failure:", err);
      if (err.code === "auth/operation-not-allowed" || (err.message && err.message.includes("operation-not-allowed"))) {
        setError(
          "Authentication provider 'Email/Password' is not enabled in your Firebase Console. " +
          "Please go to your Firebase Console -> Authentication -> Sign-in method, click 'Add new provider', select 'Email/Password', enable it, and save."
        );
      } else if (err.code === "auth/wrong-password" || err.code === "auth/invalid-credential" || err.code === "auth/user-not-found") {
        setError("Invalid administrator email or password.");
      } else {
        setError(err.message || "Administrator login failure occurred.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleShortcutLogin = async (presetEmail: string, presetName: string, presetRole: "admin" | "student", presetClass?: string) => {
    setLoading(true);
    setError("");

    try {
      let cred;
      const sharedAuthEmail = "student@quiz.com";
      const sharedAuthPassword = "StudentQuizShared88!";

      if (presetRole === "student") {
        const targetEmail = presetEmail.toLowerCase();
        // Generate a unique token/email based on preset student name + class + email
        const cleanName = presetName.trim().replace(/\s+/g, "_").toLowerCase();
        const cleanClass = (presetClass || "class_10").trim().replace(/\s+/g, "_").toLowerCase();
        const targetIdText = `std_${cleanName}_${cleanClass}_${targetEmail.replace(/[^a-zA-Z0-9]/g, "")}`;
        const resolvedUid = targetIdText.substring(0, 128);

        const presetProfile: User = {
          id: resolvedUid,
          name: presetName,
          email: presetEmail.toLowerCase(),
          role: "student",
          class: presetClass || "class_10",
          createdAt: new Date().toISOString()
        };

        localStorage.setItem("current_student_profile", JSON.stringify(presetProfile));

        try {
          cred = await signInWithEmailAndPassword(auth, sharedAuthEmail, sharedAuthPassword);
        } catch (signInErr: any) {
          if (signInErr.code === "auth/user-not-found" || signInErr.code === "auth/invalid-credential" || signInErr.code === "auth/wrong-password") {
            try {
              cred = await createUserWithEmailAndPassword(auth, sharedAuthEmail, sharedAuthPassword);
            } catch (createErr) {
              cred = await signInWithEmailAndPassword(auth, sharedAuthEmail, sharedAuthPassword);
            }
          } else {
            throw signInErr;
          }
        }

        try {
          await setDoc(doc(db, "users", resolvedUid), presetProfile, { merge: true });
        } catch (dbErr) {
          console.warn("Sandbox Mode: preset profile set skipped.");
        }

        onLoginSuccess(presetProfile);
      } else {
        const defaultSec = "secret123!";
        try {
          cred = await signInWithEmailAndPassword(auth, presetEmail.toLowerCase(), defaultSec);
        } catch (e: any) {
          if (e.code === "auth/user-not-found" || e.code === "auth/invalid-credential" || e.code === "auth/wrong-password") {
            cred = await createUserWithEmailAndPassword(auth, presetEmail.toLowerCase(), defaultSec);
          } else {
            throw e;
          }
        }

        const resolvedUid = cred.user.uid;
        const presetProfile: User = {
          id: resolvedUid,
          name: presetName,
          email: presetEmail.toLowerCase(),
          role: "admin",
          createdAt: new Date().toISOString()
        };

        try {
          await setDoc(doc(db, "users", resolvedUid), presetProfile, { merge: true });
        } catch (dbErr) {
          console.warn("Sandbox Mode: preset profile set skipped.");
        }

        onLoginSuccess(presetProfile);
      }
    } catch (err: any) {
      if (presetRole === "student") {
        localStorage.removeItem("current_student_profile");
      }
      if (err.code === "auth/operation-not-allowed" || (err.message && err.message.includes("operation-not-allowed"))) {
        setError(
          "Authentication provider 'Email/Password' is not enabled in your Firebase Console. " +
          "Please go to your Firebase Console -> Authentication -> Sign-in method, click 'Add new provider', select 'Email/Password', enable it, and save."
        );
      } else {
        setError(`Preset login failed: ${err.message}`);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`min-h-screen flex flex-col justify-between transition-colors duration-300 ${
      darkMode ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-950"
    }`}>
      {/* Header section with theme toggle */}
      <header className="p-5 flex justify-between items-center max-w-7xl mx-auto w-full">
        <div className="flex items-center space-x-2">
          <div className="bg-gradient-to-tr from-indigo-500 to-violet-600 text-white p-2 rounded-xl shadow-lg shadow-indigo-500/20">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <span className="font-sans font-extrabold tracking-tight text-xl bg-gradient-to-r from-indigo-400 to-violet-400 bg-clip-text text-transparent">IX-X-Computer Science Quiz</span>
        </div>
        <button
          onClick={onToggleDarkMode}
          className={`p-2.5 rounded-xl transition-all border cursor-pointer ${
            darkMode ? "border-slate-800 bg-slate-900 hover:bg-slate-850 text-indigo-400" : "border-slate-200 bg-white hover:bg-slate-100 text-slate-700"
          }`}
          title="Toggle Screen Theme"
        >
          {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
      </header>

      {/* Main Container */}
      <main className="flex-grow flex items-center justify-center p-4">
        <div className={`w-full max-w-md p-8 rounded-3xl shadow-2xl border transition-all ${
          darkMode ? "bg-slate-900/40 backdrop-blur-md border-slate-800/80 shadow-slate-950/50" : "bg-white border-slate-200 shadow-slate-200/55"
        }`}>
          <div className="text-center mb-8">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-indigo-500/10 flex items-center justify-center mb-4 border border-indigo-500/20">
              {isAdminMode ? (
                <ShieldCheck className="w-6 h-6 text-indigo-400" />
              ) : (
                <GraduationCap className="w-6 h-6 text-violet-400" />
              )}
            </div>
            <h1 className={`text-3xl font-extrabold tracking-tight mb-2 select-none ${
              darkMode ? "text-white" : "text-slate-900"
            }`}>
              {isAdminMode ? "Admin Portal" : "Student Portal"}
            </h1>
            <p className={`text-sm ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
              {isAdminMode ? "Access control pane and custom analytics" : "No password required! Simply fill your details below"}
            </p>
          </div>

          {error && (
            <div className="mb-5 p-4 rounded-2xl bg-red-500/15 border border-red-500/20 text-red-400 text-sm font-medium">
              {error}
            </div>
          )}

          <div className="space-y-4">
            {!isAdminMode ? (
              // Student Mode - Exactly 3 Fields
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-mono uppercase tracking-wider mb-1.5 text-slate-400 font-bold">First Name</label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500">
                        <UserIcon className="w-4 h-4" />
                      </span>
                      <input
                        type="text"
                        required
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="First name"
                        className={`w-full pl-10 pr-4 py-3 rounded-xl outline-none text-sm transition-all border ${
                          darkMode ? "bg-slate-950 border-slate-800 focus:border-indigo-500 text-slate-100 placeholder-slate-700" : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900 placeholder-slate-400"
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase tracking-wider mb-1.5 text-slate-400 font-bold">Last Name</label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500">
                        <UserIcon className="w-4 h-4" />
                      </span>
                      <input
                        type="text"
                        required
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="Last name"
                        className={`w-full pl-10 pr-4 py-3 rounded-xl outline-none text-sm transition-all border ${
                          darkMode ? "bg-slate-950 border-slate-800 focus:border-indigo-500 text-slate-100 placeholder-slate-700" : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900 placeholder-slate-400"
                        }`}
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider mb-1.5 text-slate-400 font-bold">Class / Grade</label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500">
                      <GraduationCap className="w-4 h-4" />
                    </span>
                    <input
                      type="text"
                      required
                      value={studentClass}
                      onChange={(e) => setStudentClass(e.target.value)}
                      placeholder="E.g., Class 10, Grade A"
                      className={`w-full pl-10 pr-4 py-3 rounded-xl outline-none text-sm transition-all border ${
                        darkMode ? "bg-slate-950 border-slate-800 focus:border-indigo-500 text-slate-100 placeholder-slate-700" : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900 placeholder-slate-400"
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider mb-1.5 text-slate-400 font-bold">Email Address</label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500">
                      <LogIn className="w-4 h-4" />
                    </span>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="E.g., student@test.com"
                      className={`w-full pl-10 pr-4 py-3 rounded-xl outline-none text-sm transition-all border ${
                        darkMode ? "bg-slate-950 border-slate-800 focus:border-indigo-500 text-slate-100 placeholder-slate-700" : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900 placeholder-slate-400"
                      }`}
                    />
                  </div>
                </div>
              </>
            ) : (
              // Admin Mode - Email & Password
              <>
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider mb-1.5 text-slate-400 font-bold">Admin Email Address</label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500">
                      <LogIn className="w-4 h-4" />
                    </span>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="E.g., admin@y.com"
                      className={`w-full pl-10 pr-4 py-3 rounded-xl outline-none text-sm transition-all border ${
                        darkMode ? "bg-slate-950 border-slate-800 focus:border-indigo-500 text-slate-100 placeholder-slate-700" : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900 placeholder-slate-400"
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider mb-1.5 text-slate-400 font-bold">Admin Password</label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500">
                      <Lock className="w-4 h-4" />
                    </span>
                    <input
                      type="password"
                      required
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="••••••••"
                      className={`w-full pl-10 pr-4 py-3 rounded-xl outline-none text-sm transition-all border ${
                        darkMode ? "bg-slate-950 border-slate-800 focus:border-indigo-500 text-slate-100 placeholder-slate-700" : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900 placeholder-slate-400"
                      }`}
                    />
                  </div>
                </div>
              </>
            )}

            {/* Exactly 2 Buttons: Student and Admin */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                disabled={loading}
                onClick={handleStudentAction}
                className={`flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl border transition-all cursor-pointer ${
                  loading ? "opacity-50 cursor-not-allowed" : ""
                } ${
                  !isAdminMode
                    ? "bg-gradient-to-tr from-indigo-500 to-violet-600 text-white border-indigo-500 shadow-md shadow-indigo-500/15 font-bold scale-[1.01]"
                    : darkMode ? "bg-slate-950 border-slate-800 hover:bg-slate-900 text-slate-300" : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700"
                }`}
              >
                <GraduationCap className="w-4 h-4" />
                <span className="text-xs font-bold tracking-tight">Student</span>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={handleAdminAction}
                className={`flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl border transition-all cursor-pointer ${
                  loading ? "opacity-50 cursor-not-allowed" : ""
                } ${
                  isAdminMode
                    ? "bg-gradient-to-tr from-indigo-500 to-violet-600 text-white border-indigo-500 shadow-md shadow-indigo-500/15 font-bold scale-[1.01]"
                    : darkMode ? "bg-slate-950 border-slate-800 hover:bg-slate-900 text-slate-300" : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700"
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span className="text-xs font-bold tracking-tight">Admin</span>
              </button>
            </div>
          </div>


        </div>
      </main>

      {/* Footer */}
      <footer className="p-4 text-center text-[11px] font-mono text-slate-500 tracking-tight">
        • IX-X-Computer Science Quiz  
      </footer>
    </div>
  );
}
