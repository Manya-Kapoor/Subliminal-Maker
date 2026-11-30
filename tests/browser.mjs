import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright-core";

const executablePath = process.env.CHROME_PATH || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome","/usr/bin/chromium","/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
].find(existsSync);
const qa = resolve(".qa");
await mkdir(qa,{recursive:true});
const browser = await chromium.launch({ executablePath, headless:true, args:["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport:{width:1366,height:940}, acceptDownloads:true });
page.setDefaultTimeout(30000);
const errors = [];
page.on("pageerror", error => { errors.push(error.message); console.error(error.message); });
async function download(format, name) {
  const waiter = page.waitForEvent("download",{timeout:150000});
  await page.locator('[data-export="' + format + '"]').click();
  const result = await Promise.race([
    waiter,
    page.waitForFunction(() => document.querySelector("#dock-title").textContent === "Media unavailable",null,{timeout:150000}).then(async () => { throw new Error(await page.locator("#dock-content").innerText()); })
  ]);
  const path = resolve(qa,name + "." + format); await result.saveAs(path);
  await page.locator("#dock-close").click();
  return path;
}
async function inspect(path, type, times=[]) {
  const data = (await readFile(path)).toString("base64");
  return page.evaluate(async ({data,type,times}) => {
    const bytes = Uint8Array.from(atob(data),x=>x.charCodeAt(0));
    const video = type.startsWith("video");
    const el = document.createElement(video ? "video" : "audio");
    const url = URL.createObjectURL(new Blob([bytes],{type}));
    const ctx = new OfflineAudioContext(1,1,32000);
    try {
      const metadata = new Promise((ok,no) => { el.onloadedmetadata=ok; el.onerror=()=>no(new Error("Media file could not play")); });
      el.src=url; el.muted=true; await metadata;
      await el.play();
      const started=performance.now();
      while (el.currentTime<.12 && performance.now()-started<4000) await new Promise(ok=>setTimeout(ok,40));
      el.pause();
      const advanced = el.currentTime > .04;
      const frameData=[];
      for (const time of times) {
        const ready=new Promise(ok=>el.addEventListener("seeked",ok,{once:true}));
        el.currentTime=time; await ready;
        const canvas=document.createElement("canvas"); canvas.width=32; canvas.height=24;
        const c=canvas.getContext("2d"); c.drawImage(el,0,0,32,24);
        frameData.push(Array.from(c.getImageData(0,0,32,24).data));
      }
      const audio=await ctx.decodeAudioData(bytes.buffer);
      const samples=audio.getChannelData(0);
      let energy=0;
      for (const sample of samples) energy+=sample*sample;
      return {duration:el.duration,advanced,rms:Math.sqrt(energy/samples.length),width:el.videoWidth || 0,frameData};
    } finally {el.removeAttribute("src");el.load();URL.revokeObjectURL(url);}
  },{data,type,times});
}
async function setRange(id,value,save=true) {
  await page.locator("#"+id).evaluate((el,n)=>{el.value=n;el.dispatchEvent(new Event("input",{bubbles:true}));},String(value));
  if(save) await page.locator('[data-save="'+id+'"]').click();
}
async function mediaReady(selector) {
  await page.waitForFunction(s=>{const el=document.querySelector(s);return el?.readyState>=2;},selector,{timeout:120000});
}
try {
  const studioURL = new URL(process.env.STUDIO_URL || "http://127.0.0.1:4173");
  if (["localhost", "127.0.0.1"].includes(studioURL.hostname)) {
    await page.goto(new URL("/setup/youtube", studioURL).href);
    // An all-space value passes the browser's required check, reaches local validation,
    // and exercises the real form navigation without contacting Google or changing a key.
    await page.getByLabel("YouTube API key").fill(" ");
    const submission = page.waitForResponse(response =>
      response.url() === page.url() && response.request().method() === "POST");
    await page.getByRole("button", { name: "Test and save key" }).click();
    const response = await submission;
    assert.equal(await response.request().headerValue("origin"), studioURL.origin);
    assert.ok([400, 409].includes(response.status()), "Expected input validation or an existing environment key");
    console.log("The private key form reaches server-side validation in Chrome.");
  }
  await page.goto(studioURL.href);
  await page.locator("#entries textarea").first().waitFor(); await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:resolve(qa,"desktop.png"),fullPage:true});
  for(const width of [360,390,690,768,1024,1366]){
    await page.setViewportSize({width,height:840});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"overflow at "+width);
    if(width===390) await page.screenshot({path:resolve(qa,"mobile.png"),fullPage:true});
  }
  console.log("Desktop and mobile layouts fit at six viewport widths.");
  const input=page.locator("#entries textarea").first();
  await input.fill("I speak with clarity and confidence.");
  await page.locator("#add-entry").click();
  assert.equal(await input.inputValue(),"I speak with clarity and confidence.");
  await page.locator("#entries .remove").last().focus(); await page.locator("#entries .remove").last().click();
  await page.locator('input[name=source][value=prompt]').check();
  await page.locator("#prompt").fill("speaking");
  assert.ok(await page.locator("#inspire").isEnabled());
  assert.equal(await page.locator("#entry-count").textContent(),"0 entries");
  await page.locator('input[name=source][value=manual]').check();
  assert.equal(await input.inputValue(),"I speak with clarity and confidence.");
  const samples = new Set();
  for (const radio of await page.locator('input[name=voice]').all()) {
    await radio.check(); await page.locator("#sample-voice").click(); await mediaReady("#dock audio");
    samples.add(await page.locator("#dock audio").evaluate(async el => {
      const bytes = await (await fetch(el.src)).arrayBuffer();
      return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))).join(".");
    }));
    await page.locator("#dock-close").click();
  }
  assert.equal(samples.size,6); await page.reload();
  assert.ok(await page.locator('input[name=voice][value=bm_george]').isChecked());
  console.log("Six voice selections produced six distinct WAV samples and the last choice survived reload.");
  await page.locator("#listen").click();await mediaReady("#dock audio");await page.locator("#dock-close").click();
  await setRange("speed",1);await setRange("layers",1);await setRange("volume",100);
  const voice=await download("wav","typed-voice"), decoded=await inspect(voice,"audio/wav");
  assert.ok(decoded.advanced && decoded.rms>.005 && decoded.duration>1); console.log("Typed speech WAV plays",decoded.duration,decoded.rms);
  await page.locator('input[name=source][value=voice]').check();
  assert.ok(await page.locator("#sample-voice").isDisabled());
  await page.locator("#voices").setInputFiles(voice);await page.locator(".recording").waitFor();
  assert.equal(await page.locator("#entry-count").textContent(),"1 entry");
  await page.locator(".recording button").first().click();await mediaReady("#dock audio");await page.locator("#dock-close").click();
  await page.locator("#duration").fill("2.4");
  await setRange("speed",.5,false);
  await page.locator('[data-preview="speed"]').click();await mediaReady("#dock audio");
  await page.locator('[data-preview="volume"]').click();await mediaReady("#dock audio");await page.locator("#dock-close").click();
  assert.equal(await page.locator('[data-state="speed"]').textContent(),"Unsaved");
  await page.locator('[data-save="speed"]').click();await setRange("speed",5);await setRange("layers",100);
  await page.locator('input[value="same"]').check();await page.locator('[data-save="background"]').click();
  const mp3=await download("mp3","100-layers");const mp3Info=await inspect(mp3,"audio/mpeg");
  assert.ok(mp3Info.advanced && mp3Info.rms>.002);console.log("MP3 plays with 100 layers, uploaded voice and 1× background.");
  await page.locator('input[value="youtube"]').check();
  await page.locator("#music").setInputFiles(voice);await page.locator("#music-name").getByText("typed-voice.wav").waitFor();
  await page.locator('[data-preview="background"]').click();await mediaReady("#dock audio");await page.locator("#dock-close").click();
  await page.locator('input[value="silent"]').check();await page.locator('[data-save="background"]').click();
  await setRange("speed",1);await setRange("layers",1);await setRange("volume",70);
  await page.locator("#gif-search").fill("ocean");
  await page.getByRole("button",{name:"Ocean tide",exact:true}).click();await page.locator('[data-save="visual"]').click();
  const gif=await download("mp4","animated-ocean"), film=await inspect(gif,"video/mp4",[.1,.95,1.85]);
  assert.ok(film.advanced && film.rms>.001 && film.width>0);
  assert.notDeepEqual(film.frameData[0],film.frameData[1]);console.log("Animated MP4 plays, distinct frames and audible track",film.duration);
  for(const [name,color] of [["red","#ff0000"],["blue","#0000ff"]]) {
    const b64=await page.evaluate(color=>{const c=document.createElement("canvas");c.width=320;c.height=180;const x=c.getContext("2d");x.fillStyle=color;x.fillRect(0,0,320,180);return c.toDataURL().split(",")[1];},color);
    await writeFile(resolve(qa,name+".png"),Buffer.from(b64,"base64"));
  }
  await page.locator("#pictures").setInputFiles([resolve(qa,"red.png"),resolve(qa,"blue.png")]);
  await page.getByRole("button",{name:"Move earlier blue.png"}).click();
  await page.locator('[data-save="visual"]').click();await page.locator("#duration").fill("6.3");
  const slides=await download("webm","ordered-slides"), show=await inspect(slides,"video/webm",[.5,3.4,6.1]);
  assert.ok(show.advanced && show.rms>.001,"Slideshow playback advanced="+show.advanced+", RMS="+show.rms+", duration="+show.duration);
  assert.ok(show.frameData[0][2]>200 && show.frameData[1][0]>200 && show.frameData[2][2]>200);
  console.log("WebM plays; reordered blue/red/blue slideshow loops",show.duration);
  await page.locator("#video-file").setInputFiles(gif);
  await page.waitForFunction(()=>document.querySelector("#layers").disabled);
  await page.locator('[data-preview="visual"]').click();await mediaReady("#dock video");await page.locator("#dock-close").click();
  await page.locator('[data-save="visual"]').click();await setRange("volume",10);
  const custom=await download("mp4","custom-video"), final=await inspect(custom,"video/mp4");
  assert.ok(final.advanced && Math.abs(final.duration-film.duration)<.06);
  assert.ok(final.rms>0 && final.rms < film.rms*.35);console.log("Custom clip duration matched; soundtrack replaced",final.duration,final.rms);
  await page.locator('[data-select="pictures"]').click();assert.equal(await page.locator("#layers").inputValue(),"1");assert.ok(await page.locator("#layers").isEnabled());
  assert.equal(await page.locator("#duration").inputValue(),"6.3");
  await page.reload();await page.locator(".recording").waitFor();assert.ok(await page.locator("#layers").isDisabled());
  assert.deepEqual(errors,[]);console.log("Section saves, source persistence and custom-video manual-setting restoration passed.");
} finally { await browser.close(); }
