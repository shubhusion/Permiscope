import { useState } from 'react';
import type { ReactNode } from 'react';

interface CopyButtonProps {
  text: string;
  label: string;
  className?: string;
  children?: ReactNode;
  onCopy?: () => void;
}

async function writeClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  // Insecure origins and denied permissions have no async Clipboard API.
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const copied = document.execCommand('copy');
  area.remove();
  if (!copied) throw new Error('clipboard copy failed');
}

export default function CopyButton({
  text,
  label,
  className = '',
  children,
  onCopy,
}: CopyButtonProps) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');

  const copy = async (): Promise<void> => {
    try {
      await writeClipboard(text);
      setStatus('copied');
      onCopy?.();
    } catch {
      setStatus('error');
    }
    window.setTimeout(() => setStatus('idle'), 2000);
  };

  const visible =
    status === 'copied' ? 'COPIED' : status === 'error' ? 'COPY FAILED' : (children ?? 'COPY');

  return (
    <button
      type="button"
      className={`copy-btn ${className}`.trim()}
      aria-label={
        status === 'copied'
          ? `${label}, copied`
          : status === 'error'
            ? `${label}, failed`
            : `${label} — ${typeof children === 'string' ? children : 'COPY'}`
      }
      onClick={() => void copy()}
    >
      {visible}
      <span className="sr-only" aria-live="polite">
        {status === 'copied'
          ? `${label} copied to clipboard`
          : status === 'error'
            ? `${label} could not be copied`
            : ''}
      </span>
    </button>
  );
}
