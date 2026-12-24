import { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  english?: boolean;
}

export function PWAInstallButton({ compact = false, english = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const baseClass = compact
    ? 'inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30 cursor-pointer whitespace-nowrap'
    : 'inline-flex items-center gap-2 rounded-xl border border-emerald-600/30 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer whitespace-nowrap';

  if (isInstallable) {
    return (
      <button type="button" onClick={() => void install()} className={baseClass}>
        <Download className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        <span>{english ? 'Install App' : 'Pasang di Layar HP'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button type="button" onClick={() => setShowIOSGuide(true)} className={baseClass}>
          <Smartphone className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
          <span>{english ? 'Add to Home' : 'Pasang di iPhone'}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold">
                  {english ? 'Install on iPhone / iPad' : 'Pasang di Layar Utama iPhone / iPad'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Tutup"
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-slate-700">
                <li>
                  {english
                    ? 'Tap the Share button at the bottom of Safari.'
                    : 'Ketuk tombol Bagikan (Share) di bagian bawah Safari.'}
                </li>
                <li>
                  {english
                    ? 'Scroll down and tap "Add to Home Screen".'
                    : 'Gulir ke bawah lalu pilih "Tambahkan ke Layar Utama" (Add to Home Screen).'}
                </li>
                <li>
                  {english
                    ? 'Tap "Add" to launch SMILE Quest full screen.'
                    : 'Ketuk "Tambah" agar SMILE Quest bisa dibuka layar penuh seperti aplikasi.'}
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-xl bg-blue-700 py-2 text-xs font-extrabold text-white hover:bg-blue-800 cursor-pointer"
              >
                {english ? 'Got it' : 'Mengerti'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="pointer-events-none fixed top-[max(0.5rem,env(safe-area-inset-top))] left-1/2 z-[90] flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-200/60 bg-amber-500 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xl">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Mode Offline — Periksa koneksi internet Anda</span>
    </div>
  );
}
