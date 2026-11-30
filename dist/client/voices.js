export const voices = [
  { id:"af_heart", name:"Heart", gender:"Female", tone:"American", previous:"nora" },
  { id:"af_bella", name:"Bella", gender:"Female", tone:"American", previous:"clara" },
  { id:"bf_emma", name:"Emma", gender:"Female", tone:"British", previous:"iris" },
  { id:"am_michael", name:"Michael", gender:"Male", tone:"American", previous:"james" },
  { id:"am_fenrir", name:"Fenrir", gender:"Male", tone:"American", previous:"miles" },
  { id:"bm_george", name:"George", gender:"Male", tone:"British", previous:"theo" }
];

export const getVoice = id => voices.find(voice => voice.id === id || voice.previous === id) || voices[0];
