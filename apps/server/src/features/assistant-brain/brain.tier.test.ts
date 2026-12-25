import { describe, expect, it } from 'vitest';
import { pickTier } from './brain.tier';
import type { BrainTurn } from './brain.memory';

const before: BrainTurn[] = [{ question: 'top 3 students of class 7', reply: 'Myra, Vivaan, Divya', by: 'brain', lookups: [] }];

describe('simple or hard', () => {
  // The simple model answered these correctly in the 2026-12-24 test.
  it.each([
    'Akshay Sharma ki mummy ka naam kya hai', 'uska number do', 'uski fees kitni baaki hai', 'top 3 students of class 7 in half yearly', 'which teacher takes maths in 7A',
    'which girls scored above 90 in science', 'how many girls are in 6A', 'kitne visitor abhi wait kar rahe hain', 'which follow ups were missed', 'show me attendance of class 8B',
    'fees collected in november vs december', 'kitna percent kam hai', 'tell me a joke', 'phone number of Imran Qureshi', 'total salary this month', 'did attendance of 6A drop compared to last month',
    'how do I collect a fee', 'is there a holiday tomorrow',
  ])('simple: %s', (q) => expect(pickTier(q, before)).toMatchObject({ tier: 'simple' }));

  // It was wrong, silent or unsteady on these.
  it.each([
    'which students have more than 10000 fees pending and attendance below 85%', 'is class 8 attendance getting better or worse month by month', 'aaj kaun kaun se teacher period 3 mein free hain',
    'are any of them behind on fees', 'list the students there', 'how many students in each class have not paid december tuition', 'are you sure', 'which of my students failed in half yearly',
    'call karna hai inke parents ko, number do', 'what should I worry about today', 'why is class 8 attendance low', 'compare half yearly results of class 6 and class 7',
    'what should I focus on this week', 'kis kis ne fees nahi di', 'suggest how to improve attendance', 'who can cover 7A period 2',
  ])('hard: %s', (q) => expect(pickTier(q, before)).toMatchObject({ tier: 'hard' }));
});
