import { describe, expect, it } from 'vitest';
import { createPredictionSchema } from '../../src/modules/predictions/predictions.schema.js';
import { bucketForRuns, scorePrediction } from '../../src/modules/predictions/predictions.service.js';

describe('Predictions schema and scoring unit tests', () => {
  it('accepts only exact buckets "0-5", "6-10", "11+"', () => {
    expect(createPredictionSchema.parse({ innings: 1, over: 4, bucket: '0-5' })).toEqual({
      innings: 1,
      over: 4,
      bucket: '0-5',
    });
    expect(createPredictionSchema.parse({ innings: 2, over: 12, bucket: '6-10' }).bucket).toBe('6-10');
    expect(createPredictionSchema.parse({ innings: 1, over: 20, bucket: '11+' }).bucket).toBe('11+');

    expect(createPredictionSchema.safeParse({ innings: 1, over: 4, bucket: '0-6' }).success).toBe(false);
    expect(createPredictionSchema.safeParse({ innings: 1, over: 4, bucket: '10+' }).success).toBe(false);
    expect(createPredictionSchema.safeParse({ innings: 3, over: 4, bucket: '0-5' }).success).toBe(false);
    expect(createPredictionSchema.safeParse({ innings: 1, over: 0, bucket: '0-5' }).success).toBe(false);
  });

  it('maps runs (including extras and short overs) to exact buckets', () => {
    expect(bucketForRuns(0)).toBe('0-5');
    expect(bucketForRuns(5)).toBe('0-5');
    expect(bucketForRuns(6)).toBe('6-10');
    expect(bucketForRuns(10)).toBe('6-10');
    expect(bucketForRuns(11)).toBe('11+');
    expect(bucketForRuns(24)).toBe('11+');
  });

  it('awards 10 for exact, 3 for adjacent, and 0 otherwise', () => {
    expect(scorePrediction('0-5', 3)).toEqual({
      points: 10,
      actualBucket: '0-5',
      exact: true,
      adjacent: false,
    });
    expect(scorePrediction('0-5', 8)).toEqual({
      points: 3,
      actualBucket: '6-10',
      exact: false,
      adjacent: true,
    });
    expect(scorePrediction('0-5', 14)).toEqual({
      points: 0,
      actualBucket: '11+',
      exact: false,
      adjacent: false,
    });
    expect(scorePrediction('6-10', 2).points).toBe(3);
    expect(scorePrediction('6-10', 12).points).toBe(3);
    expect(scorePrediction('11+', 9).points).toBe(3);
    expect(scorePrediction('11+', 4).points).toBe(0);
    expect(scorePrediction('11+', 11).points).toBe(10);
  });
});
