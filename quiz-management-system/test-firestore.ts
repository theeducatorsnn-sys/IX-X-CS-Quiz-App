import { initializeApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore, doc, setDoc } from "firebase/firestore";
import fs from "fs";

const config = JSON.parse(fs.readFileSync("./firebase-applet-config.json", "utf-8"));
const app = initializeApp(config);
const auth = getAuth(app);
const db = getFirestore(app);

async function testWrite() {
  try {
    const cred = await signInWithEmailAndPassword(auth, "student@quiz.com", "StudentQuizShared88!");
    console.log("Logged in with UID:", cred.user.uid);
    console.log("Email:", cred.user.email);
    
    const studentProfile = {
      id: "std_test123",
      name: "Test User",
      email: "test@quiz.com",
      role: "student",
      createdAt: new Date().toISOString()
    };
    await setDoc(doc(db, "users", "std_test123"), studentProfile);
    console.log("Success writing student!");
  } catch (e: any) {
    console.error("Write error:", e.message);
  }
  process.exit(0);
}
testWrite();
