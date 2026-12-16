import { useEffect, useRef, useState } from 'react';
import {
  ArcRotateCamera,
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  HemisphericLight,
  MeshBuilder,
  Scene,
  StandardMaterial,
  Vector3,
} from '@babylonjs/core';
import { Check, Coins, Lock, Sparkles } from 'lucide-react';
import { animateAvatarRig, buildAvatarRig } from '../babylon/avatarBuilder';
import { apiFetch } from '../lib/api';
import { updateLocalAccountProfile } from '../lib/localAuthFallback';
import type { AvatarConfig, RewardItem, UserProfile } from '../types/game';

interface AvatarCreatorProps {
  user: UserProfile;
  onSaved: (updatedUser: UserProfile) => void;
  onCancel?: () => void;
}

const SHIRT_COLORS = ['#2563EB', '#10B981', '#FACC15', '#EF4444', '#0EA5E9', '#1E293B'];
const PANTS_COLORS = ['#1E3A8A', '#0F172A', '#334155', '#065F46', '#78350F', '#4C1D95', '#991B1B'];
const SHOE_COLORS = ['#FFFFFF', '#0F172A', '#2563EB', '#EF4444', '#FACC15', '#10B981', '#78350F'];
const HAIR_COLORS = ['#1E293B', '#451A03', '#78350F', '#312E81'];
const SKIN_COLORS = ['#FDE2C8', '#F3C6A5', '#D99B72', '#B5744B'];

const SMILE_LOGO_SRC = '/assets/SMILE_logo_transparent.png';

export function AvatarCreator({ user, onSaved, onCancel }: AvatarCreatorProps) {
  const initial: AvatarConfig = user.avatarConfig || {
    gender: 'male',
    hairStyle: 'short',
    hairColor: '#1E293B',
    shirtColor: '#2563EB',
    pantsColor: '#1E3A8A',
    shoeColor: '#FFFFFF',
    skinColor: '#F3C6A5',
    accessory: 'backpack',
    characterName: user.displayName.split(' ')[0] || 'Petualang',
  };

  const [config, setConfig] = useState<AvatarConfig>(initial);
  const [unlockedAcc, setUnlockedAcc] = useState<string[]>(
    user.unlockedAccessories || ['none', 'backpack', 'glasses'],
  );
  const [coins, setCoins] = useState<number>(user.coins);
  const [rewards, setRewards] = useState<RewardItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    apiFetch<{ rewards: RewardItem[] }>('/api/world/data')
      .then((res) => setRewards(res.rewards.filter((r) => r.category === 'accessory')))
      .catch(() => {});
  }, []);

  // Live 3D Avatar Preview in Babylon.js
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let engine: Engine;
    try {
      engine = new Engine(canvas, true);
      setWebglUnavailable(false);
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.93, 0.96, 1, 1);

    const camera = new ArcRotateCamera('avCam', Math.PI / 2.3, Math.PI / 2.4, 4.3, new Vector3(0, 1.1, 0), scene);
    camera.attachControl(canvas, true);
    camera.lowerRadiusLimit = 3.2;
    camera.upperRadiusLimit = 6.2;

    const hemi = new HemisphericLight('avHemi', new Vector3(0, 1, 0), scene);
    hemi.intensity = 0.9;
    const dir = new DirectionalLight('avDir', new Vector3(-0.4, -1, 0.5), scene);
    dir.intensity = 0.85;

    const pedestal = MeshBuilder.CreateCylinder('pedestal', { diameter: 2.1, height: 0.25, tessellation: 20 }, scene);
    pedestal.position.y = -0.12;
    const pedMat = new StandardMaterial('pedMat', scene);
    pedMat.diffuseColor = Color3.FromHexString('#1D4ED8');
    pedestal.material = pedMat;

    const rig = buildAvatarRig(scene, 'preview', config, config.characterName || 'Petualang');

    scene.onBeforeRenderObservable.add(() => {
      const dt = Math.min(0.05, engine.getDeltaTime() / 1000);
      rig.root.rotation.y += dt * 0.55;
      animateAvatarRig(rig, 'idle', dt);
    });

    engine.runRenderLoop(() => scene.render());
    const onResize = () => engine.resize();
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      scene.dispose();
      engine.dispose();
    };
  }, [config]);

  const handleUnlockAccessory = async (code: string) => {
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch<{ user: UserProfile; message: string }>('/api/rewards/unlock', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setCoins(res.user.coins);
      setUnlockedAcc(res.user.unlockedAccessories);
      setConfig((prev) => ({ ...prev, accessory: code as AvatarConfig['accessory'] }));
      setMessage(res.message);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal membuka aksesori.');
    }
  };

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    const safeName = config.characterName.trim() || user.displayName || 'Petualang';
    const payloadConfig: AvatarConfig = {
      ...config,
      characterName: safeName.slice(0, 24),
    };
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/me/avatar', {
        method: 'PATCH',
        body: JSON.stringify({ avatarConfig: payloadConfig }),
      });
      onSaved(res.user);
    } catch (err: unknown) {
      if (user.id === 0) {
        const updatedLocal: UserProfile = { ...user, avatarConfig: payloadConfig };
        updateLocalAccountProfile(updatedLocal);
        onSaved(updatedLocal);
      } else {
        setError(err instanceof Error ? err.message : 'Gagal menyimpan avatar.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <img
              src={SMILE_LOGO_SRC}
              alt="Logo SMILE"
              referrerPolicy="no-referrer"
              className="h-12 w-auto object-contain shrink-0"
            />
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900">Kustomisasi Avatar Penjelajah</h1>
              <p className="text-sm text-slate-600">
                Akun aktif! Rancang karaktermu atau langsung masuk ke SMILE CENTRAL (Level {user.level})
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm font-bold text-amber-800 tabular-nums">
              <Coins className="h-4 w-4 text-amber-600" />
              <span>{coins} Koin</span>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              <span>{saving ? 'Menyimpan...' : 'Masuk Dunia 3D'}</span>
            </button>
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Lewati
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* 3D Preview Panel */}
          <div className="lg:col-span-5 flex flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
            <div className="relative h-[380px] w-full bg-sky-50 flex items-center justify-center">
              {webglUnavailable ? (
                <div className="p-6 text-center space-y-2">
                  <div className="mx-auto h-16 w-16 rounded-full bg-blue-100 flex items-center justify-center text-2xl font-extrabold text-blue-700">
                    {(config.characterName || user.displayName || 'S').slice(0, 1).toUpperCase()}
                  </div>
                  <div className="text-sm font-bold text-slate-800">
                    Pratinjau 3D tidak tersedia di perangkat ini
                  </div>
                  <p className="text-xs text-slate-500">
                    Anda tetap dapat memilih warna pakaian &amp; langsung masuk ke dunia belajar.
                  </p>
                </div>
              ) : (
                <>
                  <canvas ref={canvasRef} className="h-full w-full block outline-none" />
                  <div className="absolute bottom-3 left-3 rounded-lg bg-slate-900/70 px-3 py-1 text-xs font-medium text-white">
                    Geser untuk memutar karakter 3D
                  </div>
                </>
              )}
            </div>
            <div className="border-t border-slate-100 p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Karakter
                </label>
                <input
                  type="text"
                  maxLength={24}
                  value={config.characterName}
                  onChange={(e) => setConfig({ ...config, characterName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Customization Controls */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 space-y-6 shadow-sm">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">Karakter</label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'male', label: 'Siswa Putra' },
                      { id: 'female', label: 'Siswa Putri' },
                    ] as const
                  ).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() =>
                        setConfig({
                          ...config,
                          gender: g.id,
                          hairStyle: g.id === 'female' ? 'bob' : 'short',
                        })
                      }
                      className={`rounded-lg border py-2.5 text-xs font-bold cursor-pointer ${
                        config.gender === g.id
                          ? 'border-blue-700 bg-blue-50 text-blue-800'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">Gaya Rambut</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'short', label: 'Pendek Rapi' },
                      { id: 'spiky', label: 'Spiky' },
                      { id: 'bob', label: 'Bob' },
                      { id: 'ponytail', label: 'Kuncir' },
                      { id: 'long', label: 'Gondrong' },
                      { id: 'bald', label: 'Botak' },
                    ] as const
                  ).map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setConfig({ ...config, hairStyle: h.id })}
                      className={`rounded-lg border py-2 text-xs font-semibold cursor-pointer ${
                        config.hairStyle === h.id
                          ? 'border-blue-700 bg-blue-50 text-blue-800'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {h.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Color Palettes */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">Warna Baju</label>
                <div className="flex flex-wrap gap-2">
                  {SHIRT_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setConfig({ ...config, shirtColor: hex })}
                      style={{ backgroundColor: hex }}
                      className={`h-8 w-8 rounded-full border-2 cursor-pointer ${
                        config.shirtColor === hex ? 'border-slate-900 scale-110' : 'border-slate-200'
                      }`}
                      aria-label={`Warna baju ${hex}`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">Warna Celana / Rok</label>
                <div className="flex flex-wrap gap-2">
                  {PANTS_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setConfig({ ...config, pantsColor: hex })}
                      style={{ backgroundColor: hex }}
                      className={`h-8 w-8 rounded-full border-2 cursor-pointer ${
                        config.pantsColor === hex ? 'border-slate-900 scale-110' : 'border-slate-200'
                      }`}
                      aria-label={`Warna celana ${hex}`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">Warna Rambut</label>
                <div className="flex flex-wrap gap-2">
                  {HAIR_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setConfig({ ...config, hairColor: hex })}
                      style={{ backgroundColor: hex }}
                      className={`h-8 w-8 rounded-full border-2 cursor-pointer ${
                        config.hairColor === hex ? 'border-blue-600 scale-110' : 'border-slate-200'
                      }`}
                      aria-label={`Warna rambut ${hex}`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">Warna Sepatu</label>
                <div className="flex flex-wrap gap-2">
                  {SHOE_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setConfig({ ...config, shoeColor: hex })}
                      style={{ backgroundColor: hex }}
                      className={`h-8 w-8 rounded-full border-2 cursor-pointer ${
                        (config.shoeColor || '#FFFFFF') === hex
                          ? 'border-blue-600 scale-110'
                          : 'border-slate-300'
                      }`}
                      aria-label={`Warna sepatu ${hex}`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">Warna Kulit</label>
                <div className="flex flex-wrap gap-2">
                  {SKIN_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setConfig({ ...config, skinColor: hex })}
                      style={{ backgroundColor: hex }}
                      className={`h-8 w-8 rounded-full border-2 cursor-pointer ${
                        config.skinColor === hex ? 'border-slate-900 scale-110' : 'border-slate-200'
                      }`}
                      aria-label={`Warna kulit ${hex}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Accessories & Coin Unlock */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">
                Aksesori Penjelajah
              </label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {(
                  [
                    { id: 'none', name: 'Tanpa Aksesori', cost: 0 },
                    { id: 'backpack', name: 'Ransel Kuning', cost: 0 },
                    { id: 'glasses', name: 'Kacamata Pintar', cost: 0 },
                    {
                      id: 'explorer_hat',
                      name: 'Topi Penjelajah Tropis',
                      cost: rewards.find((r) => r.code === 'explorer_hat')?.costCoins ?? 60,
                    },
                    {
                      id: 'headphones',
                      name: 'Headphone Fokus',
                      cost: rewards.find((r) => r.code === 'headphones')?.costCoins ?? 90,
                    },
                  ] as const
                ).map((acc) => {
                  const isUnlocked = unlockedAcc.includes(acc.id);
                  const isSelected = config.accessory === acc.id;
                  return (
                    <div
                      key={acc.id}
                      className={`flex items-center justify-between rounded-xl border p-3 ${
                        isSelected ? 'border-blue-700 bg-blue-50' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <span className="text-xs font-bold text-slate-800">{acc.name}</span>
                      {isUnlocked ? (
                        <button
                          type="button"
                          onClick={() => setConfig({ ...config, accessory: acc.id })}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                            isSelected
                              ? 'bg-blue-700 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {isSelected && <Check className="h-3 w-3" />}
                          <span>{isSelected ? 'Dipakai' : 'Pakai'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleUnlockAccessory(acc.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-bold text-slate-950 hover:bg-amber-500 cursor-pointer tabular-nums"
                        >
                          <Lock className="h-3 w-3" />
                          <span>Buka {acc.cost} Koin</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {message && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                {message}
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              <span>{saving ? 'Menyimpan Avatar...' : 'Simpan Avatar & Masuk Dunia 3D'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
