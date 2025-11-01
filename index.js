// record-vad-stop-buffered.js
import fs from "fs";
import recorder from "node-record-lpcm16";
import VAD from "node-vad";

const outputFile = "speech.wav";
const file = fs.createWriteStream(outputFile, { encoding: "binary" });

// Create VAD instance (0–3, 3 = aggressive for speech)
const vad = new VAD(VAD.Mode.AGGRESSIVE);

console.log("🎙️  Recording started... Speak now.");
console.log("🕐  Will stop automatically after ~1.5 seconds of silence.\n");

let silenceCounter = 0;
let speechDetected = false;
let frameIndex = 0;

// Buffer incoming chunks until we have ~1 second of data
let audioBuffer = Buffer.alloc(0);
const SAMPLE_RATE = 16000; // 16 kHz
const FRAME_SIZE = SAMPLE_RATE * 2; // 1 second of audio (16k samples)
const SILENCE_FRAMES_THRESHOLD = 3; // ~3 seconds of silence before stopping

// Start recording audio using SoX
const recording = recorder.record({
  sampleRate: SAMPLE_RATE,
  channels: 1,
  recorder: "sox",
  audioType: "wav",
  threshold: 0,
  endOnSilence: false,
});

// Stream from microphone
const stream = recording.stream();

stream.on("data", async (chunk) => {
  file.write(chunk);
  frameIndex++;

  // Append to our local buffer
  audioBuffer = Buffer.concat([audioBuffer, chunk]);

  // Only analyze once per full second of audio
  if (audioBuffer.length >= FRAME_SIZE * 2) {
    const segment = audioBuffer.slice(0, FRAME_SIZE * 2);
    audioBuffer = audioBuffer.slice(FRAME_SIZE * 2);

    try {
      const result = await vad.processAudio(segment, SAMPLE_RATE);

      switch (result) {
        case VAD.Event.VOICE:
          if (!speechDetected)
            console.log(`[${frameIndex}] 🗣️  Speech detected — starting silence timer.`);
          else console.log(`[${frameIndex}] 🗣️  Continuing speech...`);
          silenceCounter = 0;
          speechDetected = true;
          break;

        case VAD.Event.SILENCE:
          if (speechDetected) {
            silenceCounter++;
            console.log(`[${frameIndex}] 🤫 Silence #${silenceCounter}`);
          } else {
            console.log(`[${frameIndex}] 💤 Initial silence...`);
          }
          break;

        case VAD.Event.NOISE:
          console.log(`[${frameIndex}] 🔈  Noise detected (ignored)`);
          break;

        default:
          console.log(`[${frameIndex}] ❓ Unknown VAD event:`, result);
      }

      // Stop after ~3 seconds of silence following speech
      if (silenceCounter >= SILENCE_FRAMES_THRESHOLD && speechDetected) {
        console.log(`\n🛑 ${silenceCounter} seconds of silence — stopping recording.`);
        recording.stop();
        file.end();
      }
    } catch (err) {
      console.error(`[${frameIndex}] ❌ VAD error:`, err);
    }
  }
});

stream.on("error", (err) => {
  console.error("💥 Recorder error:", err);
});

stream.on("end", () => {
  console.log(`\n✅ Saved successfully as ${outputFile}`);
  console.log("📂 File write stream closed.");
});
