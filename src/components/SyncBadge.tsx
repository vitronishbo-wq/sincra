import { CheckCircle2, Clock } from 'lucide-react';
import type { SyncStatus } from '../types';

export function SyncBadge({ status }: { status: SyncStatus }) {
  if (status === 'Pendente') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Pendente
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 whitespace-nowrap">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Confirmado
    </span>
  );
}
