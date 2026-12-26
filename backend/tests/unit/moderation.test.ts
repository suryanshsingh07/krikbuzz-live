import { describe, expect, it } from 'vitest';
import { checkLocalAbuse } from '../../src/ai/moderation.js';
import { createChatSchema } from '../../src/modules/chat/chat.schema.js';

describe('Chat moderation and schema unit tests', () => {
  it('allows normal cricket chat including tricky substrings', () => {
    expect(checkLocalAbuse('What a class shot through cover!').allowed).toBe(true);
    expect(checkLocalAbuse('Great pass, quick two runs').allowed).toBe(true);
    expect(checkLocalAbuse('That batsman looked dangerous in over 4').allowed).toBe(true);
    expect(checkLocalAbuse('Jeetega Coastal Strikers bhai!').allowed).toBe(true);
  });

  it('blocks English, Hinglish, and Hindi abuse', () => {
    expect(checkLocalAbuse('you are a fucking idiot').allowed).toBe(false);
    expect(checkLocalAbuse('total bullshit umpire').allowed).toBe(false);
    expect(checkLocalAbuse('kya chutiya bowling hai').allowed).toBe(false);
    expect(checkLocalAbuse('bhenchod out tha wo').allowed).toBe(false);
    expect(checkLocalAbuse('अरे चूतिया क्या खेल रहा है').allowed).toBe(false);
    expect(checkLocalAbuse('मादरचोद अंपायर').allowed).toBe(false);
  });

  it('catches simple obfuscation, leetspeak, and spaced letters', () => {
    expect(checkLocalAbuse('f.u.c.k this').allowed).toBe(false);
    expect(checkLocalAbuse('f***u***c***k').allowed).toBe(false);
    expect(checkLocalAbuse('f u c k').allowed).toBe(false);
    expect(checkLocalAbuse('5h1t bowling').allowed).toBe(false);
    expect(checkLocalAbuse('fuuuuck off').allowed).toBe(false);
  });

  it('validates chat message length and trimming', () => {
    expect(createChatSchema.parse({ text: '  Nice six!  ' })).toEqual({ text: 'Nice six!' });
    expect(createChatSchema.safeParse({ text: '   ' }).success).toBe(false);
    expect(createChatSchema.safeParse({ text: 'a'.repeat(301) }).success).toBe(false);
  });
});
