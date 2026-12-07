import { Loader2 } from 'lucide-react';

export default function LoadingOverlay({ message = 'Loading...', fullPage = true }) {
  return (
    <div
      className={`flex flex-col items-center justify-center bg-[#0F172A]/80 backdrop-blur-sm z-50
        ${fullPage ? 'fixed inset-0' : 'absolute inset-0 rounded-lg'}`}
    >
      <Loader2 size={40} className="text-brand animate-spin mb-3" />
      <p className="text-sm text-slate-400 font-medium">{message}</p>
    </div>
  );
}
