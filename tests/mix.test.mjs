import { test } from "node:test";
import assert from "node:assert/strict";
import { RATE, mix, durationFor, toWav } from "../dist/client/mix.js";
import { requestedCount, suggestText } from "../dist/client/generate.js";
import { parseYouTubeLink } from "../dist/client/youtube.js";
import { candidateLines } from "../dist/client/ai/candidates.js";

const tone = (hz, seconds, amp = .5) => Float32Array.from({ length: Math.round(RATE * seconds) }, (_, i) => amp * Math.sin(2 * Math.PI * hz * i / RATE));
const clips = [tone(317,.4),tone(713,.55),tone(101,.3)];
const base = { speed:1,layers:1,volume:100,background:"silent" };
const peak = arr => arr.reduce((n,x) => Math.max(n, Math.abs(x)),0);
test("one layer plays every input in order at original speed", () => {
  const result = mix(clips,base); let offset = 0;
  for (const clip of clips) {
    for (let i = 0; i < clip.length; i++) assert.ok(Math.abs(result[offset+i] - clip[i]*.94) < 1e-6);
    offset += clip.length;
  }
  assert.equal(result.length,offset);
});
test("both speed limits change duration and the background stays at 1×", () => {
  for (const speed of [.5,5]) {
    assert.equal(mix(clips,{...base,speed}).length, Math.round(RATE*1.25/speed));
    const opts = {...base,speed,background:"same",volume:0};
    const result = mix(clips,opts); assert.ok(result.length >= RATE*1.25);
    let offset = 0;
    for (const clip of clips) {
      for (let i = 0; i < clip.length; i++) assert.equal(result[offset+i],clip[i]*.5);
      offset += clip.length;
    }
  }
});
test("100 layers stay bounded and quiet voices maintain the specified level", () => {
  const opts = {...base,layers:100,speed:1.5,duration:1.7};
  const loud = mix(clips,opts), quiet = mix(clips,{...opts,volume:1});
  assert.ok(peak(loud) > .03 && peak(loud) <= .941);
  for (let i=0;i<loud.length;i++) assert.ok(Math.abs(quiet[i]-loud[i]*.01) < 1e-7);
  const preview = mix(clips,{...opts,previewLimit:.3});
  assert.deepEqual(preview,loud.slice(0,preview.length));
  assert.notDeepEqual(loud,mix(clips,{...opts,layers:1}));
});
test("music loops, custom video overrides duration and manual count", () => {
  const music = tone(222,.05);
  const result = mix(clips,{...base,background:"youtube",volume:0,duration:.2},music);
  for (let i=0;i<result.length;i++) assert.equal(result[i],music[i%music.length]*.5);
  const settings = {...base,speed:1.5,videoDuration:1.325,duration:10};
  const a = mix(clips,{...settings,layers:100}), b=mix(clips,{...settings,layers:1});
  assert.equal(a.length,Math.round(1.325*RATE)); assert.deepEqual(a,b);
  assert.equal(durationFor(clips,{...base,speed:5,background:"same"}),1.25);
  const header = new DataView(toWav(a));
  assert.equal(header.getUint32(24,true),RATE); assert.equal(header.getUint32(40,true),a.length*2);
});
test("prompts carry their requested count and each writer offers relevant suggestions", () => {
  assert.equal(requestedCount("Write five short affirmations about speaking confidently."),10);
  assert.equal(requestedCount("Write 3 affirmations about running a marathon"),10);
  assert.equal(requestedCount("Write twelve brief affirmations for my audition"),12);
  assert.match(suggestText("manual","I spe")[0],/^I speak/);
  assert.deepEqual(suggestText("prompt","juggling"),[]);
  assert.deepEqual(suggestText("prompt","pottery",["My pottery practice helps me slow down."]),["My pottery practice helps me slow down."]);
});
test("the writer keeps complete personal lines and removes instructions and copied prompt labels", () => {
  const raw = "1. I steady the clay with both hands.\n2. Previous attempt on this topic: I am at a pottery class.\n3. Feel my clay move under my hands.\n4. Beneath my fingertips, I feel the wheel settle.\n5. I am halfway through";
  assert.deepEqual(candidateLines(raw,false),["I steady the clay with both hands.","Beneath my fingertips, I feel the wheel settle."]);
  assert.deepEqual(candidateLines("1. How can I prepare for a quiet bow change?",true),["How can I prepare for a quiet bow change?"]);
});
test("YouTube links open the intended video and preserve shared timestamps", () => {
  const id="dQw4w9WgXcQ";
  for (const url of ["https://www.youtube.com/watch?v="+id,"https://music.youtube.com/watch?v="+id,"youtube.com/shorts/"+id,"youtube.com/live/"+id]) {
    assert.deepEqual(parseYouTubeLink(url),{id,start:0});
  }
  assert.deepEqual(parseYouTubeLink("https://youtu.be/"+id+"?t=1m7s"),{id,start:67});
  for (const url of ["youtube.com/playlist?list=abc","https://example.com/watch?v="+id,"youtube.com/watch?v=invalid",""]) assert.equal(parseYouTubeLink(url),null);
});

test("licensed music starts at the shared timestamp and loops seamlessly", () => {
  const music = new Float32Array(RATE*2);
  music.fill(.2,0,RATE); music.fill(.6,RATE);
  const samples = mix(clips,{...base,background:"youtube",volume:0,duration:1.5,musicStart:3},music);
  assert.equal(samples[0],music[RATE]*.5);
  assert.equal(samples[RATE],music[0]*.5);
});

test("existing projects retain the corresponding voice selection after the upgrade", async () => {
  const {getVoice,voices} = await import("../dist/client/voices.js");
  for (const [oldId,id] of Object.entries({
    nora:"af_heart",clara:"af_bella",iris:"bf_emma",james:"am_michael",miles:"am_fenrir",theo:"bm_george"
  })) {
    assert.equal(getVoice(oldId).id,id);
    assert.equal(getVoice(id).id,id);
  }
  assert.equal(getVoice().id,"af_heart");
  assert.equal(voices.length,6);
});
