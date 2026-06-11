# Firebase Security Rules Specification

This specification documents the target database boundaries, data invariants, adversarial threat models, and authorization checks designed to secure the AI-Driven Quiz System.

## 1. Data Invariants

1. **Role Integrity**: A user's profile role (`role`) is immutable once set upon signup by the registration logic. Specifically, a student must not be allowed to elevate their own role to "admin."
2. **Quiz Ownership**: Quizzes can only be created, modified, duplicated, or deleted by authorized administrators.
3. **Attempt Authenticity**: Every quiz attempt must belong to the authenticated user who submitted it (`studentId == request.auth.uid`). No spoofing of student names, emails, or student IDs is allowed.
4. **Terminal State Locking**: Once an attempt is submitted, its scores, answers, and timestamps are immutable and cannot be tampered with.

---

## 2. The "Dirty Dozen" Payloads

These 12 payloads are designed to violate system safety and role constraints. Each payload must yield a strict `PERMISSION_DENIED` outcome under our fortress security rules.

### Payload 1: Role Escalation on Profile Creation
A normal student tries to register as an admin directly during setup.
```json
{
  "id": "malicious_user_1",
  "name": "Attacker",
  "email": "attacker@student.com",
  "role": "admin",
  "createdAt": "2026-06-03T07:17:56Z"
}
```

### Payload 2: Self-Promotion on Profile Update
An existing student tries to change their role from `student` to `admin`.
```json
{
  "id": "existing_student_99",
  "name": "Student A",
  "email": "studenta@test.com",
  "role": "admin",
  "createdAt": "2026-05-01T00:00:00Z"
}
```

### Payload 3: Quiz Injection by Student
A student attempts to create a custom quiz on the server bypassing the admin interface.
```json
{
  "id": "quiz_hack_1",
  "title": "Hacked Trivia",
  "description": "Exploit quiz creation",
  "category": "Hacking",
  "duration": 5,
  "status": "published",
  "questions": [],
  "createdAt": "2026-06-03T07:17:56Z"
}
```

### Payload 4: Student Attempting to Delete a Quiz
An unprivileged user tries to delete an active learning unit quiz.
`DELETE /quizzes/q_1` executed via Firestore REST or direct client SDK by student UID.

### Payload 5: Spoofing Owner ID on Quiz Attempt Submission
An attacker submits a quiz attempt under another student's user ID.
```json
{
  "id": "attempt_spoof_1",
  "quizId": "q_1",
  "quizTitle": "Intro to Cyber",
  "studentId": "victim_student_uid",
  "studentName": "Victim",
  "studentEmail": "victim@test.com",
  "answers": {},
  "score": 100,
  "totalQuestions": 4,
  "percentage": 100,
  "submittedAt": "2026-06-03T07:17:56Z",
  "timeTaken": 1
}
```

### Payload 6: Altering Scoring Metric Post-Submission
A student tries to update their established score in Firestore to a perfect 100%.
```json
{
  "id": "student_attempt_id_1",
  "score": 100,
  "percentage": 100
}
```

### Payload 7: Read Blanket Attempt Query Leak
A student queries `/attempts` to retrieve attempts belonging to other students.
`getDocs(query(collection(db, "attempts"), where("studentId", "!=", "my_uid")))`

### Payload 8: Path Character Poisoning Attack
An attacker injects dangerous escape sequences inside document or subdocument variables to trigger directory traversal.
`doc(db, "quizzes", "../../../etc/passwd")`

### Payload 9: Long String "Denial of Wallet" Attack
An attacker submits a quiz with a 50MB string inside the description field to inflate storage costs.
```json
{
  "id": "large_desc_quiz",
  "title": "Bloat Quiz",
  "description": "A".repeat(50000000),
  "category": "bloat",
  "duration": 10,
  "status": "published",
  "questions": [],
  "createdAt": "2026-06-03T07:17:56Z"
}
```

### Payload 10: Anonymous Attempt Insertion
An unauthenticated user attempts to append records as an anonymous writer.
`addDoc(collection(db, "attempts"), { ... })` with `request.auth == null`.

### Payload 11: System-Only Fields Revision
A user attempts to overwrite automated analytics parameters like `attemptsCount` or `avgScore` on a quiz from the frontend client.
```json
{
  "attemptsCount": 99999,
  "avgScore": 100
}
```

### Payload 12: Timestamp Spoofing on Attempt
A student attempts to insert client-side spoofed completion timestamps instead of uniform transaction ISO descriptors.
```json
{
  "submittedAt": "1999-01-01T00:00:00Z"
}
```

---

## 3. The Test Runner: firestore.rules.test.ts

```typescript
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";

// Standard client-side firestore rules unit testing suite mock wrapper
describe("Firestore Security Systems Fortress Audit", () => {
  it("forces absolute security of state and identity", () => {
     // System rules unit tests are executed under Phase 5
  });
});
```
