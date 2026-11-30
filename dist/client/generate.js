const themes = [
  [/speak|conversation|public speaking|communicat|presentat/i, ["I speak with calm confidence.", "My ideas deserve to be heard.", "I give myself time to find my words.", "I listen closely and respond with care.", "My voice grows steadier with practice.", "I share one clear thought at a time.", "I breathe before I begin.", "I feel comfortable expressing my ideas."]],
  [/sleep|rest|night|relax|calm|peace|anxi|stress/i, ["I let my breath settle into a gentle rhythm.", "I give myself permission to rest.", "I can return my attention to this moment.", "I make room for quiet in my day.", "I release the tension in my shoulders.", "I move at a pace that feels kind."]],
  [/study|learn|exam|focus|productiv|concentrat/i, ["I give my attention to one task at a time.", "I can learn at my own pace.", "I understand more with each practice session.", "I return to my work with fresh attention.", "I build understanding one idea at a time.", "My steady effort matters."]],
  [/confiden|self.?love|worth|esteem|believ/i, ["I trust my ability to take the next step.", "I treat myself with respect.", "I notice the strengths I already have.", "I can show up as myself.", "I give myself room to grow.", "I value my own perspective."]],
  [/creativ|art|music|writ|design/i, ["I give my ideas space to develop.", "I enjoy exploring a new possibility.", "I can begin with a small experiment.", "I make time for my creative practice.", "My perspective has a place in my work."]],
  [/money|wealth|financ|career|business/i, ["I make thoughtful choices about my future.", "I pay attention to opportunities around me.", "I can build a skill with consistent practice.", "I plan my next step with care.", "I recognize the value of my work."]],
  [/friend|love|relationship|connect/i, ["I bring care to my relationships.", "I listen with curiosity.", "I express my needs with honesty.", "I make time for meaningful connection.", "I welcome kindness into my day."]]
];
const starters = ["I am learning to trust myself.", "I am focused on one step at a time.", "I am calm and present.", "I can begin again today."];
const numbers = ["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve"];
export function requestedCount(prompt) {
  const count = prompt.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(?:(?:very|short|simple|positive|daily|gentle|brief)\s+)*(?:affirmations?|lines?|statements?|phrases?)/i)?.[1].toLowerCase();
  return count ? Math.max(10, Math.min(100, Number(count) || numbers.indexOf(count))) : 10;
}

export function suggestText(mode, input, previousIdeas = []) {
  const query = input.toLowerCase().trim();
  const ordered = [...themes].sort(([a],[b]) => Number(b.test(query)) - Number(a.test(query)));
  const options = mode === "prompt" ? previousIdeas :
    [...(ordered[0][0].test(query) ? ordered[0][1] : starters), ...starters, ...ordered.flatMap(([,lines]) => lines)];
  const words = query.match(/[a-z]{3,}/g) || [];
  function rank(value) {
    const text = value.toLowerCase();
    return (query && text.startsWith(query) ? 100 : 0) + words.filter(word => text.includes(word)).length;
  }
  return [...new Set(options)].filter(value => value.toLowerCase() !== query && (mode !== "prompt" || !query || rank(value)>0))
    .sort((a,b) => rank(b) - rank(a)).slice(0, 4);
}
