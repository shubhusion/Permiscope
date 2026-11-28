import { useState } from 'react';

interface CopyButtonProps {
  text: string;
  label: string;
  className?: string;
}

export default function CopyButton({ text, label, className = '' }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      className={`copy-btn ${className}`.trim()}
      aria-label={copied ? `${label}, copied` : label}
      onClick={() => void copy()}
    >
      {copied ? 'COPIED' : 'COPY'}
    </button>
  );
}
