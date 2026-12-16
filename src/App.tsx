import { useState } from 'react';
import { signOut } from 'firebase/auth';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthScreen } from './components/AuthScreen';
import { AvatarCreator } from './components/AvatarCreator';
import { GamePlayView } from './components/GamePlayView';
import { LandingPage } from './components/LandingPage';
import { TeacherDashboard } from './components/TeacherDashboard';
import { setAuthToken } from './lib/api';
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

export default function App() {
  const [screen, setScreen] = useState<Screen>('landing');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [school, setSchool] = useState<SchoolInfo | null>(null);
  const [_classRoom, setClassRoom] = useState<ClassInfo | null>(null);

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

  if (screen === 'landing') {
    return <LandingPage onStartLogin={() => setScreen('auth')} />;
  }

  if (screen === 'auth' || !user) {
    return (
      <AuthScreen
        onBack={() => setScreen('landing')}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  if (screen === 'avatar') {
    return (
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
  }

  if (screen === 'teacher_dashboard' && (user.role === 'teacher' || user.role === 'admin')) {
    return (
      <TeacherDashboard
        user={user}
        onBackToGame={() => setScreen('play')}
      />
    );
  }

  if (screen === 'admin_dashboard' && user.role === 'admin') {
    return (
      <AdminDashboard
        user={user}
        onBackToGame={() => setScreen('play')}
      />
    );
  }

  return (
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
