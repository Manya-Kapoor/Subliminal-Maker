export const voices = [
  { id:"james", name:"James", gender:"Male", tone:"Steady", variant:"", speed:155, pitch:48 },
  { id:"miles", name:"Miles", gender:"Male", tone:"Deep", variant:"m1", speed:143, pitch:40 },
  { id:"theo", name:"Theo", gender:"Male", tone:"Bright", variant:"m3", speed:164, pitch:57 },
  { id:"nora", name:"Nora", gender:"Female", tone:"Warm", variant:"f2", speed:147, pitch:45 },
  { id:"clara", name:"Clara", gender:"Female", tone:"Clear", variant:"f3", speed:158, pitch:52 },
  { id:"iris", name:"Iris", gender:"Female", tone:"Airy", variant:"f5", speed:150, pitch:55 }
];

export const getVoice = id => voices.find(voice => voice.id === id) || voices[0];
