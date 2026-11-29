const themes = [
  [/speak|conversation|public speaking|communicat|presentat/i, ["I speak with calm confidence.", "My ideas deserve to be heard.", "I give myself time to find my words.", "I listen closely and respond with care.", "My voice grows steadier with practice.", "I share one clear thought at a time.", "I breathe before I begin.", "I feel comfortable expressing my ideas."]],
  [/sleep|rest|night|relax|calm|peace|anxi|stress/i, ["I let my breath settle into a gentle rhythm.", "I give myself permission to rest.", "I can return my attention to this moment.", "I make room for quiet in my day.", "I release the tension in my shoulders.", "I move at a pace that feels kind."]],
  [/study|learn|exam|focus|productiv|concentrat/i, ["I give my attention to one task at a time.", "I can learn at my own pace.", "I understand more with each practice session.", "I return to my work with fresh attention.", "I build understanding one idea at a time.", "My steady effort matters."]],
  [/confiden|self.?love|worth|esteem|believ/i, ["I trust my ability to take the next step.", "I treat myself with respect.", "I notice the strengths I already have.", "I can show up as myself.", "I give myself room to grow.", "I value my own perspective."]],
  [/creativ|art|music|writ|design/i, ["I give my ideas space to develop.", "I enjoy exploring a new possibility.", "I can begin with a small experiment.", "I make time for my creative practice.", "My perspective has a place in my work."]],
  [/money|wealth|financ|career|business/i, ["I make thoughtful choices about my future.", "I pay attention to opportunities around me.", "I can build a skill with consistent practice.", "I plan my next step with care.", "I recognize the value of my work."]],
  [/friend|love|relationship|connect/i, ["I bring care to my relationships.", "I listen with curiosity.", "I express my needs with honesty.", "I make time for meaningful connection.", "I welcome kindness into my day."]]
];
const numbers = ["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve"];
export function generateLines(prompt) {
  const countWord = prompt.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(?:(?:very|short|simple|positive|daily|gentle|brief)\s+)*(?:affirmations?|lines?|statements?|phrases?)/i)?.[1]?.toLowerCase();
  const count = Math.max(1, Math.min(100, Number(countWord) || numbers.indexOf(countWord) > 0 && numbers.indexOf(countWord) || 5));
  const subject = (prompt.split(/\b(?:about|for|on|focused on)\s+/i).at(-1) || prompt).trim().replace(/[.!?]+$/, "");
  const lines = themes.find(([re]) => re.test(subject))?.[1] || [
    "I take a small step toward my intention of " + subject + ".",
    "I make room in my day for " + subject + ".",
    "I approach " + subject + " with patience.",
    "I notice my progress with " + subject + ".",
    "I can practice " + subject + " in my own way."
  ];
  const starts = ["", "Today, ", "With practice, ", "Each morning, ", "At my own pace, ", "In this moment, "];
  return Array.from({ length: count }, (_, i) => {
    const prefix = starts[Math.floor(i / lines.length) % starts.length];
    return prefix + lines[i % lines.length];
  });
}
