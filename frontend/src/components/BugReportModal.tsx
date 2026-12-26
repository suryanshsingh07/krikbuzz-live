import html2canvas from 'html2canvas';
import { Camera, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, apiPost } from '../lib/api.ts';
import { Button } from './Button.tsx';
import { KLoader } from './KLoader.tsx';
import { useToast } from './Toast.tsx';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function BugReportModal({ open, onClose }: Props) {
  const [capturing, setCapturing] = useState(false);
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { showToast } = useToast();

  const pageUrl = typeof window !== 'undefined' ? window.location.href : '/';
  const deviceInfo =
    typeof window !== 'undefined'
      ? `${window.innerWidth}×${window.innerHeight} · ${navigator.userAgent.slice(0, 120)}`
      : 'unknown';

  useEffect(() => {
    if (!open) return;
    let active = true;
    setCapturing(true);
    setScreenshot(null);

    const timer = window.setTimeout(() => {
      void html2canvas(document.body, {
        scale: Math.min(0.65, 900 / Math.max(1, window.innerWidth)),
        logging: false,
        useCORS: true,
        ignoreElements: (el) => el.classList.contains('bug-modal-overlay'),
      })
        .then((canvas) => {
          if (!active) return;
          setScreenshot(canvas.toDataURL('image/jpeg', 0.65));
        })
        .catch(() => {
          if (!active) return;
          setScreenshot(null);
        })
        .finally(() => {
          if (active) setCapturing(false);
        });
    }, 60);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (description.trim().length < 3) return;
    setSubmitting(true);
    try {
      await apiPost('/api/bugs', {
        pageUrl,
        deviceInfo,
        description: description.trim(),
        ...(screenshot ? { screenshotData: screenshot } : {}),
      });
      showToast('Bug report + screenshot sent to superadmin.', 'success', 4000);
      setDescription('');
      onClose();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not send bug report.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="bug-modal-overlay" role="dialog" aria-modal="true" aria-label="Report a bug">
      <div className="bug-modal">
        <div className="bug-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Camera size={18} />
            <strong>Report a Bug</strong>
          </div>
          <button type="button" className="toast-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="auth-stack" onSubmit={(e) => void handleSubmit(e)}>
          <div className="bug-preview">
            {capturing ? (
              <KLoader compact label="Capturing screenshot..." />
            ) : screenshot ? (
              <img src={screenshot} alt="Captured screen preview" className="bug-shot" />
            ) : (
              <p className="empty-note">Screenshot preview unavailable — report will still include device &amp; URL details.</p>
            )}
          </div>

          <p className="input-hint">
            Screen: {typeof window !== 'undefined' ? `${window.innerWidth}×${window.innerHeight}px` : ''} · Page:{' '}
            {typeof window !== 'undefined' ? window.location.pathname : '/'}
          </p>

          <div className="input-group">
            <label className="form-label" htmlFor="bug-desc">
              What went wrong?
            </label>
            <textarea
              id="bug-desc"
              className="auth-input"
              style={{ minHeight: 88, padding: 12, resize: 'vertical' }}
              placeholder="Briefly describe what happened..."
              required
              minLength={3}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="notfound-actions" style={{ marginTop: 0, justifyContent: 'flex-end' }}>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Send to superadmin
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
