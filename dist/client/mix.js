export const RATE = 32000;

// Match waveform segments at their overlaps to change tempo while retaining voice pitch.
function atTempo(source, tempo) {
  if (tempo === 1) return source;
  const target = new Float32Array(Math.max(1, Math.round(source.length / tempo)));
  const hop = 640;
  target.set(source.subarray(0, Math.min(hop * 2, target.length)));
  for (let out = hop; out < target.length; out += hop) {
    const nominal = Math.round(out * tempo);
    let best = Math.min(nominal, source.length - 1);
    let bestScore = -Infinity;
    const searchEnd = Math.min(nominal + 176, source.length - hop);
    for (let candidate = Math.max(0, nominal - 176); candidate <= searchEnd; candidate += 4) {
      let dot = 0, energy = 0.000001;
      for (let i = 0; i < Math.min(hop, target.length - out); i += 12) {
        const sample = source[candidate + i];
        dot += sample * target[out + i];
        energy += sample * sample;
      }
      const score = dot / Math.sqrt(energy);
      if (score > bestScore) { bestScore = score; best = candidate; }
    }
    const length = Math.min(hop * 2, target.length - out);
    for (let i = 0; i < length; i++) {
      const gain = Math.min(1, i / hop);
      target[out + i] = (1 - gain) * target[out + i] + gain * (source[best + i] || 0);
    }
  }
  return target;
}

export function durationFor(clips, { speed, background }) {
  const original = clips.reduce((total, clip) => total + clip.length, 0) / RATE;
  return Math.max(original / speed, background === "same" ? original : 0);
}

function sequence(clips) {
  const result = new Float32Array(clips.reduce((sum, clip) => sum + clip.length, 0));
  let offset = 0;
  for (const clip of clips) { result.set(clip, offset); offset += clip.length; }
  return result;
}

export function mix(clips, options, music, onProgress = () => {}) {
  if (!clips.length || clips.some(clip => !clip.length)) throw new Error("Add a written affirmation or voice recording first.");
  const { speed, volume, background, videoDuration, previewLimit } = options;
  const duration = videoDuration || options.duration || durationFor(clips, options);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("Enter a positive track duration.");
  const length = Math.max(1, Math.round(Math.min(duration, previewLimit || Infinity) * RATE));
  const original = sequence(clips);
  const sped = speed === 1 ? original : sequence(clips.map(clip => atTempo(clip, speed)));
  const count = videoDuration ? Math.max(1, Math.min(100, Math.ceil(sped.length / (videoDuration * RATE)))) : options.layers;
  const cycle = new Float32Array(sped.length);
  for (let layer = 0; layer < count; layer++) {
    let cursor = Math.floor(layer * sped.length / count);
    for (let i = 0; i < cycle.length; i++) {
      cycle[i] += sped[cursor];
      if (++cursor === sped.length) cursor = 0;
    }
    onProgress((layer + 1) / count * .65);
  }
  // Find headroom on the entire cycle so a preview is identical to the export prefix.
  let peak = 0;
  for (const sample of cycle) peak = Math.max(peak, Math.abs(sample));
  const bed = background === "same" ? original : background === "youtube" ? music : null;
  if (background === "youtube" && !bed?.length) throw new Error("Choose an audio file in YouTube audio for this mix.");
  const voiceGain = (volume / 100) * (bed ? .48 : .94) / Math.max(peak, Math.sqrt(count));
  const result = new Float32Array(length);
  const bedStart = bed && background === "youtube" ? Math.floor((options.musicStart || 0) % (bed.length / RATE) * RATE) : 0;
  for (let i = 0; i < length; i++) {
    result[i] = cycle[i % cycle.length] * voiceGain + (bed ? bed[(bedStart + i) % bed.length] * .5 : 0);
  }
  onProgress(1);
  return result;
}

export function toWav(samples) {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  function label(offset, value) {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  }
  label(0, "RIFF"); view.setUint32(4, bytes.byteLength - 8, true); label(8, "WAVE");
  label(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); label(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
  }
  return bytes;
}
