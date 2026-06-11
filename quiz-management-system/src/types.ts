export type Role = 'admin' | 'student';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
  class?: string;
}

export type QuestionType = 'mcq' | 'true_false' | 'fill_blank' | 'short_answer';

export interface Question {
  id: string;
  type: QuestionType;
  questionText: string;
  options?: string[]; // MCQ: list of options. True/False: pre-populated standard [True, False].
  correctAnswer: string; // Correct answer text / selection
  points: number;
}

export interface Quiz {
  id: string;
  title: string;
  description: string;
  instructions: string;
  category: string;
  duration: number; // in minutes
  status: 'published' | 'draft';
  questions: Question[];
  attemptsCount: number;
  avgScore: number;
  createdAt: string;
}

export interface Attempt {
  id: string;
  quizId: string;
  quizTitle: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  answers: Record<string, string>; // questionId -> studentAnswer
  score: number; // points secured
  totalPoints: number; // possible points
  totalMarks?: number; // total possible marks (additional field)
  totalQuestions: number;
  percentage: number;
  submittedAt: string;
  timeTaken: number; // in seconds
}

export interface DashboardStats {
  totalQuizzes: number;
  totalStudents: number;
  totalAttempts: number;
  avgScore: number;
  categoryDistribution: { category: string; count: number }[];
  quizPerformance: { title: string; avgScore: number; attempts: number }[];
}
