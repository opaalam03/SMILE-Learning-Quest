import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, Plus, Trash2, Users } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ClassInfo, QuestInfo, UserProfile } from '../types/game';

interface TeacherDashboardProps {
  user: UserProfile;
  onBackToGame: () => void;
}

interface StudentStat {
  id: number;
  displayName: string;
  classId: number | null;
  className: string;
  gradeLevel: number;
  xp: number;
  coins: number;
  level: number;
  completedQuests: number;
  totalAttempts: number;
  literacyAccuracy: number | null;
  numeracyAccuracy: number | null;
}

interface CompetencyStat {
  competency: string;
  total: number;
  correct: number;
}

interface AttemptHistory {
  id: number;
  studentName: string;
  islandSlug: string;
  competency: string;
  isCorrect: boolean;
  xpAwarded: number;
  answeredAt: string;
}

interface BankQuestion {
  id: number;
  questId: number | null;
  islandSlug: string;
  gradeLevel: number;
  competency: string;
  indicator: string;
  difficulty: string;
  questionFormat: string;
  promptText: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  isActive: boolean;
}

export function TeacherDashboard({ user, onBackToGame }: TeacherDashboardProps) {
  const [tab, setTab] = useState<'students' | 'questions'>('students');
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<number | 'all'>('all');
  const [students, setStudents] = useState<StudentStat[]>([]);
  const [competencies, setCompetencies] = useState<CompetencyStat[]>([]);
  const [history, setHistory] = useState<AttemptHistory[]>([]);
  const [bankQuestions, setBankQuestions] = useState<BankQuestion[]>([]);
  const [quests, setQuests] = useState<QuestInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create question form state
  const [islandSlug, setIslandSlug] = useState('literacy-island');
  const [questId, setQuestId] = useState<number | ''>('');
  const [gradeLevel, setGradeLevel] = useState(7);
  const [difficulty, setDifficulty] = useState('HOTS');
  const [questionFormat, setQuestionFormat] = useState('passage');
  const [competency, setCompetency] = useState('');
  const [indicator, setIndicator] = useState('');
  const [passageTitle, setPassageTitle] = useState('');
  const [passageBody, setPassageBody] = useState('');
  const [promptText, setPromptText] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctIndex, setCorrectIndex] = useState(0);
  const [explanation, setExplanation] = useState('');
  const [savingQ, setSavingQ] = useState(false);
  const [qMsg, setQMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, bq] = await Promise.all([
        apiFetch<{
          classes: ClassInfo[];
          students: StudentStat[];
          competencies: CompetencyStat[];
          recentHistory: AttemptHistory[];
        }>('/api/teacher/overview'),
        apiFetch<{ questions: BankQuestion[]; quests: QuestInfo[] }>('/api/teacher/questions'),
      ]);
      setClasses(ov.classes);
      setStudents(ov.students);
      setCompetencies(ov.competencies);
      setHistory(ov.recentHistory);
      setBankQuestions(bq.questions);
      setQuests(bq.quests);
      if (bq.quests[0] && questId === '') {
        setQuestId(bq.quests[0].id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat Dashboard Guru.');
    } finally {
      setLoading(false);
    }
  }, [questId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingQ(true);
    setQMsg(null);
    setError(null);
    try {
      const stimulusData =
        passageTitle.trim() || passageBody.trim()
          ? {
              passageTitle: passageTitle.trim() || undefined,
              passageBody: passageBody.trim() || undefined,
            }
          : null;

      await apiFetch('/api/teacher/questions', {
        method: 'POST',
        body: JSON.stringify({
          questId: questId || null,
          islandSlug,
          gradeLevel,
          competency,
          indicator: indicator || competency,
          difficulty,
          questionFormat,
          promptText,
          stimulusData,
          options: [optA, optB, optC, optD],
          correctIndex,
          explanation,
        }),
      });
      setPromptText('');
      setPassageTitle('');
      setPassageBody('');
      setOptA('');
      setOptB('');
      setOptC('');
      setOptD('');
      setExplanation('');
      setQMsg('Soal baru berhasil ditambahkan ke Bank Soal!');
      loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan soal.');
    } finally {
      setSavingQ(false);
    }
  };

  const handleDeactivateQuestion = async (id: number) => {
    try {
      await apiFetch(`/api/teacher/questions/${id}`, { method: 'DELETE' });
      loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menonaktifkan soal.');
    }
  };

  const filteredStudents =
    selectedClassId === 'all'
      ? students
      : students.filter((s) => s.classId === selectedClassId);

  const avgLit = (() => {
    const valid = filteredStudents.filter((s) => s.literacyAccuracy !== null);
    if (!valid.length) return '-';
    return `${Math.round(valid.reduce((acc, s) => acc + (s.literacyAccuracy || 0), 0) / valid.length)}%`;
  })();

  const avgNum = (() => {
    const valid = filteredStudents.filter((s) => s.numeracyAccuracy !== null);
    if (!valid.length) return '-';
    return `${Math.round(valid.reduce((acc, s) => acc + (s.numeracyAccuracy || 0), 0) / valid.length)}%`;
  })();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-emerald-700">
              SMILE LEARNING QUEST · Dashboard Pemantauan Guru ({user.displayName})
            </div>
            <h1 className="text-xl font-extrabold text-slate-900">
              Analitik Pembelajaran & Bank Soal HOTS
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setTab('students')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  tab === 'students' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Siswa & Kompetensi</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('questions')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  tab === 'questions' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Bank Soal ({bankQuestions.filter((q) => q.isActive).length})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onBackToGame}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
              <span>Kembali ke Dunia 3D</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8 space-y-6">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Memuat data pembelajaran...</div>
        ) : tab === 'students' ? (
          <>
            {/* KPI Summary */}
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="text-xs font-medium text-slate-500">Total Siswa Terpantau</div>
                <div className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                  {filteredStudents.length}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="text-xs font-medium text-slate-500">Rata-Rata Literasi</div>
                <div className="mt-1 text-2xl font-extrabold text-blue-700 tabular-nums">
                  {avgLit}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="text-xs font-medium text-slate-500">Rata-Rata Numerasi</div>
                <div className="mt-1 text-2xl font-extrabold text-amber-600 tabular-nums">
                  {avgNum}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="text-xs font-medium text-slate-500">Total Pengerjaan Soal</div>
                <div className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
                  {filteredStudents.reduce((acc, s) => acc + s.totalAttempts, 0)}
                </div>
              </div>
            </div>

            {/* Class Filter & Student Table */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-base font-extrabold text-slate-900">
                  Daftar Progres Siswa per Kelas
                </h2>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500">Filter Kelas:</span>
                  <select
                    value={selectedClassId}
                    onChange={(e) =>
                      setSelectedClassId(e.target.value === 'all' ? 'all' : Number(e.target.value))
                    }
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                  >
                    <option value="all">Semua Kelas</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        Kelas {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Nama Siswa</th>
                      <th className="px-4 py-3 font-semibold">Kelas</th>
                      <th className="px-4 py-3 font-semibold text-right">Level / XP</th>
                      <th className="px-4 py-3 font-semibold text-right">Misi Selesai</th>
                      <th className="px-4 py-3 font-semibold text-right">Akurasi Literasi</th>
                      <th className="px-4 py-3 font-semibold text-right">Akurasi Numerasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                          Belum ada siswa terdaftar di kelas ini.
                        </td>
                      </tr>
                    ) : (
                      filteredStudents.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-bold text-slate-900">{s.displayName}</td>
                          <td className="px-4 py-3 text-slate-600">{s.className}</td>
                          <td className="px-4 py-3 text-right font-mono-tabular">
                            Lv.{s.level} · {s.xp} XP
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">{s.completedQuests}</td>
                          <td className="px-4 py-3 text-right font-semibold text-blue-700 tabular-nums">
                            {s.literacyAccuracy !== null ? `${s.literacyAccuracy}%` : '-'}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-amber-700 tabular-nums">
                            {s.numeracyAccuracy !== null ? `${s.numeracyAccuracy}%` : '-'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Competency Mastery & Recent History */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="text-base font-extrabold text-slate-900">
                  Perkembangan Kompetensi
                </h2>
                {competencies.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada riwayat jawaban siswa.</p>
                ) : (
                  <div className="space-y-3">
                    {competencies.map((c) => {
                      const pct = Math.round((c.correct / Math.max(1, c.total)) * 100);
                      return (
                        <div key={c.competency} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-800">{c.competency}</span>
                            <span className="font-mono-tabular text-slate-600">
                              {pct}% ({c.correct}/{c.total})
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full bg-blue-600"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="text-base font-extrabold text-slate-900">
                  Riwayat Pengerjaan Terbaru
                </h2>
                {history.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada pengerjaan soal tercatat.</p>
                ) : (
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {history.map((h) => (
                      <div key={h.id} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <div className="font-bold text-slate-900">{h.studentName}</div>
                          <div className="text-slate-500">
                            {h.competency} · {h.islandSlug}
                          </div>
                        </div>
                        <div className="text-right tabular-nums">
                          <div
                            className={`font-bold ${
                              h.isCorrect ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {h.isCorrect ? 'Benar' : 'Belum Tepat'}
                          </div>
                          <div className="text-slate-400">+{h.xpAwarded} XP</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          /* Question Bank Tab */
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <form
              onSubmit={handleCreateQuestion}
              className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 space-y-4 h-fit"
            >
              <div className="flex items-center gap-2 font-extrabold text-slate-900">
                <Plus className="h-4 w-4 text-blue-700" />
                <span>Tambah Soal HOTS Baru</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Pulau</label>
                  <select
                    value={islandSlug}
                    onChange={(e) => setIslandSlug(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  >
                    <option value="english-island">Lv.1+ · Kampung Inggris Island</option>
                    <option value="smile-central">Lv.1 · Smile Central</option>
                    <option value="literacy-island">Lv.2 · Literacy Island</option>
                    <option value="numeracy-island">Lv.2 · Numeracy Island</option>
                    <option value="hots-island">Lv.3 · HOTS Island</option>
                    <option value="life-skill-island">Lv.4 · Life Skill & Integrity</option>
                    <option value="harmony-island">Lv.5 · Harmony & Faith</option>
                    <option value="master-island">Lv.6 · Master Island</option>
                    <option value="innovation-island">Lv.7 · Innovation Island</option>
                    <option value="summit-island">Lv.8 · Champion Summit</option>
                    <option value="bonus-sky-arena">Lv.9 · Bonus Sky Circuit</option>
                    <option value="bonus-galaxy-festival">Lv.10 · Bonus Starlight Festival</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Misi Terkait</label>
                  <select
                    value={questId}
                    onChange={(e) => setQuestId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  >
                    {quests.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas</label>
                  <select
                    value={gradeLevel}
                    onChange={(e) => setGradeLevel(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 text-xs"
                  >
                    <option value={7}>VII</option>
                    <option value={8}>VIII</option>
                    <option value={9}>IX</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kesulitan</label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 text-xs"
                  >
                    <option value="Mudah">Mudah</option>
                    <option value="Sedang">Sedang</option>
                    <option value="HOTS">HOTS</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Format</label>
                  <select
                    value={questionFormat}
                    onChange={(e) => setQuestionFormat(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 text-xs"
                  >
                    <option value="passage">Bacaan</option>
                    <option value="case_study">Studi Kasus</option>
                    <option value="text">Teks</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Kompetensi</label>
                <input
                  type="text"
                  required
                  value={competency}
                  onChange={(e) => setCompetency(e.target.value)}
                  placeholder="Misal: Evaluasi Informasi & Penalaran Kritis"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Indikator Soal</label>
                <input
                  type="text"
                  value={indicator}
                  onChange={(e) => setIndicator(e.target.value)}
                  placeholder="Misal: Siswa dapat menilai validitas argumen teks"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Judul Teks / Stimulus (Opsional)
                </label>
                <input
                  type="text"
                  value={passageTitle}
                  onChange={(e) => setPassageTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Isi Bacaan / Konteks Kasus (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={passageBody}
                  onChange={(e) => setPassageBody(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pertanyaan</label>
                <textarea
                  rows={2}
                  required
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 gap-2">
                {[
                  { label: 'Pilihan A', val: optA, set: setOptA },
                  { label: 'Pilihan B', val: optB, set: setOptB },
                  { label: 'Pilihan C', val: optC, set: setOptC },
                  { label: 'Pilihan D', val: optD, set: setOptD },
                ].map((o, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="correctIdx"
                      checked={correctIndex === idx}
                      onChange={() => setCorrectIndex(idx)}
                      title="Tandai sebagai jawaban benar"
                    />
                    <input
                      type="text"
                      required
                      placeholder={o.label}
                      value={o.val}
                      onChange={(e) => o.set(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pembahasan Jawaban
                </label>
                <textarea
                  rows={2}
                  required
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="Jelaskan langkah penalaran menuju jawaban yang benar..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              {qMsg && (
                <div className="rounded-lg bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-800">
                  {qMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={savingQ}
                className="w-full rounded-xl bg-blue-700 py-2.5 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
              >
                {savingQ ? 'Menyimpan...' : 'Simpan ke Bank Soal'}
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              {bankQuestions
                .filter((q) => q.isActive)
                .map((q) => (
                  <div
                    key={q.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="text-xs font-semibold text-blue-700">
                        {q.islandSlug.toUpperCase()} · Kelas {q.gradeLevel} · {q.difficulty} ·{' '}
                        {q.competency}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeactivateQuestion(q.id)}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        title="Nonaktifkan soal"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="text-sm font-bold text-slate-900">{q.promptText}</p>
                    <div className="grid grid-cols-1 gap-1 text-xs text-slate-600 sm:grid-cols-2">
                      {q.options.map((opt, idx) => (
                        <div
                          key={idx}
                          className={idx === q.correctIndex ? 'font-bold text-emerald-700' : ''}
                        >
                          {['A', 'B', 'C', 'D'][idx]}. {opt}
                        </div>
                      ))}
                    </div>
                    <div className="border-t border-slate-100 pt-2 text-xs text-slate-500">
                      <strong>Pembahasan:</strong> {q.explanation}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
