// vadRecorder.js
import fs from "fs";
import recorder from "node-record-lpcm16";
import VAD from "node-vad";

/**
 * Records speech and stops automatically after silence.
 * @param {string} outputFile - Name of output WAV file.
 * @param {object} [options] - Optional configuration.
 */
export async function recordUntilSilence(
  outputFile = "speech.wav",
  options = {}
) {
  const {
    sampleRate = 16000,
    silenceSeconds = 3,
    vadMode = VAD.Mode.AGGRESSIVE,
    log = true,
  } = options;

  const file = fs.createWriteStream(outputFile, { encoding: "binary" });
  const vad = new VAD(vadMode);

  let silenceCounter = 0;
  let speechDetected = false;
  let frameIndex = 0;
  let audioBuffer = Buffer.alloc(0);

  const FRAME_SIZE = sampleRate * 2; // bytes for ~1 sec (16-bit mono)
  const SILENCE_FRAMES_THRESHOLD = silenceSeconds; // in seconds

  if (log) {
    console.log("🎙️  Recording started... Speak now.");
    console.log(`🧠  Using VAD mode: ${vadMode}`);
    console.log(`🕐  Will stop automatically after ${silenceSeconds}s of silence.\n`);
  }

  const recording = recorder.record({
    sampleRate,
    channels: 1,
    recorder: "sox",
    audioType: "wav",
    threshold: 0,
    endOnSilence: false,
  });

  const stream = recording.stream();

  stream.on("data", async (chunk) => {
    file.write(chunk);
    frameIndex++;
    audioBuffer = Buffer.concat([audioBuffer, chunk]);

    if (log) {
      console.log(`[Frame ${frameIndex}] Received chunk (${chunk.length} bytes)`);
      console.log(`  → Current buffer size: ${audioBuffer.length} bytes`);
    }

    // Analyze every ~1 second of data
    if (audioBuffer.length >= FRAME_SIZE * 2) {
      const segment = audioBuffer.slice(0, FRAME_SIZE * 2);
      audioBuffer = audioBuffer.slice(FRAME_SIZE * 2);

      try {
        const result = await vad.processAudio(segment, sampleRate);

        if (log) console.log(`[VAD] Result for frame ${frameIndex}:`, result);

        switch (result) {
          case VAD.Event.VOICE:
            if (!speechDetected)
              console.log(`[${frameIndex}] 🗣️ Speech detected — starting silence timer.`);
            else console.log(`[${frameIndex}] 🗣️ Continuing speech...`);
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
            console.log(`[${frameIndex}] 🔈 Noise detected (ignored)`);
            break;

          default:
            console.log(`[${frameIndex}] ❓ Unknown VAD event:`, result);
        }

        if (silenceCounter >= SILENCE_FRAMES_THRESHOLD && speechDetected) {
          console.log(`\n🛑 ${silenceCounter}s of silence — stopping recording.`);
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
}
