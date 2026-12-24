import { useEffect, useRef, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthScreen } from './components/AuthScreen';
import { AvatarCreator } from './components/AvatarCreator';
import {
  BackgroundMusicFloatingControl,
  BackgroundMusicProvider,
} from './components/BackgroundMusicProvider';
import { GamePlayView } from './components/GamePlayView';
import { LandingPage } from './components/LandingPage';
import { OfflineIndicator } from './components/PWAInstallUI';
import { TeacherDashboard } from './components/TeacherDashboard';
import { apiFetch, setAuthToken } from './lib/api';
import { auth } from './lib/firebase';
import { updateLocalAccountProfile } from './lib/localAuthFallback';
import type { ClassInfo, SchoolInfo, UserProfile } from './types/game';

type Screen =
  | 'landing'
  | 'auth'
  | 'avatar'
  | 'play'
  | 'teacher_dashboard'
  | 'admin_dashboard';

const OWNER_ADMIN_EMAIL = 'opa.alam03@gmail.com';

export default function App() {
  const [screen, setScreen] = useState<Screen>('landing');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [school, setSchool] = useState<SchoolInfo | null>(null);
  const [classRoom, setClassRoom] = useState<ClassInfo | null>(null);
  const [restoringSession, setRestoringSession] = useState(true);
  const userRef = useRef<UserProfile | null>(user);
  userRef.current = user;
  void classRoom;

  const handleAuthenticated = (
    loggedUser: UserProfile,
    loggedSchool: SchoolInfo | null,
    loggedClass: ClassInfo | null,
    isNewAccount = false,
  ) => {
    setUser(loggedUser);
    setSchool(loggedSchool);
    setClassRoom(loggedClass);

    if (loggedUser.role === 'admin') {
      setScreen('admin_dashboard');
    } else if (loggedUser.role === 'teacher') {
      setScreen('teacher_dashboard');
    } else if (isNewAccount || !loggedUser.avatarConfig) {
      // New student customizes avatar before entering SMILE CENTRAL
      setScreen('avatar');
    } else {
      // Returning student enters the game directly at their saved island and level
      setScreen('play');
    }
  };

  // Automatically restore Google/Firebase sessions once on initial reload (keeps classroom tokens memory-only)
  useEffect(() => {
    let active = true;
    let handled = false;
    let unsub: (() => void) | null = null;
    unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active || handled) return;
      handled = true;
      unsub?.();
      if (!fbUser || fbUser.isAnonymous || !fbUser.emailVerified || userRef.current) {
        setRestoringSession(false);
        return;
      }
      try {
        const idToken = await fbUser.getIdToken();
        setAuthToken(idToken, 'firebase');
        const me = await apiFetch<{
          user: UserProfile;
          school: SchoolInfo | null;
          classRoom: ClassInfo | null;
        }>('/api/me');
        if (!active) return;
        handleAuthenticated(me.user, me.school ?? null, me.classRoom ?? null, false);
      } catch {
        // Fallback profile when SQL backend is unreachable so signed-in Google users aren't kicked out
        if (!active) return;
        const emailLower = (fbUser.email || '').trim().toLowerCase();
        const isOwnerAdmin = emailLower === OWNER_ADMIN_EMAIL;
        const displayName = (fbUser.displayName || emailLower.split('@')[0] || 'Petualang').slice(0, 40);
        const fallbackUser: UserProfile = {
          id: 0,
          uid: fbUser.uid,
          email: fbUser.email || `${fbUser.uid}@smilelearningquest.local`,
          username: null,
          displayName,
          role: isOwnerAdmin ? 'admin' : 'student',
          schoolId: null,
          classId: null,
          gradeLevel: 7,
          religion: 'Islam',
          currentIsland: 'smile-central',
          avatarConfig: {
            gender: 'male',
            hairStyle: 'short',
            hairColor: '#1E293B',
            shirtColor: '#2563EB',
            pantsColor: '#1E3A8A',
            shoeColor: '#FFFFFF',
            skinColor: '#F3C6A5',
            accessory: 'backpack',
            characterName: displayName.split(' ')[0] || 'Petualang',
          },
          xp: 0,
          coins: 50,
          level: 1,
          hearts: 5,
          maxHearts: 5,
          collectedKeys: [],
          badges: [],
          unlockedAccessories: ['none', 'backpack', 'glasses'],
          premiumUnlocked: false,
        };
        handleAuthenticated(fallbackUser, null, null, false);
      } finally {
        if (active) setRestoringSession(false);
      }
    });
    return () => {
      active = false;
      unsub?.();
    };
  }, []);

  const handleLogout = async () => {
    setAuthToken(null, null);
    try {
      await signOut(auth);
    } catch {
      // ignore if classroom session
    }
    setUser(null);
    setSchool(null);
    setClassRoom(null);
    setScreen('landing');
  };

  let activeContent: ReactNode;
  if (restoringSession && !user) {
    activeContent = (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <div className="text-center space-y-2">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-emerald-400 border-t-transparent" />
          <p className="text-sm font-bold text-slate-200">Memulihkan sesi petualangan...</p>
        </div>
      </div>
    );
  } else if (screen === 'landing') {
    activeContent = <LandingPage onStartLogin={() => setScreen('auth')} />;
  } else if (screen === 'auth' || !user) {
    activeContent = (
      <AuthScreen
        onBack={() => setScreen('landing')}
        onAuthenticated={handleAuthenticated}
      />
    );
  } else if (screen === 'avatar') {
    activeContent = (
      <AvatarCreator
        user={user}
        onSaved={(updated) => {
          updateLocalAccountProfile(updated);
          setUser(updated);
          setScreen('play');
        }}
        onCancel={user.avatarConfig ? () => setScreen('play') : undefined}
      />
    );
  } else if (screen === 'teacher_dashboard' && (user.role === 'teacher' || user.role === 'admin')) {
    activeContent = (
      <TeacherDashboard
        user={user}
        onBackToGame={() => setScreen('play')}
      />
    );
  } else if (screen === 'admin_dashboard' && user.role === 'admin') {
    activeContent = (
      <AdminDashboard
        user={user}
        onBackToGame={() => setScreen('play')}
      />
    );
  } else {
    activeContent = (
      <GamePlayView
        user={user}
        school={school}
        onUserUpdated={(updated) => {
          updateLocalAccountProfile(updated);
          setUser(updated);
        }}
        onOpenAvatar={() => setScreen('avatar')}
        onOpenTeacherDashboard={() => setScreen('teacher_dashboard')}
        onOpenAdminDashboard={() => setScreen('admin_dashboard')}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <BackgroundMusicProvider>
      <OfflineIndicator />
      {activeContent}
      {screen !== 'play' && screen !== 'landing' && <BackgroundMusicFloatingControl />}
    </BackgroundMusicProvider>
  );
}
