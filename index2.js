import { recordUntilSilence } from "./vadRecorder.js";

await recordUntilSilence("speech.wav", {
  sampleRate: 16000,
  silenceSeconds: 3,
  vadMode: 3,
  log: true,
});
