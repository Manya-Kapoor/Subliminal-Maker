import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";

// This integration check downloads the model on first use and contacts the GIF
// catalog. Its dedicated profile caches weights separately from personal browsing.
const qa = resolve(".qa");
await mkdir(qa,{recursive:true});
const executablePath = process.env.CHROME_PATH || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe","C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/chromium","/usr/bin/google-chrome","/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
].find(existsSync);
const context = await chromium.launchPersistentContext(resolve(qa,"ai-test-browser"),{headless:true,executablePath,acceptDownloads:true});
const page = await context.newPage();
page.setDefaultTimeout(30000);
const errors = []; page.on("pageerror",error => errors.push(error.message));
const select = mode => page.locator('input[name=source][value="' + mode + '"]').check();
const checkConfig = page.waitForResponse(r => new URL(r.url()).pathname === "/api/config");
try {
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:4173");
  const config = await (await checkConfig).json();
  await select("manual");
  const written = page.locator("#entries textarea").first();
  await written.fill("I spe"); await written.press("ArrowDown"); await written.press("Enter");
  assert.match(await written.inputValue(),/^I speak/);
  await written.fill("My written draft stays here.");
  await select("prompt");
  await page.locator("#prompt").fill("I want to stay patient while learning to throw clay on a pottery wheel.");
  await page.locator("#inspire").click();
  await page.waitForFunction(()=>!document.querySelector("#inspire").disabled,null,{timeout:480000});
  assert.ok(await page.locator("#prompt-ideas").isVisible(),await page.locator("#generation-status").textContent());
  assert.equal(await page.locator("#prompt-ideas button").count(),3);
  console.log("AI prompt ideas:",await page.locator("#prompt-ideas button").allTextContents());
  await page.locator("#prompt-ideas button").first().click();
  assert.ok((await page.locator("#prompt").inputValue()).length>12);
  await page.locator("#prompt").fill("Write affirmations for my first pottery class about centering clay on the wheel.");
  await page.locator("#generate").click();
  await page.waitForFunction(() => document.querySelector("#lines-dialog").open ||
    !document.querySelector("#generate").disabled,null,{timeout:600000});
  assert.ok(await page.locator("#lines-dialog").isVisible(),await page.locator("#generation-status").textContent());
  assert.equal(await page.locator("#generated-lines textarea").count(),10);
  const lines = await page.locator("#generated-lines textarea").evaluateAll(fields=>fields.map(field=>field.value));
  assert.equal(new Set(lines).size,10);assert.match(lines.join(" "),/clay|wheel|pottery/i);
  console.log("Generated pottery affirmations:",lines);
  await page.locator("#generated-lines textarea").first().fill("I share my ideas with confidence.");
  await page.locator("#generated-lines .remove").last().click({force:true});
  await page.locator("#done-lines").click(); await page.locator("#preview-lines").click();
  assert.equal(await page.locator("#generated-lines textarea").count(),9);
  assert.equal(await page.locator("#generated-lines textarea").first().inputValue(),"I share my ideas with confidence.");
  await page.locator("#done-lines").click();
  await page.waitForTimeout(350); await page.reload();
  assert.ok(await page.locator('input[name=source][value=prompt]').isChecked());
  assert.equal(await page.locator("#entry-count").textContent(),"9 entries");
  await select("manual"); assert.equal(await written.inputValue(),"My written draft stays here.");
  await select("voice"); assert.ok(await page.locator("#manual-pane").isHidden() && await page.locator("#prompt-pane").isHidden());
  await select("manual");
  console.log("Autosuggest, actual AI generation, editable preview, and independent persisted drafts passed.");

  await page.locator('input[name=background][value=youtube]').check();
  await page.locator("#youtube-link").fill("https://youtu.be/dQw4w9WgXcQ?t=35");
  await page.locator("#youtube-link-form button").click();
  assert.equal(new URL(await page.locator("#youtube-player iframe").getAttribute("src")).searchParams.get("start"),"35");
  await page.locator('[data-save=background]').click(); await page.reload();
  await page.locator("#selected-video").waitFor();
  assert.equal(await page.locator("#youtube-watch").getAttribute("href"),"https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=35s");
  await page.locator('[data-preview=background]').click(); assert.ok(await page.locator("#dock").isHidden());
  if (config.youtube) {
    await page.locator("#youtube-query").fill("acoustic guitar");
    await page.locator("#youtube-form button").click();
    await page.waitForFunction(() => document.querySelector("#youtube-results img")?.naturalWidth > 0);
    await page.locator("#youtube-results button").first().click();
    const selectedId = await page.locator("#youtube-results button[aria-pressed=true]").getAttribute("data-video");
    await page.reload(); await page.locator("#selected-video").waitFor();
    assert.equal(new URL(await page.locator("#youtube-watch").getAttribute("href")).searchParams.get("v"),selectedId);
    console.log("Live YouTube search displayed loaded thumbnails and selected an official player.");
  }
  await page.locator('input[name=background][value=silent]').check();
  await page.locator('[data-save="background"]').click();
  await page.locator("#gif-search").fill("rotating earth");
  await page.waitForFunction(() => document.querySelector("#gif-library").children.length > 3,null,{timeout:60000});
  const firstPage = await page.locator("#gif-library button").count();
  await page.locator("#gif-more").click();
  await page.waitForFunction(n => document.querySelector("#gif-library").children.length > n,firstPage,{timeout:60000});
  const earth = page.locator("#gif-library button").filter({has:page.locator("img")});
  const preferred = page.locator('#gif-library button[title*="large" i][title*="transparent" i]');
  await (await preferred.count() ? preferred.first() : earth.first()).click();
  await page.locator("#gif-credit a").first().waitFor({timeout:90000});
  await page.locator('[data-save="visual"]').click();
  await page.locator("#duration").fill("2.4");
  const ready=page.waitForEvent("download",{timeout:120000});
  await page.locator('[data-export="mp4"]').click();
  const file=await ready; assert.equal(await file.failure(),null);
  await file.saveAs(resolve(qa,"catalog-animation.mp4"));
  await page.waitForFunction(()=>document.querySelector("#dock video")?.readyState>=2);
  const moving=await page.locator("#dock video").evaluate(async video=>{
    const canvas=document.createElement("canvas");canvas.width=64;canvas.height=48;
    const ctx=canvas.getContext("2d");
    async function frame(time) {
      const seek=new Promise(done=>video.addEventListener("seeked",done,{once:true}));
      video.currentTime=time;await seek;ctx.drawImage(video,0,0,64,48);return ctx.getImageData(0,0,64,48).data;
    }
    const a=await frame(.1), b=await frame(1.13);
    return a.some((byte,i)=>Math.abs(byte-b[i])>5);
  });
  assert.ok(moving); await page.locator("#dock-close").click();
  await page.setViewportSize({width:375,height:812}); await select("prompt"); await page.locator("#preview-lines").click();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:resolve(qa,"mobile-ai-preview.png")});
  assert.deepEqual(errors,[]);
  console.log("Paginated GIF search, saved catalog selection, animated MP4 export and mobile list preview passed.");
} finally { await context.close(); }
