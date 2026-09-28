import { ConnectionStatus } from '../../types/announcement';
import { Wifi, WifiOff } from 'lucide-react';

interface Props {
  status: ConnectionStatus;
  className?: string;
}

export function ConnectionStatusBadge({ status, className = '' }: Props) {
  if (status === 'connected') {
    return (
      <div
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80 transition-all ${className}`}
        title="الاتصال المباشر نشط وفوري"
      >
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
        </span>
        <Wifi className="w-3.5 h-3.5" />
        <span>بث مباشر</span>
      </div>
    );
  }

  if (status === 'connecting') {
    return (
      <div
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200/80 transition-all ${className}`}
        title="جاري الاتصال بالبث المباشر..."
      >
        <span className="relative flex h-2 w-2">
          <span className="animate-spin relative inline-flex rounded-full h-2 w-2 border border-amber-500 border-t-transparent"></span>
        </span>
        <span>جاري الاتصال...</span>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200/80 transition-all ${className}`}
      title="الاتصال غير متاح، جاري إعادة المحاولة تلقائياً"
    >
      <WifiOff className="w-3.5 h-3.5 text-rose-500" />
      <span>غير متصل</span>
    </div>
  );
}
