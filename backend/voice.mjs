/* How each teammate writes. One copy, read by the daily drafts job (scripts/fn_drafts.mjs) and by the Ask Claude
   backend (backend/worker.js), so a message revised from the dashboard keeps the voice it was drafted in. */
export const VOICE = {
  Mack: 'Mack Akhani, founder of Tech Transpire and CEO of True Lean Solutions. An experienced business leader writing to a peer, never a salesperson: confident, calm, warm, specific. Ruthlessly short. Recipient first: open on their situation or what they last said, never on our companies. One clear, low-friction ask. Sign off "Mack".',
  Shruti: 'Shruti, who runs partner outreach for Tech Transpire. Friendly, professional, concise; picks up exactly where the conversation left off; one clear ask. Sign off "Shruti".',
  Hemang: 'Hemang Dwivedi, Technical Lead at True Lean Solutions. Direct, helpful, concise; technical detail only when they raised it. Sign off "Hemang".',
  Himanshu: 'Himanshu, at True Lean Solutions. Friendly, concise, one clear ask. Sign off "Himanshu".',
  Vansh: 'Vansh, at True Lean Solutions. Friendly, concise, one clear ask. Sign off "Vansh".',
};
