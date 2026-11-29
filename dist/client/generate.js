const themes = [
  [/speak|conversation|public speaking|communicat|presentat/i, ["I speak with calm confidence.", "My ideas deserve to be heard.", "I give myself time to find my words.", "I listen closely and respond with care.", "My voice grows steadier with practice.", "I share one clear thought at a time.", "I breathe before I begin.", "I feel comfortable expressing my ideas."]],
  [/sleep|rest|night|relax|calm|peace|anxi|stress/i, ["I let my breath settle into a gentle rhythm.", "I give myself permission to rest.", "I can return my attention to this moment.", "I make room for quiet in my day.", "I release the tension in my shoulders.", "I move at a pace that feels kind."]],
  [/study|learn|exam|focus|productiv|concentrat/i, ["I give my attention to one task at a time.", "I can learn at my own pace.", "I understand more with each practice session.", "I return to my work with fresh attention.", "I build understanding one idea at a time.", "My steady effort matters."]],
  [/confiden|self.?love|worth|esteem|believ/i, ["I trust my ability to take the next step.", "I treat myself with respect.", "I notice the strengths I already have.", "I can show up as myself.", "I give myself room to grow.", "I value my own perspective."]],
  [/creativ|art|music|writ|design/i, ["I give my ideas space to develop.", "I enjoy exploring a new possibility.", "I can begin with a small experiment.", "I make time for my creative practice.", "My perspective has a place in my work."]],
  [/money|wealth|financ|career|business/i, ["I make thoughtful choices about my future.", "I pay attention to opportunities around me.", "I can build a skill with consistent practice.", "I plan my next step with care.", "I recognize the value of my work."]],
  [/friend|love|relationship|connect/i, ["I bring care to my relationships.", "I listen with curiosity.", "I express my needs with honesty.", "I make time for meaningful connection.", "I welcome kindness into my day."]]
];
const topics = ["speaking confidently","winding down before sleep","staying focused while studying","building self-confidence","finding creative inspiration","growing in my career","building friendships"];
const starters = ["I am learning to trust myself.", "I am focused on one step at a time.", "I am calm and present.", "I can begin again today."];
const numbers = ["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve"];
export function requestedCount(prompt) {
  const count = prompt.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(?:(?:very|short|simple|positive|daily|gentle|brief)\s+)*(?:affirmations?|lines?|statements?|phrases?)/i)?.[1].toLowerCase();
  return count ? Math.max(1, Math.min(100, Number(count) || numbers.indexOf(count))) : 5;
}

export function suggestText(mode, input) {
  const query = input.toLowerCase().trim();
  const subject = query.split(/\b(?:about|for|focused on)\s+/).at(-1);
  const ordered = themes.map(([pattern, lines], i) => ({ pattern, lines, topic:topics[i] }))
    .sort((a,b) => Number(b.pattern.test(subject)) - Number(a.pattern.test(subject)));
  const prompt = mode === "prompt";
  const options = prompt ? ordered.map(({topic}) => "Write " + requestedCount(input) + " short affirmations about " + topic + ".") :
    [...(ordered[0].pattern.test(subject) ? ordered[0].lines : starters), ...starters, ...ordered.flatMap(group => group.lines)];
  if (prompt && subject && !ordered.some(group => group.pattern.test(subject)) && !/^(?:write|give|generate|create)\b/.test(subject)) {
    options.unshift("Write " + requestedCount(input) + " short affirmations about " + subject.replace(/[.!?]+$/,"") + ".");
  }
  const words = query.match(/[a-z]{3,}/g) || [];
  function rank(value) {
    const text = value.toLowerCase();
    return (query && text.startsWith(query) ? 100 : 0) + words.filter(word => text.includes(word)).length;
  }
  return [...new Set(options)].filter(value => value.toLowerCase() !== query)
    .sort((a,b) => rank(b) - rank(a)).slice(0, 4);
}
