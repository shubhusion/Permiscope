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
    status === 'copied' ? 'Copied' : status === 'error' ? 'Copy failed' : (children ?? 'Copy');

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
      data-status={status}
      onClick={() => void copy()}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        {status === 'copied' ? (
          <path d="m3.5 8 3 3 6-6" />
        ) : (
          <>
            <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
            <path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" />
          </>
        )}
      </svg>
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
