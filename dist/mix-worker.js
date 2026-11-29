import { mix, toWav } from "./mix.js";
self.onmessage = ({ data: { clips, options, music } }) => {
  try {
    const samples = mix(clips, options, music, progress => self.postMessage({ progress }));
    const bytes = toWav(samples);
    self.postMessage({ bytes }, [bytes]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
