/* How each teammate writes, and how a message from our side should read on each channel. One copy, read by the daily
   drafts job (scripts/fn_drafts.mjs) and by the Ask Claude backend (backend/worker.js), so a message revised from the
   dashboard keeps the voice and the rules it was drafted with.

   Email got its own voices and its own guide on Dec 23, 2026 (Hemang: "I want you to focus especially on email drafts
   and how those should and can be improved"). They come from reading the 247 email drafts on the dashboard that day
   beside the 402 emails the team had really sent people outside it in the 150 days before. The drafts were LinkedIn notes
   with a subject line: curt, half of them ending on how short the reply could be, vague about dates, asking the sender to
   check facts the dashboard already held. The team's own emails are warmer and more specific: they say what was
   discussed, carry the link or the next steps, and end on a statement. */

/* LinkedIn, WhatsApp and any other short message. */
export const VOICE = {
  Mack: 'Mack Akhani, founder of Tech Transpire and CEO of True Lean Solutions. An experienced business leader writing to a peer, never a salesperson: confident, calm, warm, specific. Ruthlessly short. Recipient first: open on their situation or what they last said, never on our companies. One clear, low-friction ask. Sign off "Mack".',
  Shruti: 'Shruti, who runs partner outreach for Tech Transpire. Friendly, professional, concise; picks up exactly where the conversation left off; one clear ask. Sign off "Shruti".',
  Hemang: 'Hemang Dwivedi, Technical Lead at True Lean Solutions. Direct, helpful, concise; technical detail only when they raised it. Sign off "Hemang".',
  Himanshu: 'Himanshu, at True Lean Solutions. Friendly, concise, one clear ask. Sign off "Himanshu".',
  Vansh: 'Vansh, at True Lean Solutions. Friendly, concise, one clear ask. Sign off "Vansh".',
};

/* Email, from what each of them really sends. */
export const EMAIL_VOICE = {
  Mack: 'Mack Akhani, founder of Tech Transpire and CEO of True Lean Solutions: an experienced business leader writing to a peer. Warm, calm and direct, never selling. His own emails go: "Hi <first name>," then straight to what this is about, which is something they said, something agreed, or something he is sending. Short paragraphs of one to three sentences. The next step in plain words, with the booking link when that step is a call. He closes on what happens next or what he is looking forward to, as a statement. Sign off "Best Regards," and "Mack" on the line below.',
  Shruti: 'Shruti, who runs partner outreach for Tech Transpire. Friendly, organized and specific. Her own emails go: "Hi <first name>," (a short "Hope you\'re doing well!" beside it is natural once they know each other), then what was discussed, with the specifics, then the next steps, as a short list when there is more than one, saying what we will do and what we would like from them. She shares the link itself when it helps. She closes warmly on the next step. Sign off "Regards," and "Shruti" on the line below.',
  Hemang: 'Hemang Dwivedi, Technical Lead at True Lean Solutions. Direct and helpful: "Hi <first name>," then the point, what was decided or delivered, and what is needed next. Technical detail only where they raised it. Sign off "Regards," and "Hemang" on the line below.',
  Himanshu: 'Himanshu, at True Lean Solutions. Friendly and clear: "Hi <first name>," then the point and the next step. Sign off "Regards," and "Himanshu" on the line below.',
  Vansh: 'Vansh, who works on agreements at True Lean Solutions. Polite and exact: "Hi <first name>," then the document by name, where it stands and what is needed. Sign off "Regards," and "Vansh" on the line below.',
};

/* The only links a message may carry besides one that is already in the draft or that a teammate asks for. All public. */
export const LINKS = [
  { url: 'https://techtranspire.zohobookings.com/#/4733816000000230048', use: 'the page where they pick a time for a call with us; use it when the next step is a call and none is booked' },
  { url: 'https://www.akhani.us/', use: 'our Partner Portal, which explains how our referral partnership works; use it with someone who is considering becoming a referral partner or has just agreed to, and whenever our side said it would send the partner portal' },
  { url: 'https://www.trueleansolutions.com/careers/', use: 'our open roles; use it only with someone who wants to work with us' },
];

/* What no message to someone outside the team may do, on any channel. */
export const NEVER = [
  'Never use a placeholder or anything in square brackets. A message is ready to send, or the missing piece is left out of it.',
  'Never name how we file people: Founder Network, B2B campaign, Priority or P1, CRM owner, a score, a list or a tag. Never say a colleague vouched for them. Nothing from our internal chats or notes, and no other client or partner by name unless they already know of them from us.',
  'Never tell them how small their answer can be (a quick yes is plenty, one line is enough, one word will do, no need for a long reply). It reads as a formula. Ask the question, or say the next step, and stop.',
  'Never offer something new on our behalf: no document, case study, proposal, introduction, demo or price unless the records show we said we would, or it is one of the links given.',
  'Never propose a day or a time for a call unless the records show it was agreed. Nobody has checked a calendar.',
  'Write a date as a date (January 8), never as today, tomorrow, last night, Monday, next week or this morning, in the subject line too: the message may be sent days after it is written.',
  'The sender is "I" and the team is "we". Never name the sender inside the message, not even in a list of next steps.',
];

export const SUBJECT_RULE = 'Subject: what this email is about, in 3 to 9 words, so they would find it again: the project, the document, the decision, the date. Never "Quick hello", "Checking in", "Following up", "Touching base" or "A quick question".';

/* How a message should read on each channel. */
export const GUIDE = {
  Email: [
    'Start with them. The first sentence is about what they said, asked, sent or decided, or the problem they named, with the detail that shows we were listening. Never open on who we are, what we do or what we offer, and never introduce the sender to someone who has met us or written to us.',
    'When they asked something, answer it first and fully, point by point, from the records. When the records do not hold the answer, say nothing false and leave that point to the check line.',
    'Then the one thing that moves this forward: what happens next, who does it, and the date when the records give one. Two or three next steps may be a short list with hyphens, each starting with we or you, or with the name of a colleague who does it.',
    'Write in full, warm, plain sentences, the way a considerate colleague does by email: a greeting line, short paragraphs with a blank line between them, and a sign-off. No bold, no headings, no hype, no filler such as "I wanted to reach out" or "just checking in".',
    'Close on a statement or a real question about their situation. "Looking forward to…" is fine when there is something to look forward to.',
    'The length follows the content. Most run 50 to 130 words; a confirmation can be two sentences, and an answer to several questions can be longer. Never pad, and never cut a needed fact to be short.',
    SUBJECT_RULE,
  ],
  LinkedIn: [
    'One to three sentences, as people write on LinkedIn: their first name, the specific thing, one question or next step. No subject, no signature block, no formal greeting, no links unless they asked for one.',
    'Start with them: their last message, their news or the thing they said. Never introduce our companies.',
  ],
  WhatsApp: [
    'One or two plain sentences, as on WhatsApp. No subject, no signature, no links unless they asked for one.',
    'Start with them, or go straight to the point when they are waiting on something.',
  ],
  Text: [
    'One or two plain sentences, as in a text message between people who know each other. No subject, no greeting line, no sign-off, no links unless they asked for one.',
    'Go straight to the point: the thing they asked, or the one thing you need.',
  ],
};
const other = GUIDE.LinkedIn;

/* What a good one looks like, for the drafts job. Made-up people and made-up facts; tests/draft-check.test.mjs holds each
   of them to the same checks a draft has to pass. `when` is what the records said. */
export const EXAMPLES = {
  Email: [
    { from: 'Mack', when: 'She sent the sample files, asked for scanned PDFs and the weekly spreadsheet to come first, and had two questions. The records answer one of them. On the November 19 call our side said the test import would run on her own files at the meeting now booked for January 8.', thread: true,
      message: `Hi Dana,

Thank you for sending the samples. The scanned PDFs and the weekly spreadsheet from your warehouse are the two formats the import will handle first, as you asked.

Yes, the order history from 2024 onward comes across with it. We settled that on our November 19 call.

For our meeting on January 8:
- We will have the test import running on your own files.
- It would help to know by then which of the two warehouses goes first.

Looking forward to showing it to you.

Best Regards,
Mack`, check: 'She also asked what the second phase would cost; nothing on record answers that.' },
    { from: 'Shruti', when: 'They met for the first time on December 9. He told us about a client with a problem we solve, and said he would speak with them after their year-end count. No meeting is booked.',
      subject: 'Your warehouse client and the shared spreadsheet',
      message: `Hi Luis,

Your client running three warehouses from one shared spreadsheet has stayed with me since we spoke on December 9. It is a problem our team knows well, and I can see why you want someone you trust to hand it to.

You mentioned you would speak with them once their year-end count is done. When you do, this page lets the two of you pick a time that suits everyone:
https://techtranspire.zohobookings.com/#/4733816000000230048

Thank you for thinking of us. I look forward to hearing how the count went.

Regards,
Shruti`, check: '' },
    { from: 'Mack', when: 'Nothing has passed between them since July, when she was choosing between two ERP systems and worried about moving the old customer data.',
      subject: 'Where your ERP decision landed',
      message: `Hi Karen,

It has been a while since we spoke in July. You were choosing between two ERP systems then, and moving the old customer data was the part that worried you most.

Where did you land? If the move is still ahead of you, I would be glad to hear how you are planning it. If it is behind you, I would enjoy hearing what you would do differently.

Best Regards,
Mack`, check: '' },
  ],
  LinkedIn: [
    { from: 'Mack', when: 'He wrote on December 18 that his team moves to a new inventory system in February.', message: 'Luis, February is close for a move like that. Which part worries your team more, the data or getting the warehouse staff used to the new system?', check: '' },
    { from: 'Shruti', when: 'Connected since 2019. Their last words were in July, about her new role running operations.', message: 'Karen, when we last wrote you had just taken over operations. How has the first stretch been, and what surprised you most?', check: '' },
  ],
  WhatsApp: [
    { from: 'Hemang', when: 'He asked on December 21 whether the label fix was in the build he is showing to a prospect.', message: 'Yes, the label fix is in the build you have. Tell me if anything looks off when you show it.', check: '' },
  ],
  Text: [
    { from: 'Mack', when: 'She texted on December 20 that the vendor finally sent the contract and she would read it over the holidays.', message: 'Good news on the contract, Karen. If anything in it looks off when you read it, send me the clause and I will go through it with you.', check: '' },
  ],
};
/* What the drafts used to sound like, and why it does not work. */
const NOT_LIKE = {
  Email: 'Not like this: "Hi Karen, Quick check on the ERP move. Still on your plate, or settled? A one-line yes or no is plenty. Mack". It could go to anyone, it treats a talk from July as if it were this week, and it tells her how little she may write back.',
};

export const voiceOf = (name, channel) => (channel === 'Email' ? EMAIL_VOICE[name] || VOICE[name] : VOICE[name]) || '';
/* Everything a writer needs for one channel: how it should read, what it may never do, and the links it may use. */
export function styleFor(channel) {
  const email = channel === 'Email';
  return [
    ...(GUIDE[channel] || other).map((l) => '- ' + l),
    ...NEVER.map((l) => '- ' + l),
    `- Links it may use${email ? '' : ', only when they asked for one'}, written out in full, and no others:\n${LINKS.map((l) => `  ${l.url} (${l.use})`).join('\n')}`,
  ].join('\n');
}
/* The worked examples as the job shows them to the model. */
export function examplesFor(channel) {
  const list = EXAMPLES[channel] || EXAMPLES.LinkedIn;
  return `<examples>\n${list.map((x) => `<example>\nWhat the records said: ${x.when}\nThe message, from ${x.from}:\n${x.subject ? `Subject: ${x.subject}\n\n` : x.thread ? '(in the same thread, so no new subject)\n\n' : ''}${x.message}\ncheck: ${x.check || '(empty)'}\n</example>`).join('\n')}${NOT_LIKE[channel] ? `\n${NOT_LIKE[channel]}` : ''}\n</examples>\nThese show the manner. Never reuse their wording, their names or their facts.`;
}
