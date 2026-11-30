importScripts("assets/vendor/speech.js");
const ready = Promise.all(["speech-config.json", "english.json"].map(async name => {
  const result = await fetch("assets/vendor/" + name);
  if (!result.ok) throw new Error("The English voice could not load. Please reopen the studio.");
  return result.json();
})).then(([config, voice]) => {
  speech.loadConfig(config);
  speech.loadVoice(voice);
});
const voices = import("./voices.js");
self.onmessage = async ({ data: { id, text, voice } }) => {
  try {
    await ready;
    const { speed, pitch, variant } = (await voices).getVoice(voice);
    const wav = speech.speak(text, { rawdata:true, speed, pitch, variant, amplitude:100, wordgap:0 });
    if (!(wav instanceof ArrayBuffer) || wav.byteLength < 45) throw new Error("Enter a phrase with spoken words.");
    self.postMessage({ id, wav }, [wav]);
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
