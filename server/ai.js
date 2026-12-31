// NextGen AI engine — NLP moderation + engagement scoring.
// Pure-JS, dependency-free: lexicon scoring with context bonuses, sentiment,
// spam/repetition detection, and a transparent engagement model.

const SEVERE = [
  'kill yourself','kys','suicide','bomb','terrorist','murder you',
  'sex','porn','nude','rape',' molestation','child abuse',
];
const ABUSIVE = [
  'idiot','stupid','dumb','fool','moron','imbecile','loser','useless',
  'hate you','shut up','shut your mouth','damn you','bloody idiot','bloody fool',
  'pathetic','worthless','trash','garbage person','clown','joke of a',
  'incompetent','lazy bum','good for nothing',
];
const HATE = [
  'hate all','hate those','go back to your country','inferior race','subhuman',
  'hate because','dirty people','those people are',
];
const PROFANITY = [
  'damn','hell','crap','suck','sucks','bastard','bitch','shit','fuck','asshole','dickhead','wtf','stfu','scum','scumbag','bastards','bitches',
];
const SPAM_PATTERNS = [/(.)\1{5,}/g, /(.{3,})\1{2,}/gi];

const POSITIVE = ['great','awesome','excellent','thank','thanks','brilliant','wonderful','perfect','helpful','clear','understood','love it','amazing','superb','fantastic','well explained'];
const QUESTION_WORDS = ['why','how','what','when','where','which','can you','could you','please explain','doubt','confused','not clear'];

function normalize(text) {
  return String(text || '').toLowerCase();
}
function countHits(text, list) {
  const hits = [];
  for (const phrase of list) {
    let idx = 0;
    const hay = text;
    while (true) {
      const found = hay.indexOf(phrase, idx);
      if (found === -1) break;
      hits.push(phrase);
      idx = found + phrase.length;
    }
  }
  return hits;
}

/**
 * Analyze a chat/speech message.
 * @returns {{risk:0-100, level:'safe'|'mild'|'moderate'|'severe', category:string, matched:string[], sentiment:number, isQuestion:boolean, spam:boolean, action:string, explanation:string}}
 */
export function analyzeMessage(text, history = []) {
  const raw = String(text || '');
  const t = normalize(raw);
  const severeHits = countHits(t, SEVERE);
  const abusiveHits = countHits(t, ABUSIVE);
  const hateHits = countHits(t, HATE);
  const profanityHits = countHits(t, PROFANITY);

  let risk = 0;
  const reasons = [];
  if (severeHits.length) { risk += 85; reasons.push(`Severe-risk phrase detected: "${severeHits[0]}"`); }
  if (hateHits.length) { risk += 70; reasons.push(`Hate / harassment pattern: "${hateHits[0]}"`); }
  if (abusiveHits.length) { risk += Math.min(60, 30 + abusiveHits.length * 15); reasons.push(`Abusive language toward participants (${abusiveHits.length} hit${abusiveHits.length>1?'s':''})`); }
  if (profanityHits.length) { risk += Math.min(35, profanityHits.length * 12); reasons.push(`Profanity detected (${profanityHits.length})`); }

  // Caps / shouting
  const letters = raw.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 8) {
    const upper = letters.replace(/[^A-Z]/g, '').length;
    if (upper / letters.length > 0.8) { risk += 10; reasons.push('Shouting (excessive capitals)'); }
  }
  // Repeated exclamation / spammy punctuation
  if ((raw.match(/!/g) || []).length >= 4) { risk += 8; reasons.push('Excessive punctuation'); }
  // URL spam
  if (/https?:\/\/|www\.|\.com|\.xyz|\.io\/|bit\.ly/i.test(raw)) { risk += 18; reasons.push('External link posted in session chat'); }

  // Repetition spam vs recent history from same channel
  let spam = false;
  for (const p of SPAM_PATTERNS) { p.lastIndex = 0; if (p.test(raw)) spam = true; }
  const recentSame = history.slice(-5).filter(m => normalize(m.text) === t.trim() && t.trim().length > 1);
  if (recentSame.length >= 2) { spam = true; risk += 20; reasons.push('Repeated-message spam'); }
  if (spam && !recentSame.length) { risk += 6; reasons.push('Repetitive-character spam pattern'); }

  // Targeted insult: "you are a ..." / second-person abuse
  if (/(you('re| are) (a |an )?(idiot|stupid|dumb|fool|loser|pathetic|useless|moron|clown))/.test(t)) {
    risk += 25; reasons.push('Targeted insult directed at a participant');
  }
  // Threat-ish
  if (/\b(i will|i'll|gonna|going to) (hurt|beat|hit|kill|find you|expose)\b/.test(t)) {
    risk += 60; reasons.push('Possible threat of harm');
  }

  risk = Math.max(0, Math.min(100, Math.round(risk)));

  let level = 'safe';
  if (risk >= 70) level = 'severe';
  else if (risk >= 40) level = 'moderate';
  else if (risk >= 15) level = 'mild';

  let category = 'Safe';
  if (level === 'severe') category = severeHits.length ? 'Severe risk / safety' : hateHits.length ? 'Hate & harassment' : 'Threatening behaviour';
  else if (level === 'moderate') category = abusiveHits.length ? 'Abuse / harassment' : 'Inappropriate language';
  else if (level === 'mild') category = profanityHits.length ? 'Profanity' : spam ? 'Spam' : 'Borderline language';

  let sentiment = 0;
  for (const w of POSITIVE) if (t.includes(w)) sentiment += 1;
  for (const h of [...abusiveHits, ...profanityHits, ...severeHits]) sentiment -= 1;
  sentiment = Math.max(-1, Math.min(1, sentiment / 3));

  const isQuestion = /\?\s*$/.test(raw.trim()) || QUESTION_WORDS.some(w => t.includes(w));

  let action = 'allow';
  if (level === 'severe') action = 'alert-admin';
  else if (level === 'moderate') action = 'warn';
  else if (level === 'mild') action = 'flag';

  return {
    risk, level, category,
    matched: [...new Set([...severeHits, ...hateHits, ...abusiveHits, ...profanityHits])],
    sentiment: Number(sentiment.toFixed(2)),
    isQuestion, spam,
    action,
    explanation: reasons.length ? reasons.join('; ') : 'No policy violations detected.',
  };
}

/**
 * Engagement score 0–100 from live signals.
 * signals: { attention (0-1 from face gaze / camera), speakingSec, chatCount, questions, reactions, pollsAnswered, handsRaised, durationSec, messagesFlagged }
 */
export function engagementScore(signals = {}) {
  const attention = clamp01(signals.attention ?? 0.7);
  const speaking = clamp01((signals.speakingSec || 0) / 600);          // 10 min speaking = full
  const chat = clamp01((signals.chatCount || 0) / 12);
  const questions = clamp01((signals.questions || 0) / 3);
  const reactions = clamp01((signals.reactions || 0) / 8);
  const participation = clamp01((signals.pollsAnswered || 0) / 3);
  const hands = clamp01((signals.handsRaised || 0) / 2);
  const flagged = signals.messagesFlagged || 0;

  const parts = {
    attention: round1(attention * 30),
    speaking: round1(speaking * 20),
    chat: round1(chat * 15),
    questions: round1(questions * 10),
    reactions: round1(reactions * 10),
    participation: round1(participation * 10),
    hands: round1(hands * 5),
  };
  let total = Object.values(parts).reduce((a, b) => a + b, 0);
  total -= Math.min(20, flagged * 6);
  total = Math.max(0, Math.min(100, Math.round(total)));

  const label = total >= 80 ? 'Highly engaged' : total >= 60 ? 'Engaged' : total >= 40 ? 'Moderately engaged' : total >= 20 ? 'Low engagement' : 'Disengaged';
  const insights = [];
  if (attention < 0.45) insights.push('Attention appears low — camera facing away or long absence detected.');
  if (speaking < 0.1 && chat < 0.15) insights.push('Quiet participant — consider inviting a response or poll.');
  if (questions > 0.3) insights.push('Actively asking questions — strong curiosity signals.');
  if (reactions > 0.5) insights.push('High reaction activity — emotionally engaged with content.');
  if (flagged > 0) insights.push(`${flagged} flagged message${flagged>1?'s':''} reduced the score.`);
  if (!insights.length) insights.push('Steady participation across available signals.');

  return { score: total, label, breakdown: parts, insights };
}

function clamp01(n) { return Math.max(0, Math.min(1, Number(n) || 0)); }
function round1(n) { return Math.round(n * 10) / 10; }

export function attentionFromFrame(frame = {}) {
  // frame: { faceDetected, gazeScore 0-1, headPresent, brightnessOk }
  if (!frame.faceDetected) return 0.05;
  let a = 0.55 + (clamp01(frame.gazeScore ?? 0.6) * 0.45);
  if (frame.headPresent === false) a *= 0.5;
  return clamp01(a);
}
