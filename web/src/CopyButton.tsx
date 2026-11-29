import { useState } from 'react';
import type { ReactNode } from 'react';

interface CopyButtonProps {
  text: string;
  label: string;
  className?: string;
  children?: ReactNode;
  onCopy?: () => void;
}

export default function CopyButton({
  text,
  label,
  className = '',
  children,
  onCopy,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onCopy?.();
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      className={`copy-btn ${className}`.trim()}
      aria-label={
        copied
          ? `${label}, copied`
          : `${label} — ${typeof children === 'string' ? children : 'COPY'}`
      }
      onClick={() => void copy()}
    >
      {copied ? 'COPIED' : (children ?? 'COPY')}
      <span className="sr-only" aria-live="polite">
        {copied ? `${label} copied to clipboard` : ''}
      </span>
    </button>
  );
}
