import { useState } from 'react';
import { ApiError, apiPost } from '../../lib/api.ts';
import type { AuthUser } from '../../lib/auth.ts';
import type { Scoreboard } from '../../lib/types.ts';

export type PredictionBucket = '0-5' | '6-10' | '11+';

interface PredictionRecord {
  innings: number;
  over: number;
  bucket: PredictionBucket;
  points: number | null;
  actualRuns: number | null;
}

interface Props {
  matchId: string;
  scoreboard: Scoreboard;
  user: AuthUser | null;
  myPredictions: PredictionRecord[];
  onPredicted: () => void;
  onRequestAuth: () => void;
}

const BUCKETS: PredictionBucket[] = ['0-5', '6-10', '11+'];

export function PredictionsPanel({
  matchId,
  scoreboard,
  user,
  myPredictions,
  onPredicted,
  onRequestAuth,
}: Props) {
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const targetInnings = scoreboard.predictableOver.innings;
  const targetOver = scoreboard.predictableOver.over;
  const existing = myPredictions.find(
    (p) => p.innings === targetInnings && p.over === targetOver
  );
  const overOutOfRange = targetOver > scoreboard.oversLimit;

  async function submitBucket(bucket: PredictionBucket) {
    if (!user) {
      onRequestAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiPost(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
        innings: targetInnings,
        over: targetOver,
        bucket,
      });
      setFeedback({ kind: 'ok', text: `Locked ${bucket} for Innings ${targetInnings}, Over ${targetOver}.` });
      onPredicted();
    } catch (err) {
      if (err instanceof ApiError) {
        setFeedback({ kind: 'err', text: err.message });
      } else {
        setFeedback({ kind: 'err', text: 'Could not save prediction. Try again.' });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-label="Over predictions">
      <h2 className="section-title">
        Predict Over {overOutOfRange ? '—' : targetOver}
      </h2>

      {overOutOfRange ? (
        <p className="empty-note">All overs in this innings are underway or complete.</p>
      ) : (
        <>
          <p className="panel-note">
            Innings {targetInnings}, Over {targetOver} runs (incl. extras). Exact = 10 pts, adjacent = 3 pts. Locks on ball 1.
          </p>

          {existing ? (
            <p className="locked-note">
              Your pick: <strong className="num">{existing.bucket}</strong>
              {existing.points !== null ? ` · Scored ${existing.points} pts (${existing.actualRuns} runs)` : ' · Pending over end'}
            </p>
          ) : (
            <div className="bucket-row" role="group" aria-label={`Predict runs for over ${targetOver}`}>
              {BUCKETS.map((bucket) => (
                <button
                  key={bucket}
                  type="button"
                  className="btn bucket-btn num"
                  disabled={submitting}
                  onClick={() => void submitBucket(bucket)}
                >
                  {submitting ? '...' : bucket}
                </button>
              ))}
            </div>
          )}

          {!user && (
            <p className="panel-note">
              <button type="button" className="link-btn" onClick={onRequestAuth}>
                Sign in
              </button>{' '}
              to submit your pick.
            </p>
          )}
        </>
      )}

      {feedback && (
        <p className={feedback.kind === 'err' ? 'msg-err' : 'msg-ok'} role="status">
          {feedback.text}
        </p>
      )}
    </section>
  );
}
