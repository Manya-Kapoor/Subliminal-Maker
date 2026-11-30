export function candidateLines(output, ideas) {
  const parts = output.replace(/<\|[\w_]+\|>/g,"").replace(/[*_]/g,"")
    .split(/(?:^|\s+)\d{1,3}[.)]\s+|\n+/);
  const results = [];
  for (const part of parts) {
    const clean = part.trim().replace(/^[\s"'“”•\-]+|[\s"'“”]+$/g,"");
    const line = clean.match(/^.+?[.!?](?=\s|$)/)?.[0];
    if (!line || line.length < 12 || line.length > 220) continue;
    if (/\b(previous attempt|already covered|as an ai|here (are|is)|topic words|numbered list|my topic|my intention:)\b/i.test(line) || line.includes(":")) continue;
    const personal = ideas ? /\b(I|my|me)\b/i : /^(I\b|My\b)|\bI (?:[a-z]+)\b/i;
    if (!personal.test(line)) continue;
    if (!ideas && /\b(?:affirmations?|requested list)\b|^(?:help|give|write|feel|imagine|think)\b|\?$/i.test(line)) continue;
    results.push(line);
  }
  return results;
}
