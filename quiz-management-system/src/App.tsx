import React, { useState, useEffect } from "react";
import AuthScreen from "./components/AuthScreen";
import AdminDashboard from "./components/AdminDashboard";
import StudentDashboard from "./components/StudentDashboard";
import { User } from "./types";
import { auth, db } from "./firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState<boolean>(true);
  const [darkMode, setDarkMode] = useState<boolean>(true); // Default to beautiful modern dark theme

  // Resolve authenticating sessions on boot
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setInitializing(true);
      if (firebaseUser) {
        // Authenticated as Shared Student - fetch their resolved profile from local storage and firestore
        if (firebaseUser.email === "student@quiz.com") {
          const localStudentProfile = localStorage.getItem("current_student_profile");
          if (localStudentProfile) {
            try {
              const parsedProfile = JSON.parse(localStudentProfile) as User;
              try {
                const uDoc = await getDoc(doc(db, "users", parsedProfile.id));
                if (uDoc.exists()) {
                  const updatedProfile = uDoc.data() as User;
                  setUser(updatedProfile);
                  localStorage.setItem("current_student_profile", JSON.stringify(updatedProfile));
                } else {
                  setUser(parsedProfile);
                }
              } catch (dbErr) {
                setUser(parsedProfile);
              }
            } catch (jsonErr) {
              setUser(null);
            }
          } else {
            // Signed into auth as student@quiz.com but missing local student identity context.
            // Do not force signOut here to avoid race conditions when submitting the login form.
            setUser(null);
          }
          setInitializing(false);
          return;
        }

        // Authenticated Admin - fetch their user node from Firestore
        try {
          const uDoc = await getDoc(doc(db, "users", firebaseUser.uid));
          if (uDoc.exists()) {
            setUser(uDoc.data() as User);
          } else {
            // Fallback node design if auth is authenticated but profile is not present yet
            const fallbackProfile: User = {
              id: firebaseUser.uid,
              name: firebaseUser.email?.split("@")[0] || "User",
              email: firebaseUser.email || "",
              role: firebaseUser.email === "harisjamal2k18@gmail.com" || firebaseUser.email === "admin@y.com" ? "admin" : "student",
              createdAt: new Date().toISOString()
            };
            setUser(fallbackProfile);
          }
        } catch (e) {
          console.info("Info: Session initialized in sandbox mode with fallback profile.");
          const fallbackProfile: User = {
            id: firebaseUser.uid,
            name: firebaseUser.email?.split("@")[0] || "User",
            email: firebaseUser.email || "",
            role: firebaseUser.email === "harisjamal2k18@gmail.com" || firebaseUser.email === "admin@y.com" ? "admin" : "student",
            createdAt: new Date().toISOString()
          };
          setUser(fallbackProfile);
        }
      } else {
        setUser(null);
      }
      setInitializing(false);
    });

    return () => unsubscribe();
  }, []);

  // Sync theme
  useEffect(() => {
    const savedTheme = localStorage.getItem("quiz_theme");
    if (savedTheme !== null) {
      setDarkMode(savedTheme === "dark");
    }
  }, []);

  // Update dynamic darkmode body styling when toggled
  useEffect(() => {
    const root = window.document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem("quiz_theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  const handleLoginSuccess = (loggedInUser: User) => {
    if (loggedInUser.role === "student") {
      localStorage.setItem("current_student_profile", JSON.stringify(loggedInUser));
    }
    setUser(loggedInUser);
  };

  const handleLogout = async () => {
    try {
      localStorage.removeItem("current_student_profile");
      await signOut(auth);
      setUser(null);
    } catch (e) {
      console.warn("Sign out fail:", e);
    }
  };

  if (initializing) {
    return (
      <div className={`min-h-screen flex flex-col items-center justify-center transition-colors duration-300 ${
        darkMode ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900"
      }`}>
        <div className="flex flex-col items-center space-y-4 font-mono">
          <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-400">Syncing security context...</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen transition-colors duration-300 ${
      darkMode ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900"
    }`}>
      {!user ? (
        <AuthScreen
          onLoginSuccess={handleLoginSuccess}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode(!darkMode)}
        />
      ) : user.role === "admin" ? (
        <AdminDashboard
          user={user}
          onLogout={handleLogout}
          darkMode={darkMode}
        />
      ) : (
        <StudentDashboard
          user={user}
          onLogout={handleLogout}
          darkMode={darkMode}
        />
      )}
    </div>
  );
}
