# Subliminal Maker

From the cloned repository, start the app with Node.js 20 or newer, then open [Subliminal Maker](http://127.0.0.1:4173).

~~~powershell
npm start
~~~

The server binds to the loopback interface. Set the PORT environment variable to use a different port. The prepared fonts, English speech engine, media encoder, and nature loops are included in the dist directory. Starting the site does not require an installation step.

## Making a mix

1. Choose **Write your own**, **Custom prompt**, or **Your own voice**. The studio keeps a draft for each source. In **Custom prompt**, write an intention or choose **Suggest prompts with AI** for three original ideas. You can edit any idea before choosing **Generate affirmations**. The on-device SmolLM2-360M writer creates at least ten lines per list. Its first use downloads about 370 MB from Hugging Face and caches the model in this browser. **Preview list** opens the lines for editing or removal.
   Under **Choose affirmation voice**, select Heart, Bella, Emma, Michael, Fenrir, or George. **Preview voice** plays the original audition. **Listen to voice** reads your own active affirmations with the selected voice. The first reading downloads the Kokoro v1.0 model (about 93 MB). Speech is generated on your device at the audition pace and used in previews, audio downloads and video soundtracks. Your voice selection is saved automatically. Uploaded recordings keep their original voices.
2. Adjust speed, layer count, or volume. **Preview** uses that section's draft and the other sections' saved values. **Save** applies only its own section. Text, recorded sources, saved settings, and the audio duration stay in this browser's IndexedDB.
3. Choose a background. Under **YouTube audio**, click a search result or paste a video link to save it. **Preview** plays your affirmations alongside the visible YouTube player when the video permits embedded playback. If YouTube requests a play gesture, press play inside that player. For downloads, choose a video marked **Mix & download** or pick a title under **Music you can mix & download**. The studio automatically mixes the artist's separately licensed recording, honors a shared start time, and includes the music credit in the exported file. **Copy music credit** provides attribution for your video description. Other YouTube videos are available for listening where the embed is permitted. You may also use an audio file of your own. **Same affirmations** plays your sequence at normal speed and **Silent** leaves the voices on their own.
4. Download WAV or MP3. The automatic duration accommodates the full sequence and the normal-speed background when selected. Enter seconds to set another duration. **Use auto** restores automatic timing.
5. For video, choose a looping GIF, order up to ten pictures using their arrow controls, or upload a clip. Search the Wikimedia Commons catalog by topic, load additional results, or upload a GIF of your own. Selecting an online GIF downloads the animated original into your project. Its creator, source and license appear in the picker and the exported video's comment metadata. Each slide lasts three seconds. A custom clip sets the video duration and automatically determines the overlapping layers from the voice sequence length. Audio-only downloads keep the original manual settings. Save the visual selection before exporting MP4 or WebM.

The offline mixer changes speech tempo with overlapping, waveform-matched audio segments. Layer start offsets span the sequence, and gain is calculated across the whole cycle so previews match exports. The MP4 encoder uses H.264 and AAC, and the WebM encoder uses VP8 and Opus. An uploaded video's original soundtrack is replaced during encoding. Longer tracks and larger source files use more browser memory. Closing the render panel cancels the active render.

## Optional YouTube search

Enable YouTube Data API v3 for a Google Cloud project and create a key restricted to that API. Set YOUTUBE_API_KEY in the server environment before starting the app. Use your platform's secret store for a persistent deployment. The browser requests /api/youtube, and the server contacts the official search endpoint. Listening uses the official embedded YouTube player. [YouTube Data API setup](https://developers.google.com/youtube/v3/getting-started) and [search reference](https://developers.google.com/youtube/v3/docs/search/list).

In Google Cloud, select your project, click **Enable** on the [YouTube Data API v3 page](https://console.cloud.google.com/apis/library/youtube.googleapis.com), then choose **Create credentials → API key** on the [Credentials page](https://console.cloud.google.com/apis/credentials). Under **API restrictions**, select **Restrict key → YouTube Data API v3** and save.

With the local app running, open [Connect YouTube](http://127.0.0.1:4173/setup/youtube), paste the key in the masked field, and choose **Test and save key**. The server checks a real search before writing the key to the Git-ignored .env.youtube.local file outside the web directory. The key takes effect immediately. A server started with YOUTUBE_API_KEY in its environment uses that setting instead.

Open the local app, choose **YouTube audio**, enter a song title, and click **Search**.

The published Site serves the same API routes from dist/server/index.js and the browser app from dist/client. Add YOUTUBE_API_KEY as a **secret** in the Site's runtime environment and redeploy the saved version to apply it. The local key-entry page is available only on your computer. A standalone static host can serve dist/client, and requires the server routes for live YouTube searches.

## Verification and development

From the studio directory, install the development dependencies with `npm ci`. Run `npm test` for the mixer, writing suggestions and YouTube integration checks. With the local server running, use `npm run test:browser` to verify the six voices, downloads and playback. Use `npm run test:discovery` for on-device AI ideas and affirmations, editable drafts, live catalog search and animated GIF export. Its first run downloads about 370 MB of model data into a dedicated test browser profile. Set CHROME_PATH if Chrome or Edge is installed in a different location.

The browser test reads each downloaded file back from disk, checks its audio signal and playback, compares GIF video frames, checks the colors of reordered slideshow frames, and compares the custom video's duration and soundtrack with the source. Test outputs and desktop/mobile screenshots are saved in the ignored .qa directory.

Run npm run prepare:assets to rebuild the font and encoder assets from the locked packages. The English voices use Kokoro v1.0. The nature loops are original artwork. [Kokoro](https://github.com/hexgrad/kokoro), [FFmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm), and [Fontsource](https://fontsource.org/).
