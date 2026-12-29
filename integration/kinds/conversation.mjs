// What an email and a message have in common: somebody wrote it (integration/kinds.mjs).
//
// The bot names a writer in three ways: a person with the role `sender`, a person with the role `from`, or only the item's
// own `from`. Some readers knew the first alone, and that is how most of their mail comes and how most of ours does not: in
// December 2026, 673 of the 1,089 emails our side sent had no `sender`. To the daily drafts job and to Founder Network Today
// those emails were nobody's, so a thread we had answered read as waiting on us. Every email and message leaves here with
// its writer in the role `sender`, once, even when they are copied on their own message.

export const senderOf = (it) => {
  const p = Array.isArray(it && it.p) ? it.p : [];
  return (p.find((x) => x && x[1] === 'sender') || p.find((x) => x && x[1] === 'from') || [])[0] || (it && it.from) || null;
};

export function namesItsSender(it, { tidy }) {
  const p = Array.isArray(it.p) ? it.p : [];
  if (p.some((x) => x && x[1] === 'sender')) return it;
  const by = senderOf(it);
  if (!by) return it;
  tidy.senders += 1;
  return { ...it, p: [[by, 'sender'], ...p.filter((x) => x && x[0] !== by)] };
}
